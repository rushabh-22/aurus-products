import { useEffect, useMemo, useState } from 'react';
import { useIdentityDragDrop } from '@/hooks/useIdentityDragDrop';
import { useIdentityAssignmentSubmit } from '@/hooks/useIdentityAssignmentSubmit';
import {
    getExistingCoBorrowerNumbers,
    getIdentitiesByRole,
} from '@/utils/identityAssignment';
import {
    buildIdentifyingFileIdSet,
    buildIdentitySourceLists,
    getCompletedIdentifyingFiles,
    getNextCoBorrowerBoxNumber,
    hasIdentityAssignmentsChanged,
    identityHasIdentifyingDocumentName,
    toggleSelectedIdentity,
    withIdentityRole,
    withMultipleIdentityRoles,
    withoutSelectedIdentities,
} from '@/utils/identityAssignmentState';

export const useIdentityAssignment = ({
    originalIdentities,
    updateIdentities,
    loanID,
    documentsRevision,
    files,
}) => {
    const [lastValidatedRevision, setLastValidatedRevision] = useState(null);
    const [uiDirty, setUiDirty] = useState(false);
    const [identities, setIdentities] = useState([]);
    const [coBorrowerBoxes, setCoBorrowerBoxes] = useState([1]);
    const [selectedIdentities, setSelectedIdentities] = useState(new Set());
    const [primaryValidationAttempted, setPrimaryValidationAttempted] = useState(false);

    const {
        borrowerSelectionSourceIdentities,
        hiddenOriginalIdentities,
    } = useMemo(
        () => buildIdentitySourceLists(originalIdentities || []),
        [originalIdentities]
    );

    useEffect(() => {
        if (uiDirty) return;

        setIdentities(borrowerSelectionSourceIdentities);
        setCoBorrowerBoxes(getExistingCoBorrowerNumbers(borrowerSelectionSourceIdentities));
        setSelectedIdentities(new Set());
        setPrimaryValidationAttempted(false);
    }, [borrowerSelectionSourceIdentities, uiDirty]);

    const hasChanges = useMemo(
        () => hasIdentityAssignmentsChanged(borrowerSelectionSourceIdentities, identities),
        [borrowerSelectionSourceIdentities, identities]
    );

    const unknownIdentities = useMemo(
        () => getIdentitiesByRole(identities, 'unknown'),
        [identities]
    );

    const primaryBorrowerIdentities = useMemo(
        () => getIdentitiesByRole(identities, 'primary_borrower'),
        [identities]
    );

    const completedIdentifyingFiles = useMemo(() => getCompletedIdentifyingFiles(files || []), [files]);

    const hasSubmittedIdentifyingDocuments = completedIdentifyingFiles.length > 0;

    const identifyingFileIds = useMemo(() => buildIdentifyingFileIdSet(completedIdentifyingFiles), [completedIdentifyingFiles]);

    const primaryHasIdentifyingDocumentName = useMemo(
        () => primaryBorrowerIdentities.some((identity) =>
            identityHasIdentifyingDocumentName(identity, identifyingFileIds)
        ),
        [identifyingFileIds, primaryBorrowerIdentities]
    );

    const shouldShowValidate = useMemo(() => {
        if (uiDirty) return true;
        if (!documentsRevision) return false;
        return documentsRevision !== lastValidatedRevision;
    }, [documentsRevision, lastValidatedRevision, uiDirty]);

    const getRoleIdentities = (role) => getIdentitiesByRole(identities, role);

    const updateIdentityRole = (identity, newRole) => {
        setPrimaryValidationAttempted(false);
        setIdentities((prev) => withIdentityRole(prev, identity, newRole));
    };

    const updateMultipleIdentityRoles = (identityList, newRole) => {
        setPrimaryValidationAttempted(false);
        setIdentities((prev) => withMultipleIdentityRoles(prev, identityList, newRole));
    };

    const addCoBorrowerBox = () => {
        setUiDirty(true);
        setCoBorrowerBoxes((prev) => [...prev, getNextCoBorrowerBoxNumber(prev)]);
    };

    const removeCoBorrowerBox = (boxNumber) => {
        setUiDirty(true);
        if (coBorrowerBoxes.length <= 1) return;

        const roleToRemove = `co_borrower${boxNumber}`;
        setIdentities((prev) =>
            prev.map((item) =>
                item.role === roleToRemove ? { ...item, role: 'unknown' } : item
            )
        );
        setCoBorrowerBoxes((prev) => prev.filter((num) => num !== boxNumber));
    };

    const removeIdentityFromRole = (identity) => {
        updateIdentityRole(identity, 'unknown');
        setUiDirty(true);
    };

    const handleCheckboxChange = (identity, isChecked) => {
        setSelectedIdentities((prev) => toggleSelectedIdentity(prev, identity, isChecked));
    };

    const dragDrop = useIdentityDragDrop({
        selectedIdentities,
        setSelectedIdentities,
        setUiDirty,
        unknownIdentities,
        updateMultipleIdentityRoles,
    });

    const handleDeleteIdentities = () => {
        if (selectedIdentities.size === 0) return;
        setPrimaryValidationAttempted(false);
        setIdentities((prev) => withoutSelectedIdentities(prev, selectedIdentities));
        setSelectedIdentities(new Set());
        setUiDirty(true);
    };

    const handleReset = () => {
        setIdentities(borrowerSelectionSourceIdentities);
        setCoBorrowerBoxes(getExistingCoBorrowerNumbers(borrowerSelectionSourceIdentities));
        setSelectedIdentities(new Set());
        setUiDirty(false);
        setPrimaryValidationAttempted(false);
    };

    const { handleSubmit, validating } = useIdentityAssignmentSubmit({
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
    });

    return {
        borrowerSelectionSourceIdentities,
        coBorrowerBoxes,
        getRoleIdentities,
        handleCheckboxChange,
        handleDeleteIdentities,
        ...dragDrop,
        handleReset,
        handleSubmit,
        hasChanges,
        hasSubmittedIdentifyingDocuments,
        identities,
        primaryBorrowerIdentities,
        removeCoBorrowerBox,
        removeIdentityFromRole,
        selectedIdentities,
        shouldShowExtractedNamesPanel: unknownIdentities.length > 0,
        shouldShowValidate,
        showPrimaryBorrowerError: primaryValidationAttempted && !primaryHasIdentifyingDocumentName,
        unknownIdentities,
        addCoBorrowerBox,
        validating,
    };
};
