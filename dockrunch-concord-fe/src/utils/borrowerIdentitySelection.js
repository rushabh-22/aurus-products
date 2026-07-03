import {
    borrowerNamesMatch,
    choosePreferredBorrowerName,
    namesAreEquivalent,
    namesHaveSameSpelling,
    normalizeBorrowerDisplayName,
    normalizeBorrowerRole,
} from '@/utils/borrowerNames';
import { extractIdentityNameFromPayload } from '@/utils/borrowerNameExtraction';

const IDENTIFYING_DOCUMENT_NAMES = new Set([
    "driver's license",
    'passport',
    'social security card',
    'identification card',
    'residency permit',
    'military id',
    'marriage certificate',
]);

export const isIdentifyingDocumentFile = (file) => {
    const categoryMatch = (file?.document_category || []).some(
        (category) => category?.name?.trim().toLowerCase() === 'id'
    );
    if (categoryMatch) return true;

    const documentTypeName = file?.document_type_name?.trim().toLowerCase();
    return Boolean(documentTypeName && IDENTIFYING_DOCUMENT_NAMES.has(documentTypeName));
};

export const toUniqueStringList = (...values) => {
    const list = [];

    values.flat().forEach((value) => {
        if (value == null || value === '') return;
        const normalized = String(value);
        if (!list.includes(normalized)) {
            list.push(normalized);
        }
    });

    return list;
};

export const getIdentityFileId = (identity) => (
    identity?.file_id ?? identity?.fileId ?? identity?.fileID ?? null
);

export const getIdentityRecordId = (identity) => (
    identity?.id ?? identity?.identity_id ?? identity?.identityId ?? null
);

export const getIdentitySourceFileIds = (identity) => (
    toUniqueStringList(
        identity?.sourceFileIds || [],
        identity?.file_id,
        identity?.fileId,
        identity?.fileID
    )
);

const identityHasIdentifyingSource = (identity) => (
    Boolean(
        identity?.fromIdentifyingDocument ||
        identity?.identifyingDocumentName ||
        (Array.isArray(identity?.identifyingSourceFileIds) && identity.identifyingSourceFileIds.length > 0)
    )
);

const isAssignedBorrowerRole = (role) => (
    role === 'primary_borrower' || String(role || '').startsWith('co_borrower')
);

export const getBorrowerIdentityDisplayName = (identity) => (
    normalizeBorrowerDisplayName(identity?.identifyingDocumentName || identity?.name)
);

export const compareBorrowerIdentityPreference = (left, right) => {
    const leftHasIdSource = identityHasIdentifyingSource(left);
    const rightHasIdSource = identityHasIdentifyingSource(right);

    if (leftHasIdSource !== rightHasIdSource) {
        return leftHasIdSource ? -1 : 1;
    }

    return getBorrowerIdentityDisplayName(left).localeCompare(
        getBorrowerIdentityDisplayName(right),
        undefined,
        { sensitivity: 'base' }
    );
};

export const matchCanonicalIdentifyingName = (name, canonicalNames, fileId = null, nameByFileId = {}) => {
    const trimmedName = String(name || '').trim();
    if (!trimmedName) return '';

    if (fileId != null) {
        const fileMatch = nameByFileId[String(fileId)];
        if (fileMatch) return fileMatch;
    }

    return canonicalNames.find((candidateName) => (
        candidateName.trim().toLowerCase() === trimmedName.toLowerCase() ||
        borrowerNamesMatch(candidateName, trimmedName)
    )) || '';
};

export const shouldKeepIdentitySeparate = (existingIdentity, incomingIdentity) => {
    const existingIsCandidate = Boolean(existingIdentity?.isExtractedCandidate);
    const incomingIsCandidate = Boolean(incomingIdentity?.isExtractedCandidate);
    const sameSpelling = namesHaveSameSpelling(existingIdentity?.name, incomingIdentity?.name);
    const existingRole = normalizeBorrowerRole(existingIdentity?.role) || 'unknown';
    const incomingRole = normalizeBorrowerRole(incomingIdentity?.role) || 'unknown';
    const existingSourceFileIds = getIdentitySourceFileIds(existingIdentity);
    const incomingSourceFileIds = getIdentitySourceFileIds(incomingIdentity);
    const sourceOverlaps = (
        existingSourceFileIds.length > 0 &&
        incomingSourceFileIds.length > 0 &&
        existingSourceFileIds.some((fileId) => incomingSourceFileIds.includes(fileId))
    );

    if (sourceOverlaps) return false;
    if (sameSpelling && existingRole === 'unknown' && incomingRole === 'unknown') return false;
    if (
        sameSpelling &&
        isAssignedBorrowerRole(existingRole) !== isAssignedBorrowerRole(incomingRole) &&
        (existingSourceFileIds.length > 0 || incomingSourceFileIds.length > 0)
    ) {
        return true;
    }
    if (!existingIsCandidate && !incomingIsCandidate) return false;
    if (
        (identityHasIdentifyingSource(existingIdentity) || identityHasIdentifyingSource(incomingIdentity)) &&
        borrowerNamesMatch(existingIdentity?.name, incomingIdentity?.name)
    ) {
        return false;
    }
    if (existingIsCandidate && incomingIsCandidate) return !sameSpelling;
    return true;
};

export const chooseBorrowerSelectionRole = (existingRole, incomingRole) => {
    const existing = normalizeBorrowerRole(existingRole) || 'unknown';
    const incoming = normalizeBorrowerRole(incomingRole) || 'unknown';

    if (existing === incoming) return existing;
    if (existing === 'unknown') return incoming;
    if (incoming === 'unknown') return existing;
    return existing;
};

const mergeCanonicalIdentityName = (names, incomingName) => {
    const trimmedName = String(incomingName || '').trim();
    if (!trimmedName) return '';

    const existingIndex = names.findIndex((existingName) => (
        existingName.trim().toLowerCase() === trimmedName.toLowerCase() ||
        borrowerNamesMatch(existingName, trimmedName)
    ));

    if (existingIndex === -1) {
        names.push(trimmedName);
        return trimmedName;
    }

    const mergedName = choosePreferredBorrowerName(names[existingIndex], trimmedName);
    names[existingIndex] = mergedName;
    return mergedName;
};

export const collectIdentifyingDocumentNameData = (files, identities = []) => {
    const canonicalNames = [];
    const nameByFileId = {};

    (files || []).filter(isIdentifyingDocumentFile).forEach((file) => {
        const fileId = String(file?.id ?? '');
        const fileCandidates = [
            extractIdentityNameFromPayload(file?.extracted_data),
            extractIdentityNameFromPayload(file?.loan_data),
            ...(identities || [])
                .filter((identity) => String(getIdentityFileId(identity) ?? '') === fileId)
                .map((identity) => identity?.name),
        ].filter(Boolean);

        let chosenFileName = '';
        fileCandidates.forEach((candidateName) => {
            const mergedName = mergeCanonicalIdentityName(canonicalNames, candidateName);
            chosenFileName = choosePreferredBorrowerName(chosenFileName, mergedName);
        });

        if (chosenFileName) {
            nameByFileId[fileId] = chosenFileName;
        }
    });

    Object.keys(nameByFileId).forEach((fileId) => {
        nameByFileId[fileId] = matchCanonicalIdentifyingName(
            nameByFileId[fileId],
            canonicalNames
        ) || nameByFileId[fileId];
    });

    return { canonicalNames, nameByFileId };
};
