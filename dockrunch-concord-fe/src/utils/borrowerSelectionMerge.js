import {
    choosePreferredBorrowerName,
    namesAreEquivalent,
    normalizeBorrowerDisplayName,
    normalizeBorrowerRole,
} from '@/utils/borrowerNames';
import {
    chooseBorrowerSelectionRole,
    getIdentityFileId,
    getIdentityRecordId,
    matchCanonicalIdentifyingName,
    shouldKeepIdentitySeparate,
    toUniqueStringList,
} from '@/utils/borrowerIdentitySelection';

export const buildBorrowerSelectionIdentities = (identities, identifyingNameData) => {
    const canonicalNames = identifyingNameData?.canonicalNames || [];
    const nameByFileId = identifyingNameData?.nameByFileId || {};

    const normalizedIdentities = (identities || []).map((identity) => {
        const fileId = getIdentityFileId(identity);
        const canonicalName = matchCanonicalIdentifyingName(
            identity?.name,
            canonicalNames,
            fileId,
            nameByFileId
        );
        const normalizedRole = normalizeBorrowerRole(identity?.role) || 'unknown';
        const displayName = normalizeBorrowerDisplayName(canonicalName || identity?.name);
        const sourceFileIds = toUniqueStringList(identity?.sourceFileIds || [], fileId);
        const identifyingSourceFileIds = toUniqueStringList(
            identity?.identifyingSourceFileIds || [],
            canonicalName ? fileId : null
        );

        return {
            ...identity,
            id: getIdentityRecordId(identity),
            name: displayName,
            role: normalizedRole,
            file_id: fileId,
            sourceFileIds,
            identifyingSourceFileIds,
            identifyingDocumentName: canonicalName || identity?.identifyingDocumentName || '',
            fromIdentifyingDocument: Boolean(
                identity?.fromIdentifyingDocument ||
                canonicalName ||
                identifyingSourceFileIds.length
            ),
            hiddenFromBorrowerSelection: !displayName,
        };
    });

    const mergedIdentities = [];

    normalizedIdentities.forEach((identity) => {
        const normalizedName = String(identity?.name || '').trim();
        const normalizedRole = normalizeBorrowerRole(identity?.role) || 'unknown';

        if (!normalizedName || identity?.hiddenFromBorrowerSelection) {
            mergedIdentities.push(identity);
            return;
        }

        const existingIndex = mergedIdentities.findIndex((existingIdentity) => (
            !existingIdentity?.hiddenFromBorrowerSelection &&
            namesAreEquivalent(existingIdentity?.name, normalizedName) &&
            !shouldKeepIdentitySeparate(existingIdentity, identity)
        ));

        if (existingIndex === -1) {
            mergedIdentities.push(identity);
            return;
        }

        mergedIdentities[existingIndex] = mergeBorrowerIdentity(
            mergedIdentities[existingIndex],
            identity,
            normalizedName,
            normalizedRole
        );
    });

    return mergedIdentities;
};

const mergeBorrowerIdentity = (existingIdentity, identity, normalizedName, normalizedRole) => {
    const fromIdentifyingDocument = Boolean(
        existingIdentity?.fromIdentifyingDocument ||
        identity?.fromIdentifyingDocument
    );
    const identifyingDocumentName = (
        existingIdentity?.identifyingDocumentName ||
        identity?.identifyingDocumentName ||
        ''
    );
    const preferredName = fromIdentifyingDocument && identifyingDocumentName
        ? choosePreferredBorrowerName(identifyingDocumentName, normalizedName)
        : choosePreferredBorrowerName(existingIdentity?.name, normalizedName);
    const sourceFileIds = toUniqueStringList(
        existingIdentity?.sourceFileIds || [],
        identity?.sourceFileIds || [],
        existingIdentity?.file_id,
        identity?.file_id
    );
    const identifyingSourceFileIds = toUniqueStringList(
        existingIdentity?.identifyingSourceFileIds || [],
        identity?.identifyingSourceFileIds || []
    );
    const preferredFileId = (
        existingIdentity?.fromIdentifyingDocument && existingIdentity?.file_id != null
            ? existingIdentity.file_id
            : identity?.fromIdentifyingDocument && identity?.file_id != null
                ? identity.file_id
                : existingIdentity?.file_id ?? identity?.file_id ?? null
    );

    return {
        ...existingIdentity,
        name: preferredName,
        role: chooseBorrowerSelectionRole(existingIdentity?.role, normalizedRole),
        id: getIdentityRecordId(existingIdentity) ?? getIdentityRecordId(identity),
        file_id: preferredFileId,
        sourceFileIds,
        identifyingSourceFileIds,
        identifyingDocumentName,
        fromIdentifyingDocument,
        isExtractedCandidate: Boolean(existingIdentity?.isExtractedCandidate && identity?.isExtractedCandidate),
        hiddenFromBorrowerSelection: false,
    };
};
