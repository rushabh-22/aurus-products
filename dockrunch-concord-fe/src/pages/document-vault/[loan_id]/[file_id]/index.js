import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { useRouter } from "next/router";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faExclamationTriangle,
  faAngleDoubleUp,
  faAngleDoubleDown,
  faArrowLeftLong,
  faArrowRightLong,
  faCheckCircle,
  faFlag,
  faEye,
  faFileAlt,
  faGripVertical
} from "@fortawesome/free-solid-svg-icons";
import Layout from "@/components/layout/Layout";
import styles from "@/styles/document-vault.module.css";
import { API } from "@/utils/API";
import { useResults } from "@/context/ResultsContext";
import useTruncateFilename from "@/hooks/useTruncateFilename";
import ResultDetails from "@/components/documentVault/ResultDetails";
import FilePreview from "@/components/documentVault/FilePreview";
import DraggableModal from "@/components/shared/DraggableModal";
import { useAuth } from "@/context/AuthContext";
import { toast } from "react-toastify";
// import { FileStatusIcon, formatDocumentDate } from "@/components/documentVault/FileStatusComponents";

export default function DocumentViewPage() {
  const router = useRouter()
  const { loan_id, file_id } = router.query || {}
  const [results, setResults] = useState(null)
  const [loading, setLoading] = useState(true)
  const [showValidations, setShowValidations] = useState(false)
  const [loanInfo, setLoanInfo] = useState(null)
  const [files, setFiles] = useState([])
  const [splitRatio, setSplitRatio] = useState(70) // 70% for preview, 30% for details
  const [isResizing, setIsResizing] = useState(false)
  const { fetchData, setSelectedLoan, setLoanFiles } = useResults()
  const truncateFileName = useTruncateFilename()
  const containerRef = useRef(null)
  const [showDocumentStatusModal, setShowDocumentStatusModal] = useState(false)
  const [modalAction, setModalAction] = useState(null) // 'approve' or 'reject'
  const [rejectionReason, setRejectionReason] = useState('')
  const [loadingModal, setLoadingModal] = useState(false)
  const { logout } = useAuth();

  const modalSize = modalAction === 'approve'
    ? { width: 500, height: 180 }
    : { width: 500, height: 320 };

  const applyLoanPayload = (payload) => {
    setLoanInfo(payload.loan)
    setFiles(payload.uploaded_files || [])
    setSelectedLoan(payload.loan)
    setLoanFiles(payload.uploaded_files || [])
  }

  const fetchFileFromLoan = async () => {
    if (!loan_id || !file_id) return null
    const res = await API.get("/get-loan/", { params: { loan_id: loan_id } })
    applyLoanPayload(res.data)
    return (res.data.uploaded_files || []).find(file => String(file.id) === String(file_id)) || null
  }

  const fetchFileData = async () => {
    if (!file_id) return
    setLoading(true)
    try {
      const res = await API.get("/get-results/", { params: { fileID: file_id } })
      setResults(res.data)
    } catch (error) {
      try {
        const fileFromLoan = await fetchFileFromLoan()
        if (fileFromLoan) {
          setResults(fileFromLoan)
        } else {
          console.error("Document detail not found in loan payload:", error)
          setResults(null)
        }
      } catch (fallbackError) {
        console.error("Failed to load document details:", fallbackError)
        setResults(null)
      }
    } finally {
      setLoading(false)
    }
  }

  const fetchLoanInfo = async () => {
    if (!loan_id) return
    try {
      // Assuming there's an API endpoint for loan info
      const res = await API.get("/get-loan/", { params: { loan_id: loan_id } })
      applyLoanPayload(res.data)

    } catch (error) {
      console.log(error);
      toast.error("Failed to load loan information. Please try again later.");
      await logout();
      // router.push('/login');
    }
  }

  // Handle mouse events for resizing
  const handleMouseDown = useCallback((e) => {
    e.preventDefault()
    setIsResizing(true)
  }, [])

  const handleMouseMove = useCallback((e) => {
    if (!isResizing || !containerRef.current) return

    const container = containerRef.current
    const containerRect = container.getBoundingClientRect()
    const mouseX = e.clientX - containerRect.left
    const containerWidth = containerRect.width
    const newRatio = Math.max(20, Math.min(80, (mouseX / containerWidth) * 100))

    setSplitRatio(newRatio)
  }, [isResizing])

  const handleMouseUp = useCallback(() => {
    setIsResizing(false)
  }, [])

  // Add event listeners for mouse events
  useEffect(() => {
    if (isResizing) {
      document.addEventListener('mousemove', handleMouseMove)
      document.addEventListener('mouseup', handleMouseUp)
      document.body.style.cursor = 'col-resize'
      document.body.style.userSelect = 'none'
    } else {
      document.removeEventListener('mousemove', handleMouseMove)
      document.removeEventListener('mouseup', handleMouseUp)
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
    }

    return () => {
      document.removeEventListener('mousemove', handleMouseMove)
      document.removeEventListener('mouseup', handleMouseUp)
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
    }
  }, [isResizing, handleMouseMove, handleMouseUp])

  // Ensure loan files are loaded (and reloaded if missing)
  useEffect(() => {
    if (!loan_id) return
    if (!loanInfo) {
      fetchLoanInfo()
    }
  }, [loan_id, loanInfo])

  useEffect(() => { fetchFileData() }, [file_id])

  useEffect(() => { 
    fetchLoanInfo() 
  }, [loan_id])

  // Find current index by route param first; fall back to loaded result id
  const currentIndex = useMemo(() => {
    if (!files.length) return -1
    const idxByRoute = files.findIndex(f => String(f.id) === String(file_id))
    if (idxByRoute !== -1) return idxByRoute
    if (results?.id) return files.findIndex(f => String(f.id) === String(results.id))
    return -1
  }, [files, file_id, results?.id])

  const canNavigate = currentIndex !== -1

  const goToIndex = useCallback((idxDelta) => {
    if (!canNavigate) return
    const nextIdx = (currentIndex + idxDelta + files.length) % files.length
    const next = files[nextIdx]
    if (!next) return
    router.replace(
      `/document-vault/${encodeURIComponent(loan_id)}/${encodeURIComponent(next.id)}`,
      undefined,
      { shallow: false }
    )
  }, [canNavigate, currentIndex, files, loan_id, router])

  const selectDocument = (documentId) => {
    router.replace(
      `/document-vault/${encodeURIComponent(loan_id)}/${encodeURIComponent(documentId)}`,
      undefined,
      { shallow: false }
    )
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

  const handleApproveConfirm = async () => {
    setLoadingModal(true)
    try {
      const res = await handleDocumentStatusUpdate('approved', 'Document approved by user')
      if (res.status === 200) {
        await fetchAndUpdate();
        // Add this line to ensure context is updated
        await fetchData(loan_id, true);
        toast.success('Document approved successfully.');
      } else {
        console.error("Failed to approve document:", res);
      }
    } catch (error) {
      console.error("Failed to approve document:", error);
      toast.error(error?.response?.data?.error || 'Failed to approve document.');
    } finally {
      closeModal();
      setLoadingModal(false)
    }
  };

  const handleRejectConfirm = async () => {
    setLoadingModal(true)
    if (!rejectionReason.trim()) {
      toast.warning("A reason is required to reject a document.");
      setLoadingModal(false)
      return;
    }
    try {
      const res = await handleDocumentStatusUpdate('rejected', rejectionReason)
      if (res.status === 200) {
        await fetchAndUpdate();
        await fetchData(loan_id, true);
        toast.success('Document rejected and applicant notified.');
      } else {
        console.error("Failed to reject document:", res);
      }
    } catch (error) {
      console.error("Failed to reject document:", error);
      toast.error(error?.response?.data?.error || 'Failed to reject document.');
    } finally {
      closeModal();
      setLoadingModal(false)
    }
  };

  const handleDocumentStatusUpdate = async (status, notes) => {
    return API.post("/update-document-status/", {
      file_id: file_id,
      status: status,
      notes: notes
    })
  }

  // Use the same status logic as FileStatusComponents
  const getStatusText = (file) => {
    const validationErrors = file?.extracted_data?.validation_errors || [];
    const hasValidationErrors = validationErrors.length > 0;

    // Handle completed and post_processed cases (same logic as FileStatusComponents)
    if (file.status === 'completed' || file.status === 'post_processed') {
      return hasValidationErrors
        ? `Pending Validation (${validationErrors.length} issues)`
        : 'Processed & Validated';
    }

    // Handle other status cases
    switch (file.status) {
      case 'processing':
        return 'Processing';
      case 'pending':
        return 'Pending';
      case 'error':
        return 'Review Required';
      case 'invalid':
        return 'Error';
      default:
        return 'Unknown Status';
    }
  };

  const getStatusClass = (file) => {
    const validationErrors = file?.extracted_data?.validation_errors || [];
    const hasValidationErrors = validationErrors.length > 0;

    // Handle completed and post_processed cases
    if (file.status === 'completed' || file.status === 'post_processed') {
      return hasValidationErrors ? styles.statusPending : styles.statusVerified;
    }

    // Handle other status cases
    switch (file.status) {
      case 'processing':
      case 'pending':
        return styles.statusPending;
      case 'error':
        return styles.statusError;
      case 'invalid':
        return styles.statusError;
      default:
        return styles.statusPending;
    }
  }

  const getValidationStatusClass = (doc) => {
    switch (doc.validated_status) {
      case 'approved':
        return styles.flagApproved
      case 'rejected':
        return styles.flagRejected
      case 'pending':
        return styles.flagPending
      default:
        return ''
    }
  }

  const displayErrors = results?.extracted_data?.validation_errors || []
  const pageTitle = results
    ? `${truncateFileName(results.name)} (${results.document_type_name || results.document_type})`
    : "Loading Document..."

  const fetchAndUpdate = async () => {
    await fetchLoanInfo()
    await fetchData(loan_id, true)
    await fetchFileData()

  }

  return (
    <Layout title="Document Verification" backButton={true}>
      <div className={styles.verificationPage}>
        {/* Loan Information Card */}
        {loanInfo && (
          <div className={styles.loanInfoCard}>
            <div className={styles.loanDetails}>
              <div className={styles.loanDetailItem}>
                <span className={styles.loanDetailLabel}>Loan ID</span>
                <span className={styles.loanDetailValue}>{loanInfo.loan_id}</span>
              </div>
              <div className={styles.loanDetailItem}>
                <span className={styles.loanDetailLabel}>Borrower</span>
                <span className={styles.loanDetailValue}>{loanInfo.name}</span>
              </div>
              <div className={styles.loanDetailItem}>
                <span className={styles.loanDetailLabel}>Loan Amount</span>
                <span className={styles.loanDetailValue}>{loanInfo.amount_formatted}</span>
              </div>
              <div className={styles.loanDetailItem}>
                <span className={styles.loanDetailLabel}>Property</span>
                <span className={styles.loanDetailValue}>{loanInfo.address}</span>
              </div>
            </div>
            <div className={styles.loanProgress}>
              <span>{files.filter(f => f.validated_status === 'approved').length || 0}/{files.length || 0} Documents Verified</span>
            </div>
          </div>
        )}

        {/* Document Verification Container */}
        <div className={styles.verificationContainer}>
       

          {/* Document Preview */}
          <div className={styles.documentPreview1}>
          {/* Scrollable content area */}
          <div className={styles.documentPreviewContent} ref={containerRef}>
            {loading ? (
              <div className={styles.loadingState}>Loading preview...</div>
            ) : results ? (
              <FilePreview results={results} />
            ) : (
              <div className={styles.noPreview}>No preview available.</div>
            )}

            <div
              className={styles.resizer}
              onMouseDown={handleMouseDown}
              title="Drag to resize"
            >
              <FontAwesomeIcon icon={faGripVertical} />
            </div>

            <div style={{ width: `${100 - splitRatio}%` }}>
              {loading ? (
                <div className={styles.loadingState}>Loading details...</div>
              ) : results ? (
                <ResultDetails results={results} fetchDataAndUpdate={fetchAndUpdate} />
              ) : (
                <div className={styles.noData}>No details to display.</div>
              )}
            </div>
          </div>

          {/* ✅ COMBINED Sticky Bottom Section - Validation + Actions */}
          <div className={styles.stickyBottomSection}>
            
            {/* Validation Errors (if any) */}
            {displayErrors.length > 0 && (
              <div
                className={styles.validationErrorsBar}
                onClick={() => setShowValidations(prev => !prev)}
              >
                <h3>
                  <FontAwesomeIcon
                    icon={showValidations ? faAngleDoubleDown : faAngleDoubleUp}
                    style={{ color: "var(--warning)" }}
                  />
                  Review Validation Errors ({displayErrors.length})
                  <FontAwesomeIcon icon={faExclamationTriangle} />
                </h3>
                {showValidations && (
                  <ul>
                    {displayErrors.map((e, i) => (
                      <li key={i}>{e.data || e.message}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {/* Action Buttons */}
            <div className={styles.stickyActions}>
              <div className={styles.btnGroup}>
                <button
                  className={`${styles.btn} ${styles.btnSecondary}`}
                  onClick={() => goToIndex(-1)}
                  disabled={!canNavigate || currentIndex === 0}
                >
                  <FontAwesomeIcon icon={faArrowLeftLong} /> Previous Document
                </button>
                <button
                  className={`${styles.btn} ${styles.btnPrimary}`}
                  onClick={() => goToIndex(1)}
                  disabled={!canNavigate || currentIndex === files.length - 1}
                >
                  Next Document <FontAwesomeIcon icon={faArrowRightLong} />
                </button>
              </div>
              <div className={styles.btnGroup}>
                <button
                  className={`${styles.btn} ${styles.btnReject}`}
                  onClick={() => openModal('reject')}
                >
                  <FontAwesomeIcon icon={faFlag} /> Reject Document
                </button>
                <button
                  className={`${styles.btn} ${styles.btnSuccess}`}
                  onClick={() => openModal('approve')}
                >
                  <FontAwesomeIcon icon={faCheckCircle} /> Approve Document
                </button>
              </div>
            </div>
          </div>
          </div>
        </div>
      </div>
      {showDocumentStatusModal && <DraggableModal
        title={modalAction === 'approve' ? 'Approve Document Confirmation' : 'Reject Document'}
        onClose={closeModal}
        initialSize={modalSize}
      >
        {loadingModal ? <div className={styles.loadingState}>Loading...</div> : <div className={styles.modalBody} style={{ padding: '0.5rem', content: 'center', display: 'flex', flexDirection: 'column', height: '100%', justifyContent: 'space-between' }}>
          <div className={styles.modalContent}>
            {modalAction === 'approve' ? (
              <p style={{ textAlign: 'center', marginTop: '20px' }}>Are you sure you want to approve this document? This action cannot be undone.</p>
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
                  placeholder="Please provide a clear and concise reason for rejecting the document. This will be shared with the borrower."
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
    </Layout>
  )
}
