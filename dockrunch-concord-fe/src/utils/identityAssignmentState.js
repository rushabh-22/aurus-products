import { isIdentifyingDocumentFile } from '@/utils/borrowerIdentitySelection';
import { getIdentityUiKey } from '@/utils/identityAssignment';

export const buildIdentitySourceLists = (originalIdentities = []) => {
    const namedOriginalIdentities = originalIdentities
        .filter((identity) => String(identity?.name || '').trim());
    const visibleOriginalIdentities = namedOriginalIdentities
        .filter((identity) => !identity?.hiddenFromBorrowerSelection);
    const borrowerSelectionSourceIdentities = visibleOriginalIdentities.length > 0
        ? visibleOriginalIdentities
        : namedOriginalIdentities;

    return {
        borrowerSelectionSourceIdentities,
        hiddenOriginalIdentities: originalIdentities
            .filter((identity) => !borrowerSelectionSourceIdentities.includes(identity)),
    };
};

export const hasIdentityAssignmentsChanged = (sourceIdentities = [], currentIdentities = []) => {
    if (sourceIdentities.length !== currentIdentities.length) return true;

    const originalIdentitiesByKey = new Map(
        sourceIdentities.map((identity) => [getIdentityUiKey(identity), identity])
    );

    return currentIdentities.some((identity) => {
        const original = originalIdentitiesByKey.get(getIdentityUiKey(identity));
        return !original || original.role !== identity.role || original.name !== identity.name;
    });
};

export const getCompletedIdentifyingFiles = (files = []) => (
    files.filter((file) => file?.status === 'completed' && isIdentifyingDocumentFile(file))
);

export const buildIdentifyingFileIdSet = (files = []) => (
    new Set(files.map((file) => String(file.id)))
);

export const identityHasIdentifyingDocumentName = (identity, identifyingFileIds) => {
    if (!identity) return false;
    if (identity.fromIdentifyingDocument || identity.identifyingDocumentName) return true;
    if (Array.isArray(identity.identifyingSourceFileIds) && identity.identifyingSourceFileIds.length > 0) {
        return true;
    }

    const fileIds = [
        identity.file_id,
        identity.fileId,
        identity.fileID,
        ...(Array.isArray(identity.sourceFileIds) ? identity.sourceFileIds : []),
    ]
        .filter((value) => value !== undefined && value !== null && value !== '')
        .map((value) => String(value));

    return fileIds.some((fileId) => identifyingFileIds.has(fileId));
};

export const getNextCoBorrowerBoxNumber = (boxes = []) => {
    const sortedBoxes = [...boxes].sort((a, b) => a - b);
    let nextNumber = 1;
    for (const num of sortedBoxes) {
        if (num === nextNumber) nextNumber += 1;
        else break;
    }
    return nextNumber;
};

export const withIdentityRole = (identities, identity, newRole) => {
    const identityKey = getIdentityUiKey(identity);
    return identities.map((item) =>
        getIdentityUiKey(item) === identityKey ? { ...item, role: newRole } : item
    );
};

export const withMultipleIdentityRoles = (identities, identityList, newRole) => {
    const identityKeys = new Set(identityList.map(getIdentityUiKey));
    return identities.map((item) => (
        identityKeys.has(getIdentityUiKey(item)) ? { ...item, role: newRole } : item
    ));
};

export const withoutSelectedIdentities = (identities, selectedIdentities) => (
    identities.filter((identity) => !selectedIdentities.has(getIdentityUiKey(identity)))
);

export const toggleSelectedIdentity = (selectedIdentities, identity, isChecked) => {
    const next = new Set(selectedIdentities);
    const identityKey = getIdentityUiKey(identity);
    if (isChecked) next.add(identityKey);
    else next.delete(identityKey);
    return next;
};

export const removeDroppedIdentitySelections = (selectedIdentities, droppedItems) => {
    const next = new Set(selectedIdentities);
    droppedItems.forEach((item) => next.delete(getIdentityUiKey(item)));
    return next;
};

export const clearBorrowerValidationState = (loanID) => {
    const validationKey = loanID ? `validationState:v1:${loanID}` : 'validationState:v1';
    localStorage.removeItem('validationState');
    localStorage.removeItem(validationKey);

    const borrowerLocksKey = `validationLocksByBorrower:v1:${loanID || 'unknown-loan'}`;
    localStorage.removeItem(borrowerLocksKey);

    Object.keys(localStorage).forEach((key) => {
        if (key.startsWith('validationLocksByBorrower:v1:')) {
            localStorage.removeItem(key);
        }
    });
};
