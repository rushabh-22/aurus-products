import { API } from '@/utils/API';
import { dispatchSubscriptionUsageRefresh } from '@/utils/subscriptionUsage';

export default function useFileUploader() {
    const readFileAsDataUrl = (file) => new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (e) => resolve(e.target.result);
        reader.onerror = (e) => reject(e);
        reader.readAsDataURL(file);
    });

    const fileUploader = async (currentFile, loanID) => {

        // Optional: Show progress update to user
        // setUploadStatus(`Uploading file ${i + 1}/${files.length}: ${currentFile.name}`);

        let fileUrl;
        let type;
        const isImage = currentFile.type.startsWith('image/');

        // Upload to Cloudinary or Azure based on file type
        if (isImage) {
            const fileData = await readFileAsDataUrl(currentFile);
            const res = await fetch('/api/upload-to-cloudinary', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ data: fileData }),
            });
            const data = await res.json();
            fileUrl = data.url;
            type = 'image';
        } else {
            const fileData = await readFileAsDataUrl(currentFile);
            const res = await fetch('/api/upload-to-azure', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    fileName: currentFile.name,
                    fileType: currentFile.type,
                    data: fileData,
                }),
            });
            const data = await res.json();
            if (!res.ok) {
                throw new Error(data?.error || `Upload failed for file: ${currentFile.name}`);
            }
            fileUrl = data.fileUrl;
            type = 'file';
        }

        // Register file with Django backend
        const response = await API.post('/register-upload/', {
            name: currentFile.name,
            file_url: fileUrl,
            type,
            loanID,
            file_size_bytes: currentFile.size || 0,
        });

        dispatchSubscriptionUsageRefresh();

        const { task_id, file_id } = response.data;
        return { taskID: task_id, fileID: file_id };

    }

    // Updated uploadInitiator function
    const uploadInitiator = async (loanID, newFiles, onPreviewUpdate) => {
        const uploadPromises = newFiles.map(async (file, index) => {
            try {
                // Update preview to show uploading status
                onPreviewUpdate(prev => ({
                    ...prev,
                    [index]: {
                        ...prev[index],
                        status: 'uploading',
                        progress: 10
                    }
                }));

                const uploadedInfo = await fileUploader(file, loanID);

                // Update preview to show processing status
                onPreviewUpdate(prev => ({
                    ...prev,
                    [index]: {
                        ...prev[index],
                        status: 'processing',
                        progress: 50,
                        fileID: uploadedInfo.fileID,
                        taskID: uploadedInfo.taskID
                    }
                }));

                return { index, taskID: uploadedInfo.taskID, success: true };
            } catch (error) {
                console.log("Upload error:", error);
                const message =
                    error?.response?.data?.detail
                    || error?.response?.data?.error
                    || error?.message
                    || 'Upload failed';

                // Update preview to show error status
                onPreviewUpdate(prev => ({
                    ...prev,
                    [index]: {
                        ...prev[index],
                        status: 'error',
                        progress: 0,
                        error: message
                    }
                }));

                return { index, success: false, error };
            }
        });

        return await Promise.all(uploadPromises);
    };

    // Updated uploadPoller function with concurrent processing
    const uploadPoller = async (uploadResults, onPreviewUpdate) => {
        const successfulUploads = uploadResults.filter(result => result.success);

        if (successfulUploads.length === 0) {
            console.log('No successful uploads to process');
            return [];
        }

        // Process all uploads concurrently for better performance
        const pollingPromises = successfulUploads.map(async ({ index, taskID }) => {
            return await pollSingleDocument(index, taskID, onPreviewUpdate);
        });

        return await Promise.all(pollingPromises);
    };

    // Extracted single document polling logic
    const pollSingleDocument = async (index, taskID, onPreviewUpdate) => {
        const pollInterval = 5000;
        const maxAttempts = 180;
        let attempts = 0;
        let documentCompleted = false;

        while (attempts < maxAttempts && !documentCompleted) {
            try {
                const response = await API.get(`/check-status/${taskID}/`);
                const status = response.data.status;

                const unsupported = Boolean(response.data.unsupported);
                const documentType = response.data.document_type || response.data.doc_type || null;
                const documentCategory = response.data.document_category || [];

                if (status === 'failed') {
                    console.log(`Document ${index} failed during processing`);

                    onPreviewUpdate(prev => ({
                        ...prev,
                        [index]: {
                            ...prev[index],
                            status: 'error',
                            progress: 0,
                            error: response.data.error || 'Task failed'
                        }
                    }));
                    documentCompleted = true;
                    return { index, success: false, status, error: response.data.error || 'Task failed' };
                } else if (status === 'validated' || status === 'completed' || unsupported) {

                    onPreviewUpdate(prev => {
                        const current = prev[index] || {};
                        const next = {
                            ...current,
                            status: 'complete',
                            progress: 100,
                            result: response.data.result
                        };

                        if (unsupported && !current.unsupportedNotified && typeof window !== 'undefined') {
                            window.dispatchEvent(new CustomEvent('unsupported-document', {
                                detail: {
                                    fileID: current.fileID,
                                    fileName: current.name,
                                    documentType,
                                    documentCategory
                                }
                            }));
                            next.unsupportedNotified = true;
                        }

                        return {
                            ...prev,
                            [index]: next
                        };
                    });
                    documentCompleted = true;
                    return { index, success: true, status: unsupported ? 'unsupported' : status };
                } else if (status === 'completed' || status === 'validating') {
                    // Keep polling until backend finishes validation and identities are persisted.
                    onPreviewUpdate(prev => ({
                        ...prev,
                        [index]: {
                            ...prev[index],
                            status: 'processing',
                            progress: Math.max(prev[index]?.progress || 50, status === 'validating' ? 85 : 70)
                        }
                    }));
                }
            } catch (error) {
                console.error(`Error checking status for document ${index}:`, error);

                if (error.response?.status === 429) {
                    console.log(`Rate limited for document ${index}, waiting longer...`);
                    await new Promise(resolve => setTimeout(resolve, 5000));
                    continue;
                }

                onPreviewUpdate(prev => ({
                    ...prev,
                    [index]: {
                        ...prev[index],
                        status: 'error',
                        progress: 0,
                        error: 'Status check failed'
                    }
                }));
                documentCompleted = true;
                return { index, success: false, status: 'error', error: 'Status check failed' };
            }

            if (!documentCompleted) {
                attempts++;
                await new Promise(resolve => setTimeout(resolve, pollInterval));
            }
        }

        if (!documentCompleted) {
            console.warn(`Document ${index} polling timed out`);
            onPreviewUpdate(prev => ({
                ...prev,
                [index]: {
                    ...prev[index],
                    status: 'error',
                    progress: 0,
                    error: 'Processing timeout'
                }
            }));
            return { index, success: false, status: 'timeout', error: 'Processing timeout' };
        }

        return { index, success: false, status: 'timeout', error: 'Processing timeout' };
    };

    return { fileUploader, uploadPoller, uploadInitiator };
}
