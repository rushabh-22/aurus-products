import { extractIdentityNamesFromPayload } from '@/utils/borrowerNameExtraction';
import { isBorrowerRole } from '@/utils/borrowerNames';
import {
    choosePreferredBorrowerName,
    namesHaveSameSpelling,
    normalizeNameSpelling,
} from '@/utils/borrowerNames';
import {
    collectIdentifyingDocumentNameData,
    getIdentitySourceFileIds,
    isIdentifyingDocumentFile,
    toUniqueStringList,
} from '@/utils/borrowerIdentitySelection';
import { buildBorrowerSelectionIdentities } from '@/utils/borrowerSelectionMerge';
import { ensureBorrowersInfo } from '@/utils/borrowerPages';
import { cloneFormValue, normalizeExtractedPayload } from '@/utils/formPayload';
import { FORM_PAGES_CONFIG, INITIAL_FORM_DATA } from '@/utils/lib';

const buildNormalizedExtractedData = (extractedData, files) => {
    const normalizedExtractedData = {};

    Object.entries(extractedData || {}).forEach(([fileId, data]) => {
        const normalized = normalizeExtractedPayload(data);
        if (normalized) {
            normalizedExtractedData[fileId] = normalized;
        }
    });

    files.forEach((file) => {
        const fromValidatedData = normalizeExtractedPayload(file?.extracted_data) || {};
        const fromLoanData = normalizeExtractedPayload(file?.loan_data) || {};
        const merged = {
            ...fromValidatedData,
            ...fromLoanData,
        };

        if (Object.keys(merged).length > 0) {
            normalizedExtractedData[String(file.id)] = {
                ...(normalizedExtractedData[String(file.id)] || {}),
                ...merged,
            };
        }
    });

    return normalizedExtractedData;
};

const collectExtractedIdentityCandidates = (files, identitiesFromApi, normalizedExtractedData, identifyingNameData) => {
    const extractedIdentitiesByName = new Map();
    const hasExistingSameSpellingForFile = (name, fileId) => (
        (identitiesFromApi || []).some((identity) => (
            getIdentitySourceFileIds(identity).includes(String(fileId)) &&
            namesHaveSameSpelling(identity?.name, name)
        ))
    );

    files.forEach((file) => {
        const fileId = String(file?.id ?? '');
        if (!fileId) return;

        const fromIdentifyingDocument = isIdentifyingDocumentFile(file);
        const candidateNames = [
            fromIdentifyingDocument ? identifyingNameData?.nameByFileId?.[fileId] : '',
            ...extractIdentityNamesFromPayload(normalizedExtractedData[fileId]),
            ...extractIdentityNamesFromPayload(file?.extracted_data),
            ...extractIdentityNamesFromPayload(file?.loan_data),
        ].filter(Boolean);

        candidateNames.forEach((candidateName) => {
            const trimmedName = String(candidateName || '').trim();
            const extractedKey = normalizeNameSpelling(trimmedName);

            if (!trimmedName || !extractedKey || hasExistingSameSpellingForFile(trimmedName, fileId)) {
                return;
            }

            mergeExtractedIdentityCandidate(
                extractedIdentitiesByName,
                extractedKey,
                trimmedName,
                file,
                fromIdentifyingDocument,
                fileId
            );
        });
    });

    return Array.from(extractedIdentitiesByName.values());
};

const mergeExtractedIdentityCandidate = (candidatesByName, key, name, file, fromIdentifyingDocument, fileId) => {
    const existingCandidate = candidatesByName.get(key);
    if (existingCandidate) {
        candidatesByName.set(key, {
            ...existingCandidate,
            name: choosePreferredBorrowerName(existingCandidate.name, name),
            file_id: existingCandidate.file_id ?? Number(file.id),
            sourceFileIds: toUniqueStringList(existingCandidate.sourceFileIds, fileId),
            identifyingSourceFileIds: fromIdentifyingDocument
                ? toUniqueStringList(existingCandidate.identifyingSourceFileIds, fileId)
                : existingCandidate.identifyingSourceFileIds,
            identifyingDocumentName: existingCandidate.identifyingDocumentName || (fromIdentifyingDocument ? name : ''),
            fromIdentifyingDocument: Boolean(existingCandidate.fromIdentifyingDocument || fromIdentifyingDocument),
        });
        return;
    }

    candidatesByName.set(key, {
        name,
        role: 'unknown',
        file_id: Number(file.id),
        sourceFileIds: [fileId],
        identifyingSourceFileIds: fromIdentifyingDocument ? [fileId] : [],
        identifyingDocumentName: fromIdentifyingDocument ? name : '',
        fromIdentifyingDocument,
        isExtractedCandidate: true,
        hiddenFromBorrowerSelection: false,
    });
};

const buildDefaultPageStatuses = () => FORM_PAGES_CONFIG.reduce((acc, page, index) => ({
    ...acc,
    [page.id]: index === 0 ? 'Completed' : index === 1 ? 'In Progress' : 'Pending',
}), {});

const mergeFormDataWithDefaults = (formData) => {
    const source = formData && typeof formData === 'object' && !Array.isArray(formData)
        ? formData
        : {};

    return Object.keys(INITIAL_FORM_DATA).reduce((acc, pageId) => {
        const defaultPage = cloneFormValue(INITIAL_FORM_DATA[pageId]) || {};
        const sourcePage = source[pageId];

        if (sourcePage && typeof sourcePage === 'object' && !Array.isArray(sourcePage)) {
            acc[pageId] = {
                ...defaultPage,
                ...cloneFormValue(sourcePage),
            };
        } else {
            acc[pageId] = sourcePage !== undefined ? cloneFormValue(sourcePage) : defaultPage;
        }
        return acc;
    }, {});
};

const mergePageStatusesWithDefaults = (pageStatuses) => ({
    ...buildDefaultPageStatuses(),
    ...(pageStatuses && typeof pageStatuses === 'object' && !Array.isArray(pageStatuses)
        ? pageStatuses
        : {}),
});

export const buildLoanDataHydration = (responseData, options = {}) => {
    const {
        loan_id,
        form_data,
        extracted_data,
        page_statuses,
        all_borrowers,
        document_candidates,
    } = responseData.loan;
    const files = responseData.uploaded_files || [];
    const normalizedFormData = mergeFormDataWithDefaults(form_data);
    const normalizedPageStatuses = mergePageStatusesWithDefaults(page_statuses);
    const identitiesFromApi = responseData.loan.identities || [];
    const preservedIdentities = Array.isArray(options.preservedIdentities)
        ? options.preservedIdentities
        : [];
    const normalizedExtractedData = buildNormalizedExtractedData(extracted_data, files);
    const identifyingNameData = collectIdentifyingDocumentNameData(files, identitiesFromApi);
    const explicitDocumentCandidates = Array.isArray(document_candidates)
        ? document_candidates
        : [];
    const extractedIdentities = explicitDocumentCandidates.length > 0
        ? explicitDocumentCandidates
        : collectExtractedIdentityCandidates(
            files,
            identitiesFromApi,
            normalizedExtractedData,
            identifyingNameData
        );
    const assignedIdentities = (identitiesFromApi || []).filter((identity) => (
        identity?.hiddenFromBorrowerSelection !== true &&
        (identity?.role === 'unknown' ? false : isBorrowerRole(identity?.role))
    ));
    const identities = buildBorrowerSelectionIdentities(
        [...assignedIdentities, ...preservedIdentities, ...extractedIdentities],
        identifyingNameData
    );

    return {
        loanID: responseData.loan.loan_id,
        loadedLoanID: loan_id,
        files,
        extractedData: normalizedExtractedData,
        formData: normalizedFormData,
        borrowersInfo: ensureBorrowersInfo(all_borrowers, identities, normalizedFormData),
        documentCandidates: explicitDocumentCandidates,
        pageStatuses: normalizedPageStatuses,
        identities,
        documentsRevision: files
            .map((file) => `${file.id}:${file.updated_at || file.created_at || ''}`)
            .join('|'),
    };
};
