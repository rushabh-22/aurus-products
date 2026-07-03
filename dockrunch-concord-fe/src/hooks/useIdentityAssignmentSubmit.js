import { useState } from 'react';
import { toast } from 'react-toastify';
import { clearBorrowerValidationState } from '@/utils/identityAssignmentState';

export const useIdentityAssignmentSubmit = ({
    documentsRevision,
    hiddenOriginalIdentities,
    identities,
    loanID,
    primaryHasIdentifyingDocumentName,
    setLastValidatedRevision,
    setPrimaryValidationAttempted,
    setSelectedIdentities,
    setUiDirty,
    updateIdentities,
}) => {
    const [validating, setValidating] = useState(false);

    const handleSubmit = async (event) => {
        event.preventDefault();
        setPrimaryValidationAttempted(true);
        if (!primaryHasIdentifyingDocumentName) return;

        try {
            setValidating(true);
            await updateIdentities([...identities, ...hiddenOriginalIdentities]);
            setLastValidatedRevision(documentsRevision);
            setSelectedIdentities(new Set());
            setUiDirty(false);
            clearBorrowerValidationState(loanID);
            toast.success('Identities validated successfully!');
        } catch (error) {
            console.error('Failed to update identities:', error);
            if (error?.response?.data?.code === 'identifying_document_required') {
                setPrimaryValidationAttempted(true);
                return;
            }
            const errorMessage =
                error?.response?.data?.error ||
                'Failed to update identities. Please try again.';
            toast.error(errorMessage);
        } finally {
            setValidating(false);
        }
    };

    return { handleSubmit, validating };
};
