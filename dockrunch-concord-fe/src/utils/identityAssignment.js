import { borrowerNamesMatch } from '@/utils/borrowerNames';
import { extractIdentityNameFromPayload } from '@/utils/borrowerNameExtraction';

export const IDENTIFYING_DOCUMENT_EXTRACTION_MESSAGE =
    "We could not extract any borrower identity from the uploaded ID documents. Upload a clearer Driver's License, Passport, Social Security Card, or similar ID, then process the documents again.";

export const PRIMARY_BORROWER_IDENTIFYING_NAME_MESSAGE =
    "Upload a supported ID for the primary borrower, then drag that extracted ID name here.";

const PRIMARY_BORROWER_REQUIRED_DOCUMENT_NAMES = new Set([
    "driver's license",
    'passport',
    'social security card',
    'military id',
]);

export const normalizeIdentityKeyName = (name) => (
    String(name || '').trim().replace(/\s+/g, ' ').toLowerCase()
);

export const getIdentityUiKey = (identity) => {
    const recordId = identity?.id ?? identity?.identity_id ?? identity?.identityId;
    if (recordId !== undefined && recordId !== null && recordId !== '') {
        return `id:${recordId}`;
    }

    const fileIds = [
        identity?.file_id,
        identity?.fileId,
        identity?.fileID,
        ...(Array.isArray(identity?.sourceFileIds) ? identity.sourceFileIds : []),
    ]
        .filter((value) => value !== undefined && value !== null && value !== '')
        .map((value) => String(value));

    const uniqueFileIds = [...new Set(fileIds)].sort();
    const normalizedName = normalizeIdentityKeyName(identity?.name);

    if (uniqueFileIds.length > 0) {
        return `files:${uniqueFileIds.join(',')}:name:${normalizedName}`;
    }

    return `name:${normalizedName}`;
};

export const getExistingCoBorrowerNumbers = (identitiesList = []) => {
    const coBorrowerNumbers = identitiesList
        .filter((identity) => identity.role && identity.role.startsWith('co_borrower'))
        .map((identity) => {
            const match = identity.role.match(/co_borrower(\d+)/);
            return match ? parseInt(match[1], 10) : null;
        })
        .filter((num) => num !== null);

    const uniqueNumbers = [...new Set(coBorrowerNumbers)].sort((a, b) => a - b);
    return uniqueNumbers.length > 0 ? uniqueNumbers : [1];
};

export const getIdentitiesByRole = (identities = [], role) => {
    if (role === 'primary_borrower') {
        return identities.filter((item) => item.role === 'primary_borrower');
    }
    if (role?.startsWith('co_borrower')) {
        return identities.filter((item) => item.role === role);
    }
    return identities.filter((item) => item.role === 'unknown');
};

export const getNormalizedDocumentTypeName = (file) => (
    file?.document_type_name?.trim().toLowerCase() || ''
);

export const isPrimaryBorrowerRequiredDocument = (file) => (
    PRIMARY_BORROWER_REQUIRED_DOCUMENT_NAMES.has(getNormalizedDocumentTypeName(file))
);

export const extractBorrowerNameFromFile = (file) => (
    extractIdentityNameFromPayload(file?.extracted_data) ||
    extractIdentityNameFromPayload(file?.loan_data) ||
    ''
);

export const buildCoBorrowerIdentityGaps = (identities, completedIdentifyingFiles) => {
    const roleDetails = [...new Map(
        identities
            .filter((identity) => identity?.role?.startsWith('co_borrower'))
            .map((identity) => [
                identity.role,
                {
                    role: identity.role,
                    label: `Co-borrower ${identity.role.replace('co_borrower', '')}`,
                    names: identities
                        .filter((item) => item.role === identity.role)
                        .map((item) => String(item?.name || '').trim())
                        .filter(Boolean),
                },
            ])
    ).values()];

    const matchedRequiredIdentityDocs = completedIdentifyingFiles
        .filter(isPrimaryBorrowerRequiredDocument)
        .map((file) => ({
            file,
            extractedName: extractBorrowerNameFromFile(file),
        }));

    return roleDetails
        .filter(({ names }) => names.length > 0)
        .filter(({ names }) => !matchedRequiredIdentityDocs.some(({ extractedName }) =>
            names.some((borrowerName) => borrowerNamesMatch(borrowerName, extractedName))
        ))
        .map(({ label }) => label);
};
