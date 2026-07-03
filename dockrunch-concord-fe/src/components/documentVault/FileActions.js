import { useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
    faTrash, faDownload, faSync,
    faCheck, faClose
} from "@fortawesome/free-solid-svg-icons";
import styles from '@/styles/document-vault.module.css';
import useFileDownloader from "@/hooks/useFileDownloader";
import ConfirmModal from "../shared/ConfirmModal";
import { API } from "@/utils/API";
import DraggableModal from "../shared/DraggableModal";
import { toast } from "react-toastify";
import { dispatchSubscriptionUsageRefresh } from "@/utils/subscriptionUsage";

const FileActions = ({ selectedFiles, setSelectedFiles, filteredResults, refetchData }) => {

    const [showDocumentStatusModal, setShowDocumentStatusModal] = useState(false);
    const [modalAction, setModalAction] = useState(null);
    const modalSize = modalAction === 'approve'
        ? { width: 500, height: 180 }
        : { width: 500, height: 320 };
    const [loadingModal, setLoadingModal] = useState(false);
    const [rejectionReason, setRejectionReason] = useState('');

    const [showConfirmDelete, setShowConfirmDelete] = useState(false);
    // Add referesh functionality with model displaying file preview and status.
    const { handleZipDownload } = useFileDownloader();

    const handleBulkDelete = async () => {
        try {
            await API.post(`/bulk-delete-files/`, { file_ids: selectedFiles })
            dispatchSubscriptionUsageRefresh();
            await refetchData();
            setSelectedFiles([]);
            setShowConfirmDelete(false);
        } catch (error) {
            console.error('Error deleting files:', error);
        }
    }

    const openModal = (action) => {
        setModalAction(action)
        setShowDocumentStatusModal(true)
    }

    const closeModal = () => {
        setShowDocumentStatusModal(false)
        setModalAction(null)
        setRejectionReason('') // Reset reason on close
    }

    const handleMultipleDocumentStatusUpdate = async (status) => {
        try {
            const res = await API.post(`/bulk-update-document-status/`, {
                file_ids: selectedFiles,
                status: status,
                notes: rejectionReason
            })
            if (res.status === 200) {
                await refetchData();
                setSelectedFiles([]);
                setShowDocumentStatusModal(false);
            } else {
                console.error("Failed to update document status:", res);
            }
        } catch (error) {
            console.error("Failed to update document status:", error);
        }
    }

    const hadleBulkDownload = async () => {
        const filesToDownload = filteredResults
            .filter(doc => selectedFiles.includes(doc.id))
            .map(doc => ({ url: doc.file, name: doc.name }));
        handleZipDownload(filesToDownload, 'downloads.zip');
    }

    const handleApproveConfirm = async () => {
        setLoadingModal(true)
        // console.log(`Approving document: ${file_id}`);
        try {
            const res = await handleMultipleDocumentStatusUpdate('approved', 'Document approved by user')
            // if (res.status === 200) {
            //     // await fetchAndUpdate();
            // } else {
            //     console.error("Failed to approve document:", res);
            // }
        } catch (error) {
            console.error("Failed to approve document:", error);
        } finally {
            closeModal();
            setLoadingModal(false)
        }
    };

    const handleRejectConfirm = async () => {
        setLoadingModal(true)
        if (!rejectionReason.trim()) {
            toast.warning("A reason is required to reject a document.");
            return;
        }
        // console.log(`Rejecting document: ${file_id} with reason: "${rejectionReason}"`);
        try {
            const res = await handleMultipleDocumentStatusUpdate('rejected', rejectionReason)
            // if (res.status === 200) {
            //     // await fetchAndUpdate();
            //     // await fetchData(loan_id,true)
            // } else {
            //     console.error("Failed to reject document:", res);
            // }
        } catch (error) {
            console.error("Failed to reject document:", error);
        } finally {
            closeModal();
            setLoadingModal(false)
        }
    };

    return (
        <div className='w-full flex justify-end'>
            {!selectedFiles.length
                ? (
                    <button
                        className='actionButton'
                        onClick={() => setSelectedFiles(filteredResults.map(doc => doc.id))}
                    >
                        Select All
                        <FontAwesomeIcon icon={faCheck} />
                    </button>
                ) : (
                    <div className={styles.fileActions}>
                        <div>
                            <button
                                className='actionButton'
                                onClick={() => openModal('approve')}
                                style={{ backgroundColor: 'var(--success)' }}
                            >
                                Approve {selectedFiles.length} files
                                <FontAwesomeIcon icon={faCheck} />
                            </button>
                            <button
                                className='actionButton mr-8'
                                onClick={() => openModal('reject')}
                                style={{ backgroundColor: 'var(--danger)' }}
                            >
                                Reject {selectedFiles.length} files
                                <FontAwesomeIcon icon={faClose} />
                            </button>
                        </div>
                        {/* <button
                            className='actionButton'
                        // onClick={handleBulkDelete}
                        >
                            Refresh
                            <FontAwesomeIcon icon={faSync} />
                        </button> */}
                        <div>
                            <button
                                className='actionButton'
                                onClick={hadleBulkDownload}
                                style={{ backgroundColor: 'var(--gray-300)' }}
                            >
                                <FontAwesomeIcon icon={faDownload} style={{ color: 'var(--primary)' }} />
                            </button>
                            <button
                                className='actionButton'
                                onClick={() => setShowConfirmDelete(true)}
                                style={{ backgroundColor: 'var(--gray-300)' }}
                            >
                                <FontAwesomeIcon icon={faTrash} style={{ color: 'var(--danger)' }} />
                            </button>
                            <button
                                className="actionButton"
                                onClick={() => setSelectedFiles([])}
                                style={{ backgroundColor: 'var(--danger)', height: '41px' }}
                            >
                                <div className="flex flex-col items-center">
                                    <div className="flex items-center gap-2" style={{ fontSize: '0.8rem' }}>
                                        Clear
                                    </div>
                                    <span style={{ fontSize: '0.7rem' }}>
                                        {selectedFiles.length} selected
                                    </span>
                                </div>
                                <FontAwesomeIcon icon={faClose} />
                            </button>
                        </div>
                    </div>
                )
            }
            {showConfirmDelete && (
                <ConfirmModal
                    data={{
                        title: "Confirm to Delete Files",
                        message: `Are you sure you want to delete the selected ${selectedFiles.length} files?`
                    }}
                    onConfirm={handleBulkDelete}
                    onCancel={() => setShowConfirmDelete(false)}
                />
            )}
            {showDocumentStatusModal && <DraggableModal
                title={modalAction === 'approve' ? 'Approve Document Confirmation' : 'Reject Document'}
                onClose={closeModal}
                initialSize={modalSize}
            >
                {loadingModal ? <div className={styles.loadingState}>Loading...</div> : <div className={styles.modalBody} style={{ padding: '0.5rem', content: 'center', display: 'flex', flexDirection: 'column', height: '100%', justifyContent: 'space-between' }}>
                    <div className={styles.modalContent}>
                        {modalAction === 'approve' ? (
                            <p style={{ textAlign: 'center', marginTop: '20px' }}>Are you sure you want to approve these {selectedFiles.length} documents ? This action cannot be undone.</p>
                        ) : (
                            <div className={styles.rejectionForm}>
                                <label htmlFor="rejectionReason" className={styles.formLabel} style={{ display: 'block', marginBottom: '8px', fontWeight: 'bold' }}>
                                    Reason for Rejection
                                </label>
                                <textarea
                                    id="rejectionReason"
                                    className={styles.rejectionTextarea}
                                    value={rejectionReason}
                                    onChange={(e) => setRejectionReason(e.target.value)}
                                    placeholder="Please provide a clear and concise reason for rejecting these documents. This will be shared with the borrower."
                                    rows={5}
                                    style={{ width: '100%', padding: '8px', borderRadius: '4px', border: '1px solid #ccc', fontSize: '1rem' }}
                                />
                            </div>
                        )}
                    </div>
                    <div className={styles.btnGroup} style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                        <button className={`${styles.btn} ${styles.btnSecondary}`} onClick={closeModal}>
                            Cancel
                        </button>
                        {modalAction === 'approve' ?
                            (<button className={`${styles.btn} ${styles.btnSuccess}`} onClick={handleApproveConfirm}>Yes, Approve</button>)
                            : (<button
                                className={`${styles.btn} ${styles.btnReject}`}
                                onClick={handleRejectConfirm}
                                disabled={!rejectionReason.trim()}
                            >
                                Submit Rejection
                            </button>)}
                    </div>
                </div>}
            </DraggableModal>}
        </div>
    )
}

export default FileActions
