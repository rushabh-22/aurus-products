import {
    borrowerNamesMatch,
    normalizeBorrowerDisplayName,
    normalizeBorrowerRole,
} from '@/utils/borrowerNames';

const toStringIdList = (...values) => {
    const ids = [];

    values.flat().forEach((value) => {
        if (value == null || value === '') return;
        const id = String(value);
        if (!ids.includes(id)) ids.push(id);
    });

    return ids;
};

export const getBorrowerIdentityIds = (borrower = {}) => (
    toStringIdList(
        borrower.id,
        borrower.identity_id,
        borrower.identityId,
        borrower.identityID,
        borrower.identityIds,
        borrower.sourceIdentityIds
    )
);

export const getBorrowerSourceFileIds = (borrower = {}) => (
    toStringIdList(
        borrower.file_id,
        borrower.fileId,
        borrower.fileID,
        borrower.sourceFileIds,
        borrower.identifyingSourceFileIds
    )
);

export const findBorrowerForExtractedData = (borrowersInfo = [], fileId, data = {}) => {
    if (!Array.isArray(borrowersInfo)) return null;

    const dataIdentityId = data.identity_id || data.identityId || data.identityID;
    const dataRole = normalizeBorrowerRole(data.identity || data.role || '');
    const dataName = normalizeBorrowerDisplayName(
        data.fullName ||
        data.EmployeeName ||
        data.AccountHolderName ||
        data.CustomerName ||
        data.name ||
        ''
    );
    const fileIdText = fileId == null ? '' : String(fileId);

    return borrowersInfo.find((borrower) => {
        if (dataIdentityId && getBorrowerIdentityIds(borrower).includes(String(dataIdentityId))) {
            return true;
        }

        if (fileIdText && getBorrowerSourceFileIds(borrower).includes(fileIdText)) {
            return true;
        }

        const borrowerRole = normalizeBorrowerRole(borrower?.role);
        if (dataRole && dataRole !== 'unknown' && borrowerRole === dataRole) {
            return true;
        }

        const borrowerName = normalizeBorrowerDisplayName(borrower?.name);
        return Boolean(
            dataName &&
            borrowerName &&
            borrowerNamesMatch(borrowerName, dataName)
        );
    }) || null;
};
