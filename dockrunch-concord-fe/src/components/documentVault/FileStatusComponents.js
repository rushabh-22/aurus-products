import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
    faExclamationTriangle, faCheckCircle, faSpinner, faClock, faTimesCircle, faQuestionCircle, faExclamationCircle
} from "@fortawesome/free-solid-svg-icons";
import styles from '@/styles/document-vault.module.css';
import { formatPacificDateOrDateOnly } from '@/utils/dates';

export const isFallbackCategoryDocument = (file) => {
    const categories = file?.document_category || file?.category || [];
    const primaryCategory = categories?.[0]?.name?.trim?.().toLowerCase?.() || '';
    const documentTypeName = (
        file?.document_type_name
        || file?.document_type
        || ''
    ).trim().toLowerCase();

    return primaryCategory === 'other' || (!categories?.length && documentTypeName === 'other');
};

export const FileStatusIcon = ({ file }) => {
    const validationErrors = file?.extracted_data?.validation_errors || [];

    // Helper function to create FontAwesome icon
    const createIcon = (icon, color, extraProps = {}) => (
        <FontAwesomeIcon
            icon={icon}
            style={{ color: `var(--${color})` }}
            {...extraProps}
        />
    );

    // Check validation status first - this takes priority over processing status
    if (file.validated_status === 'approved') {
        return createIcon(faCheckCircle, 'success');
    }

    if (file.validated_status === 'rejected') {
        return createIcon(faTimesCircle, 'danger');
    }

    if (file.validated_status === 'pending') {
        return createIcon(faClock, 'warning');
    }

    // Handle completed and post_processed cases (same logic)
    // if (file.status === 'completed' || file.status === 'post_processed') {
    //     const hasValidationErrors = validationErrors.length > 0;
    //     // const hasMissingDataErrors = validationErrors.some(e => e.type === 'missing_data');
    //     return hasValidationErrors
    //         ? createIcon(faExclamationTriangle, 'warning')
    //         : createIcon(faCheckCircle, 'success');
    // }

    // // Handle other status cases
    // switch (file.status) {
    //     case 'processing':
    //         return createIcon(faSpinner, 'warning', { spin: true });
    //     case 'pending':
    //         return createIcon(faClock, 'warning');
    //     case 'error':
    //         return createIcon(faExclamationCircle, 'not_processed');
    //     case 'invalid':
    //         return createIcon(faTimesCircle, 'danger');
    //     default:
    //         return createIcon(faQuestionCircle, 'warning');
    // }
};

export const FileStatus = ({ file, onClick }) => {
    const validationErrors = file?.extracted_data?.validation_errors || [];
    const hasValidationErrors = validationErrors.length > 0;

    // Helper function to create status div
    const createStatusDiv = (statusClass, text, showErrorCount = false) => (
        <div className={`${styles.statusInfo} ${statusClass}`} onClick={onClick}>
            {text}
            {showErrorCount && (
                <span className={styles.validationErrorCount}>
                    ({validationErrors.length} issues)
                </span>
            )}
        </div>
    );

    // Handle completed and post_processed cases (identical logic)
    if (file.status === 'completed' || file.status === 'post_processed') {
        return hasValidationErrors
            ? createStatusDiv('statusInProgress', 'Pending Validation', true)
            : createStatusDiv('statusCompleted', 'Processed & Validated');
    }

    // Handle other status cases
    switch (file.status) {
        case 'processing':
            return createStatusDiv('statusInProgress', 'Processing');
        case 'pending':
            return createStatusDiv('statusNew', 'Pending');
        case 'error':
        case 'invalid':
        default:
            return createStatusDiv('statusRejected', 'Error');
    }
};

export const getFileFormat = (file) => {
    // Check if the URL contains Cloudinary domain
    if (file.includes('res.cloudinary.com')) {
        return false;
    }
    // Check if the URL contains Azure blob storage domain
    if (file.includes('.blob.')) {
        return true;
    }
    // Fallback: check file extension (your original logic)
    const extension = file.split('.').pop();
    const fileExtensions = ['pdf', 'doc', 'docx'];
    return fileExtensions.includes(extension);
}

export const formatDocumentDate = (dateString) => {
    return formatPacificDateOrDateOnly(dateString, {
        year: 'numeric',
        month: 'short',
        day: 'numeric'
    });
};
