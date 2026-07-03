import { useState, useCallback, useEffect } from 'react';
import { allowedTypes } from '@/utils/lib';
import { toast } from 'react-toastify';

let pdfLibPromise;
const loadPdfLib = async () => {
    if (!pdfLibPromise) {
        pdfLibPromise = import('pdfjs-dist/legacy/build/pdf').then((pdfjsLib) => {
            if (!pdfjsLib.GlobalWorkerOptions.workerSrc) {
                pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.js';
            }
            return pdfjsLib;
        });
    }
    return pdfLibPromise;
};
// const DEFAULT_MAX_FILES_PER_BATCH = 4;
// const MAX_FILES_PER_BATCH = (() => {
//     const parsed = Number.parseInt(process.env.NEXT_PUBLIC_MAX_FILES_PER_BATCH || `${DEFAULT_MAX_FILES_PER_BATCH}`, 10);
//     if (Number.isNaN(parsed) || parsed < 1) {
//         return DEFAULT_MAX_FILES_PER_BATCH;
//     }
//     return parsed;
// })();

const useFileUploadManager = () => {
    const [newFiles, setNewFiles] = useState([]);
    const [previews, setPreviews] = useState({});
    const [uploading, setUploading] = useState(false);
    const [estimatedCredits, setEstimatedCredits] = useState(null);
    const [estimatingCredits, setEstimatingCredits] = useState(false);
    const [estimateError, setEstimateError] = useState(null);

    const estimateCreditsForFile = useCallback(async (file) => {
        if (!file) {
            return { credits: 0 };
        }

        const name = (file.name || '').toLowerCase();
        const isPdf = file.type === 'application/pdf' || name.endsWith('.pdf');
        const isImage = file.type.startsWith('image/');

        if (isImage) {
            return { credits: 1 };
        }

        if (isPdf) {
            try {
                const pdfjsLib = await loadPdfLib();
                const data = await file.arrayBuffer();
                const loadingTask = pdfjsLib.getDocument({ data, disableWorker: true });
                const pdf = await loadingTask.promise;
                const pages = pdf.numPages || 1;
                return {
                    credits: Math.max(1, Math.ceil(pages / 5)),
                    pages,
                };
            } catch (error) {
                console.warn('Failed to estimate PDF pages, defaulting to 1 credit.', error);
                return { credits: 1, pages: null };
            }
        }

        return { credits: 0 };
    }, []);

    useEffect(() => {
        let active = true;

        const runEstimate = async () => {
            if (!Array.isArray(newFiles) || newFiles.length === 0) {
                if (!active) return;
                setEstimatedCredits(0);
                setEstimateError(null);
                setEstimatingCredits(false);
                return;
            }

            setEstimatingCredits(true);
            setEstimateError(null);

            try {
                const creditResults = await Promise.all(newFiles.map((file) => estimateCreditsForFile(file)));
                if (!active) return;

                const totalCredits = creditResults.reduce(
                    (sum, result) => sum + Number(result?.credits || 0),
                    0
                );
                setEstimatedCredits(totalCredits);
            } catch (error) {
                if (!active) return;
                console.error('Failed to estimate credits:', error);
                setEstimatedCredits(null);
                setEstimateError('Unable to estimate credits for the selected files.');
            } finally {
                if (active) {
                    setEstimatingCredits(false);
                }
            }
        };

        runEstimate();

        return () => {
            active = false;
        };
    }, [estimateCreditsForFile, newFiles]);

    // Internal preview update function
    const updatePreview = useCallback((updates) => {
        if (typeof updates === 'function') {
            setPreviews(updates);
        } else {
            setPreviews(prev => ({ ...prev, ...updates }));
        }
    }, []);

    // Handle file selection and preview generation
    const handleFiles = useCallback((selectedFiles) => {
        const selectedArray = Array.from(selectedFiles || []);
        const eligibleFiles = selectedArray.filter(file => allowedTypes.includes(file.type));

        if (eligibleFiles.length !== selectedArray.length) {
            toast.warning('Some files are not supported. Please check the file types and convert them to pdf or image format.');
        }
        if (eligibleFiles.length === 0) {
            return;
        }

        const currentFiles = Array.from(newFiles || []);
        const existingFileNames = currentFiles.map(file => file.name);
        const uniqueNewFiles = eligibleFiles.filter(file => !existingFileNames.includes(file.name));
        // TEMP_DISABLED (2026-03-01): remove per-batch upload restriction.
        // const remainingSlots = Math.max(MAX_FILES_PER_BATCH - currentFiles.length, 0);
        // const filesToAdd = uniqueNewFiles.slice(0, remainingSlots);
        // if (uniqueNewFiles.length > filesToAdd.length) {
        //     const ignored = uniqueNewFiles.length - filesToAdd.length;
        //     toast.warn(
        //         `Only ${MAX_FILES_PER_BATCH} documents per upload are supported. Added ${filesToAdd.length} and ignored ${ignored}.`
        //     );
        // }
        const filesToAdd = uniqueNewFiles;
        if (filesToAdd.length === 0) {
            return;
        }

        setNewFiles([...currentFiles, ...filesToAdd]);

        setPreviews(prevPreviews => {
            const existingPreviews = prevPreviews || {};
            const newPreviewsObj = {};
            const startIndex = Object.keys(existingPreviews).length;
            const previewNames = Object.values(existingPreviews).map(preview => preview.name);

            let uniqueFileCount = 0;
            filesToAdd.forEach(file => {
                if (previewNames.includes(file.name)) {
                    return;
                }

                const currentIndex = startIndex + uniqueFileCount;
                uniqueFileCount++;
                const id = `${file.name}-${file.lastModified}`;
                const fileInfo = {
                    id,
                    name: file.name,
                    size: file.size,
                    type: file.type,
                    status: 'pending',
                    progress: 0,
                    fileID: null,
                    taskID: null
                };

                if (file.type.startsWith('image/')) {
                    const previewUrl = URL.createObjectURL(file);
                    newPreviewsObj[currentIndex] = {
                        ...fileInfo,
                        previewType: 'url',
                        previewValue: previewUrl
                    };
                } else {
                    let fileType = 'default';
                    if (file.type === 'application/pdf') {
                        fileType = 'pdf';
                    } else if (file.type.includes('word')) {
                        fileType = 'word';
                    }

                    newPreviewsObj[currentIndex] = {
                        ...fileInfo,
                        previewType: 'icon',
                        previewValue: fileType
                    };
                }
            });

            if (Object.keys(newPreviewsObj).length === 0) {
                return existingPreviews;
            }
            return { ...existingPreviews, ...newPreviewsObj };
        });
    }, [newFiles]);

    // Handle file removal
    const handleRemoveFile = useCallback((index) => {
        const preview = previews[index];
        if (!preview) return;

        // Remove the file from files array using the id from the preview
        setNewFiles(prev => prev.filter(f => `${f.name}-${f.lastModified}` !== preview.id));

        // Remove only the specific preview from the previews array
        setPreviews(prevPreviews => {
            const newPreviews = { ...prevPreviews };
            delete newPreviews[index];

            // Reindex the remaining previews to keep indices continuous
            const reindexedPreviews = {};
            Object.values(newPreviews).forEach((preview, idx) => {
                reindexedPreviews[idx] = preview;
            });

            return reindexedPreviews;
        });

        // If the removed file was an image, revoke the object URL to prevent memory leaks
        if (preview.previewType === 'url') {
            URL.revokeObjectURL(preview.previewValue);
        }
    }, [previews]);

    // Main upload and process function
    const processUploads = useCallback(async (loanID, saveFormData = null, fetchLoanData = null, uploadInitiator, uploadPoller) => {
        try {
            setUploading(true);

            if (!Array.isArray(newFiles) || newFiles.length === 0) {
                throw new Error('No files selected for upload.');
            }

            // Phase 0: Save form data before upload
            if (saveFormData) {
                await saveFormData();
            }

            // Phase 1: Upload all files with controlled state updates
            const uploadResults = await uploadInitiator(loanID, newFiles, updatePreview);
            const uploadFailures = uploadResults.filter(result => !result.success);
            const successfulUploads = uploadResults.filter(result => result.success);

            if (successfulUploads.length === 0) {
                const firstFailure = uploadFailures[0];
                const message =
                    firstFailure?.error?.response?.data?.detail
                    || firstFailure?.error?.response?.data?.error
                    || firstFailure?.error?.message
                    || 'No documents were uploaded.';
                throw new Error(message);
            }

            // Phase 2: Poll for processing status with controlled state updates
            const processingResults = await uploadPoller(uploadResults, updatePreview);
            const processingFailures = (processingResults || []).filter(result => !result.success);
            if (uploadFailures.length > 0 || processingFailures.length > 0) {
                throw new Error('One or more documents failed to upload or process.');
            }

            return { uploadResults, processingResults };

        } catch (error) {
            console.error("Upload and process error:", error);
            throw error;
        } finally {
            setUploading(false);
            // Clean up object URLs before clearing previews
            Object.values(previews).forEach(preview => {
                if (preview.previewType === 'url') {
                    URL.revokeObjectURL(preview.previewValue);
                }
            });
            setPreviews({});
            setNewFiles([]);
            if (fetchLoanData) {
                await fetchLoanData();
            }
        }
    }, [newFiles, previews, updatePreview]);

    // Clear all files and previews
    const clearAll = useCallback(() => {
        // Clean up object URLs
        Object.values(previews).forEach(preview => {
            if (preview.previewType === 'url') {
                URL.revokeObjectURL(preview.previewValue);
            }
        });
        setPreviews({});
        setNewFiles([]);
    }, [previews]);

    return {
        // State
        newFiles,
        previews,
        uploading,
        estimatedCredits,
        estimatingCredits,
        estimateError,

        // Actions
        handleFiles,
        handleRemoveFile,
        processUploads,
        clearAll
    };
};

export default useFileUploadManager;
