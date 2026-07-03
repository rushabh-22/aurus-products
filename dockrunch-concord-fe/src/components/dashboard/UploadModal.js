import { useState, useRef, useEffect } from 'react';
import { useRouter } from 'next/router';
import useFileUploader from '@/hooks/useFileUploader';
import useFileUploadManager from '@/hooks/useFileUploadManager';
import { useResults } from '@/context/ResultsContext';
import styles from '@/styles/dashboard.module.css';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
    faCloudUploadAlt, faSpinner
} from '@fortawesome/free-solid-svg-icons';
import { inter } from '@/utils/fonts';
import FilePreviews from './FilePreviews';
import DraggableModal from '@/components/shared/DraggableModal';
import UploadsTitle from '@/components/shared/UploadsTitle';
import ProgressBar from '@/components/shared/Progressbar';

const UploadModal = ({ loan, onClose, selectedDocuments = [], isAlreadyinDocVault = false }) => {

    const router = useRouter();
    const { uploadPoller, uploadInitiator } = useFileUploader();
    const {
        newFiles,
        previews,
        uploading,
        estimatedCredits,
        estimatingCredits,
        estimateError,
        handleFiles,
        handleRemoveFile,
        processUploads,
        clearAll
    } = useFileUploadManager();
    const [isDragging, setIsDragging] = useState(false);
    const { fetchData } = useResults();
    const fileInputRef = useRef(null);

    const handleViewDetails = async () => {
        await fetchData(loan.loan_id, true); // Refresh results context
        onClose();
        // Navigate to processing history page
        !isAlreadyinDocVault && router.push(`document-vault/${loan.loan_id}`);
    }

    const convertRemoteDocumentsToFiles = async (documents) => {
        try {
            // setUploading(true);
            const remoteFiles = await Promise.all(
                documents.map(async (document) => {
                    try {
                        // First get the actual document URL from the API (same as ListViewDocumentModal)
                        const response = await fetch(`/api/scanbot-pull/${document.id}`, {
                            method: 'GET',
                        });
                        const docToShow = await response.json(); // Parse the JSON response
                        const imageURI = docToShow.url[0];

                        // Now use the proxy endpoint with the actual URL
                        const proxyUrl = `/api/document-proxy?url=${encodeURIComponent(imageURI)}`;
                        const fileResponse = await fetch(proxyUrl);
                        const blob = await fileResponse.blob();

                        // Create a File object from the blob
                        const file = new File([blob], document.name || 'document.pdf', {
                            type: blob.type || 'application/pdf',
                            lastModified: new Date(document.createdAt).getTime()
                        });

                        return file;
                    } catch (error) {
                        console.error(`Error converting document ${document.name}:`, error);
                        return null;
                    }
                })
            );

            // Filter out any failed conversions
            const validFiles = remoteFiles.filter(file => file !== null);

            if (validFiles.length > 0) {
                // Use the existing handleFiles function to process these files
                const fileList = {
                    length: validFiles.length,
                    item: (index) => validFiles[index],
                    ...validFiles
                };
                handleFiles(fileList);
            }
        } catch (error) {
            console.error('Error converting remote documents:', error);
        } finally {
            // setUploading(false);
        }
    };

    useEffect(() => {
        if (selectedDocuments.length > 0) {
            // console.log('Converting selected remote documents to files...', selectedDocuments);
            convertRemoteDocumentsToFiles(selectedDocuments);
        }

        // Clean up preview URLs when component unmounts or previews change
        return () => {
            // Check if previews is an object and not null/undefined
            Object.values(previews).forEach(preview => {
                if (preview.previewType === 'url') {
                    URL.revokeObjectURL(preview.previewValue);
                }
            });
        };
    }, []);

    const triggerFileInput = () => {
        if (fileInputRef.current) {
            fileInputRef.current.click();
        }
    };

    const handleDragOver = (e) => {
        e.preventDefault();
        setIsDragging(true);
    };

    const handleDragLeave = (e) => {
        e.preventDefault();
        setIsDragging(false);
    };

    const handleDrop = (e) => {
        e.preventDefault();
        setIsDragging(false);

        if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
            // Get the newly dropped files
            const droppedFiles = e.dataTransfer.files;

            // Check for duplicates against existing files
            const existingFiles = newFiles || [];
            const existingFileIds = Array.from(existingFiles).map(f => `${f.name}-${f.lastModified}`);

            // Filter out duplicates from new files
            const uniqueNewFiles = Array.from(droppedFiles).filter(file => {
                const fileId = `${file.name}-${file.lastModified}`;
                return !existingFileIds.includes(fileId);
            });

            // If there are new unique files, process them through handleFiles
            if (uniqueNewFiles.length > 0) {
                // Convert uniqueNewFiles array back to a FileList-like object
                const fileList = {
                    length: uniqueNewFiles.length,
                    item: (index) => uniqueNewFiles[index],
                    ...uniqueNewFiles
                };

                // Pass the new files to handleFiles for processing
                handleFiles(fileList);
            }
        }
    };

    const handleUploadAndProcess = async (e) => {
        e.preventDefault();
        try {
            await processUploads(
                loan.loan_id,
                null,
                handleViewDetails,
                uploadInitiator,
                uploadPoller
            );
        } catch (error) {
            console.error("Upload failed:", error);
            // Handle error (show toast, etc.)
        }
    };

    const isPending = (obj) => obj.status === 'pending';
    const isComplete = (obj) => obj.status === 'complete' || obj.status === 'error';
    const isProcessing = (
        Object.values(previews).length > 0 &&
        !Object.values(previews).every(isPending) && // Not all pending
        !Object.values(previews).every(isComplete)   // Not all complete
    );

    const isUploadEnabled = (
        Object.values(previews).length > 0 && Object.values(previews).every(obj => obj.status === 'pending')
    ) || Object.values(previews).length === 0;

    return (
        <DraggableModal
            title={`Upload Documents - ${loan.loan_id}`}
            onClose={onClose}
            initialSize={{ width: 600, height: 800 }}
            className={inter.className}
        >
            <div className={styles.uploadContent}>
                {(uploading || isProcessing)
                    ? (
                        <div className={styles.processingStatus}>
                            <UploadsTitle
                                previews={Object.values(previews)}
                                uploading={uploading || isProcessing}
                                estimatedCredits={estimatedCredits}
                                estimatingCredits={estimatingCredits}
                                estimateError={estimateError}
                            />
                            <FontAwesomeIcon icon={faSpinner} spinPulse />
                            <ProgressBar previews={Object.values(previews)} />
                        </div>
                    ) : isUploadEnabled && (
                        <>
                            <p className='m-0'>Please upload documents for {loan.name} - {loan.amount_formatted}</p>
                            <div
                                className={`${styles.uploadArea} ${isDragging ? styles.dragging : ''}`}
                                onDrop={handleDrop}
                                onDragOver={handleDragOver}
                                onDragLeave={handleDragLeave}
                                onClick={triggerFileInput}
                            >
                                <input
                                    type="file"
                                    ref={fileInputRef}
                                    style={{ display: 'none' }}
                                    onChange={(e) => handleFiles(e.target.files)}
                                    // accept=".pdf,.jpg,.jpeg,.png,.bmp,.tiff,.doc,.docx"
                                    multiple
                                />
                                <div className={styles.uploadIcon}>
                                    <FontAwesomeIcon icon={faCloudUploadAlt} />
                                </div>
                                <div className={styles.uploadText}>
                                    Drop files here or click to upload
                                </div>
                                <div className={styles.uploadSubtext}>
                                    Support for PDF, JPG, PNG and other image file types.
                                </div>
                            </div>
                        </>
                    )
                }
                {!uploading && !isProcessing && (
                    <UploadsTitle
                        previews={Object.values(previews)}
                        uploading={uploading}
                        estimatedCredits={estimatedCredits}
                        estimatingCredits={estimatingCredits}
                        estimateError={estimateError}
                    />
                )}
                <FilePreviews
                    previews={previews}
                    uploading={uploading}
                    handleRemoveFile={handleRemoveFile}
                />
                <div className={styles.uploadActions}>
                    {Object.keys(previews).length > 0 && !uploading && (
                        <button
                            className='actionButton'
                            style={{ backgroundColor: 'var(--danger)' }}
                            onClick={clearAll}
                        >
                            Clear All
                        </button>
                    )}
                    <button
                        className={`${styles.uploadBtn} ${styles.uploadBtnSecondary}`}
                        onClick={onClose}
                    >
                        Cancel
                    </button>
                    <button
                        className={`${styles.uploadBtn} ${styles.uploadBtnPrimary}`}
                        onClick={handleUploadAndProcess}
                        disabled={!newFiles.length || uploading || isProcessing || Boolean(estimateError)}
                        title={estimateError || ''}
                    >
                        Process Document{newFiles.length > 1 ? 's' : ''}
                    </button>
                </div>
            </div>
        </DraggableModal>
    )
}

export default UploadModal
