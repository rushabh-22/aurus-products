import styles from '@/styles/document-vault.module.css';
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
    faDownload, faTrash, faEye, faExclamationTriangle, faCheckCircle
} from "@fortawesome/free-solid-svg-icons";
import { formatDocumentDate, FileStatusIcon, isFallbackCategoryDocument } from './FileStatusComponents';
import useTruncateFilename from '@/hooks/useTruncateFilename';
import { useRouter } from 'next/router';
import { useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useResults } from '@/context/ResultsContext';
import DocumentCategoryAssignment from './DocumentCategoryAssignment';
import { assignDocumentCategoryApi } from '@/utils/documentWorkflow';

const ROW_GRID_TEMPLATE =
    '40px minmax(220px,2fr) minmax(110px,0.2fr) minmax(80px,1.3fr) minmax(170px,1fr) minmax(100px,0.7fr) 80px 120px';

const ListView = ({ doc, isSelected, onSelectFile, onViewDocument, setShowDeleteModal, setDocumentToDelete }) => {
    const router = useRouter();
    const truncateFileName = useTruncateFilename();
    const { CategoryList, canManageAiDocumentWorkflows } = useAuth();
    const validationErrors = doc?.extracted_data?.validation_errors || [];
    const { fetchData } = useResults();
    const [loading, setLoading] = useState(false);
    const canManageDocumentWorkflow = canManageAiDocumentWorkflows();
    const requiresCategoryAssignment = isFallbackCategoryDocument(doc);
    const isNewDocument =
        doc?.uploaded_at &&
        (Date.now() - new Date(doc.uploaded_at).getTime()) < 1000 * 60 * 10;
    const documentRoute = `/document-vault/${doc?.loan_application?.loan_id}/${doc?.id}`;
    const primaryCategory = doc?.document_category?.[0]?.name || '—';
    const validationIssue =
        validationErrors[0]?.data ||
        validationErrors[0]?.message ||
        `${validationErrors.length} validation issue(s) found`;

    const handleAssignCategory = async ({ categoryName, documentType }) => {
        setLoading(true);
        try {
            if (categoryName && doc?.id) {
                await assignDocumentCategoryApi({
                    fileId: doc.id,
                    category: categoryName,
                    documentType,
                });
                await fetchData(doc?.loan_application?.loan_id, true);
            }
        } catch (error) {
            console.error('Error assigning category:', error);
            throw error;
        } finally {
            setLoading(false);
        }
    };

    const getValidationStatusClass = (file) => {
        switch (file?.validated_status) {
            case 'approved':
                return styles.flagApproved;
            case 'rejected':
                return styles.flagRejected;
            case 'pending':
                return styles.flagPending;
            default:
                return '';
        }
    };

    const validationStatusClass = getValidationStatusClass(doc);
    const statusLabel = requiresCategoryAssignment
        ? (canManageDocumentWorkflow ? 'Category required' : 'Pending review')
        : (validationErrors.length > 0 ? 'Pending validation' : 'Processed & Validated');
    const statusClassName = requiresCategoryAssignment || validationErrors.length > 0
        ? 'bg-yellow-100 text-yellow-700'
        : 'bg-green-100 text-green-700';
    const statusIcon = requiresCategoryAssignment || validationErrors.length > 0
        ? faExclamationTriangle
        : faCheckCircle;

    return (
        <div
            className={`
                relative grid items-center gap-4
                px-4 py-3
                bg-[var(--light)]
                hover:bg-[var(--bg-tertiary)]
                transition-all duration-200
                cursor-pointer
                border border-transparent
                ${isSelected ? 'shadow-[0_0_0_2px_var(--primary)]' : ''}
            `}
            style={{ gridTemplateColumns: ROW_GRID_TEMPLATE }}
            onClick={() => router.push(documentRoute)}
            title={
                doc?.validated_status === 'approved'
                    ? 'Approved'
                    : doc?.validated_status === 'rejected'
                    ? `Reject Reason:\n${doc?.notes || ''}`
                    : 'Pending Validation'
            }
        >
            {validationStatusClass && (
                <div className={`${styles.cornerFlag} ${validationStatusClass}`} />
            )}

            <div
                className="flex items-center justify-center"
                onClick={(e) => e.stopPropagation()}
            >
                <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={onSelectFile}
                    title="Select Document"
                    className="w-4 h-4 cursor-pointer accent-[var(--primary)]"
                />
            </div>

            <div className="flex items-center gap-3 min-w-0">
                <div className="flex-shrink-0">
                    <FileStatusIcon file={doc} />
                </div>

                <div className="flex items-center gap-2 min-w-0">
                    <div
                        className="
                            text-sm font-medium text-[var(--text-primary)]
                            truncate whitespace-nowrap
                        "
                        title={doc?.name}
                    >
                        {truncateFileName(doc?.name, 40)}
                    </div>

                    {isNewDocument && (
                        <span
                            className="
                                px-2 py-0.5
                                text-[10px]
                                font-semibold
                                rounded-full
                                bg-blue-100
                                text-blue-700
                                uppercase
                                tracking-wide
                                flex-shrink-0
                            "
                        >
                            New
                        </span>
                    )}
                </div>
            </div>

            <div
                className="
                    text-xs
                    text-[var(--text-secondary)]
                    whitespace-nowrap
                "
            >
                {formatDocumentDate(doc?.uploaded_at)}
            </div>

            <div
                className="flex items-center"
                onClick={(e) => e.stopPropagation()}
            >
                {requiresCategoryAssignment && canManageDocumentWorkflow ? (
                    <div className="flex items-center gap-2 w-full">
                        <DocumentCategoryAssignment
                            categories={CategoryList}
                            loading={loading}
                            compact
                            onAssign={handleAssignCategory}
                        />
                    </div>
                ) : requiresCategoryAssignment ? (
                    <span
                        className="
                            inline-flex items-center gap-2
                            rounded-full
                            bg-yellow-100
                            px-3 py-1.5
                            text-xs font-medium
                            text-yellow-700
                            whitespace-nowrap
                        "
                    >
                        Pending review
                    </span>
                ) : (
                    <div
                        className="
                            inline-flex items-center gap-2
                            rounded-full
                            text-[14px]
                            font-medium
                            text-[var(--text-primary)]
                            whitespace-nowrap
                        "
                        title={primaryCategory}
                    >
                        <span>{primaryCategory}</span>
                    </div>
                )}
            </div>

            <div className="flex items-center" title={validationErrors.length > 0 ? validationIssue : statusLabel}>
                <div
                    className={`
                        inline-flex items-center gap-2
                        px-3 py-1.5
                        rounded-full
                        text-xs
                        font-medium
                        whitespace-nowrap
                        ${statusClassName}
                    `}
                >
                    <FontAwesomeIcon icon={statusIcon} />
                    <span>{statusLabel}</span>
                </div>
            </div>

            <div className="text-xs text-[var(--text-secondary)]">
                {doc?.created_by || '—'}
            </div>

            <div className="text-xs text-[var(--text-secondary)]">
                {doc?.updated_by || '—'}
            </div>

            <div
                className="flex items-center gap-2 justify-end"
                onClick={(e) => e.stopPropagation()}
            >
                <button
                    className="
                        w-8 h-8
                        rounded-md
                        flex items-center justify-center
                        bg-gray-100
                        text-gray-500
                        hover:bg-[var(--primary)]
                        hover:text-white
                        transition-all
                    "
                    title="View"
                    onClick={() => router.push(documentRoute)}
                >
                    <FontAwesomeIcon icon={faEye} />
                </button>

                <button
                    className="
                        w-8 h-8
                        rounded-md
                        flex items-center justify-center
                        bg-gray-100
                        text-gray-500
                        hover:bg-[var(--primary)]
                        hover:text-white
                        transition-all
                    "
                    title="Download"
                >
                    <FontAwesomeIcon icon={faDownload} />
                </button>

                <button
                    className="
                        w-8 h-8
                        rounded-md
                        flex items-center justify-center
                        bg-gray-100
                        text-gray-500
                        hover:bg-red-500
                        hover:text-white
                        transition-all
                    "
                    title="Delete"
                    onClick={() => {
                        setDocumentToDelete(doc);
                        setShowDeleteModal(true);
                    }}
                >
                    <FontAwesomeIcon icon={faTrash} />
                </button>
            </div>
        </div>
    );
};

export default ListView;
