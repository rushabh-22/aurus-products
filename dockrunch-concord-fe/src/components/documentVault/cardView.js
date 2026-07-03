// components/CardView.js
import { useState, useRef, useEffect } from 'react';
import { useRouter } from 'next/router';
import { useAuth } from '@/context/AuthContext';
import styles from '@/styles/document-vault.module.css';
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faDownload, faTrash, faEye, faEllipsisV, faFilePdf } from "@fortawesome/free-solid-svg-icons";
import useTruncateFilename from '@/hooks/useTruncateFilename';
import { getFileFormat, formatDocumentDate, FileStatusIcon, isFallbackCategoryDocument } from './FileStatusComponents';
import { useResults } from '@/context/ResultsContext';
import DocumentCategoryAssignment from './DocumentCategoryAssignment';
import { assignDocumentCategoryApi } from '@/utils/documentWorkflow';

const CardView = ({ doc, isSelected, onSelectFile, onViewDocument, setShowDeleteModal, setDocumentToDelete }) => {

  const router = useRouter();
  const truncateFileName = useTruncateFilename();
  const { CategoryList, canManageAiDocumentWorkflows } = useAuth();
  const { fetchData } = useResults();
  const [showMenu, setShowMenu] = useState(false);
  const menuRef = useRef(null);
  const [loading, setLoading] = useState(false);
  const canManageDocumentWorkflow = canManageAiDocumentWorkflows();


  const handleAssignCategory = async ({ categoryName, documentType }) => {
    setLoading(true);
    try {
      if (categoryName && doc.id) {
        await assignDocumentCategoryApi({
          fileId: doc.id,
          category: categoryName,
          documentType,
        });
        await fetchData(doc?.loan_application?.loan_id, true);
      }
      return
    } catch (error) {
      console.error('Error assigning category:', error);
      throw error;
    }
    finally {
      setLoading(false);
    }
  };

  const validationErrors = doc?.extracted_data?.validation_errors || [];
  const isPdf = getFileFormat(doc.file) === 'pdf' || /(^|\.)(pdf)(\?|$)/i.test(doc.file);
  const status = doc.status?.toLowerCase() || 'pending';
  const requiresCategoryAssignment = isFallbackCategoryDocument(doc);
  const getStatusText = () => {
    const statusLabel = status.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());

    if (status === 'rejected') {
      return statusLabel;
    }
    if (status === 'error') {
      return 'Review Required';
    }
    if (validationErrors.length > 0) {
      return `Pending Validation (${validationErrors.length} issues)`;
    }
    if (['processed', 'validated', 'completed', 'approved'].includes(status)) {
      return 'Processed & Validated';
    }
    return statusLabel;
  };

  const getStatusClass = () => {
    if (status === 'rejected') {
      return styles.rejected;
    }
    if (requiresCategoryAssignment) {
      return styles.pending_validation;
    }
    if (validationErrors.length > 0) {
      return styles.pending_validation;
    }
    return styles[status] || styles.pending;
  };

  // Add the validation status class function from index.js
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

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setShowMenu(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [menuRef]);

  // Get the validation status class for the current document
  const validationStatusClass = getValidationStatusClass(doc);

  return (
    <div
      className={`${styles.documentCardThumbnail} ${isSelected ? styles.documentCardThumbnailActive : ''}`}
      onClick={() => router.push(`/document-vault/${doc.loan_application.loan_id}/${doc.id}`)} // open page instead of modal
      role="button"
      tabIndex={0}
      title={doc.validated_status === 'approved' ? 'Approved' : doc.validated_status === 'rejected' ? 'Reject Reason:' + '\n' + doc.notes : 'Pending Validation'}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && router.push(`/document-vault/${doc.loan_application.loan_id}/${doc.id}`)} // open page
    >


      <div className={styles.documentThumbnailSmall}>
        <input
          type="checkbox"
          className={styles.selectCheckbox}
          checked={isSelected}
          onChange={onSelectFile}
          title="Select Document"

          onClick={(e) => e.stopPropagation()}
        />

        {getFileFormat(doc?.file)
          ? <FontAwesomeIcon className={styles.filePdf} style={{ fontSize: '60px' }} icon={faFilePdf} />
          : <img src={doc?.file} alt={doc?.name} style={{ maxHeight: '60px', maxWidth: '60px' }} />
        }

        <div className={styles.statusIconOverlay}>
          {/* <FileStatusIcon file={doc} /> */}
          {validationStatusClass && <div className={`${styles.cornerFlag} ${validationStatusClass}`} />}
        </div>
      </div>

      <div className={styles.documentInfoThumbnail}>
        <div className={styles.documentNameThumbnail} title={doc?.name}>
          {truncateFileName(doc?.name, 24)}
        </div>
        <div className={styles.documentMetaThumbnail}>
          {formatDocumentDate(doc.uploaded_at)}
        </div>
      </div>

      <div className={`${styles.statusBar} ${getStatusClass()}`}>
        {requiresCategoryAssignment && canManageDocumentWorkflow ?
          <div className='flex flex-row items-center gap-2' onClick={(e) => e.stopPropagation()}>
            <DocumentCategoryAssignment
              categories={CategoryList}
              loading={loading}
              onAssign={handleAssignCategory}
              buttonClassName="actionButton h-8"
            />
          </div>
          : requiresCategoryAssignment ? (
            <span>
              Pending Review
            </span>
          )
          :
          <span>
            {getStatusText()}
          </span>
        }
        <div className={styles.menuContainer} ref={menuRef}>
          <button
            className={styles.menuButton}
            onClick={(e) => {
              e.stopPropagation();
              setShowMenu(prev => !prev);
            }}
          >
            <FontAwesomeIcon icon={faEllipsisV} style={{ height: '1rem', width: '1rem', fontSize: '20px' }} />
          </button>
          {showMenu && (
            <div className={styles.dropdownMenu} title="More Actions" onClick={(e) => e.stopPropagation()}>
              <button onClick={() => router.push(`/document-vault/${doc?.loan_application?.loan_id}/${doc.id}`)}> {/* View now routes */}
                <FontAwesomeIcon icon={faEye} /> View
              </button>
              <button onClick={() => console.log('Download')}> {/* TODO: Add download functionality */}
                <FontAwesomeIcon icon={faDownload} /> Download
              </button>
              <button
                onClick={() => {
                  setDocumentToDelete(doc);
                  setShowDeleteModal(true);
                  setShowMenu(false);
                }}
                className={styles.deleteButton}
              >
                <FontAwesomeIcon icon={faTrash} /> Delete
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default CardView;
