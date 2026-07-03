import {
    getReviewActionsForSelectionOrManual,
    getReviewConflictValueOptions,
    pushUniqueReviewAction,
} from '@/utils/reviewDataConflictOptions';
import { findBorrowerForExtractedData } from '@/utils/reviewBorrowerMatching';

export const getAddressReviewActionsForSelection = getReviewActionsForSelectionOrManual;

export const ADDRESS_KEYS = [
    'address',
    'Address',
    'borrower_address',
    'BorrowerAddress',
    'AccountHolderAddress',
    'account_holder_address',
    'EmployeeAddress',
    'employee_address',
    'EmployerAddress',
    'mailingAddress',
    'MailingAddress',
    'employer_address',
];

const ADDRESS_KEY_SET = new Set(ADDRESS_KEYS.map((key) => key.toLowerCase()));

const normalizeAddressOptionValue = (value) => (
    String(value || '')
        .toLowerCase()
        .replace(/[.,]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
);

export const isAddressField = (fieldName) => ADDRESS_KEY_SET.has(String(fieldName || '').toLowerCase());

export const addAddressOption = (dedupeMap, option) => {
    const value = String(option.value || '').trim();
    if (!value) return;

    const dedupeKey = `${option.identity}:${normalizeAddressOptionValue(value)}`;
    if (!dedupeMap[dedupeKey]) {
        dedupeMap[dedupeKey] = {
            identity: option.identity,
            fieldName: option.fieldName,
            value,
            sources: [],
            reviewActions: [],
        };
    }

    dedupeMap[dedupeKey].sources.push({
        sourceID: option.sourceID,
        source: option.source,
    });

    pushUniqueReviewAction(dedupeMap[dedupeKey].reviewActions, option.reviewAction);
};

const addExtractedAddressOptions = ({ dedupeMap, extractedData, files, borrowersInfo }) => {
    Object.entries(extractedData || {}).forEach(([fileId, data]) => {
        const borrower = findBorrowerForExtractedData(borrowersInfo, fileId, data);

        if (!borrower) return;

        ADDRESS_KEYS.forEach((key) => {
            const rawValue = data[key];
            if (typeof rawValue !== 'string' || !rawValue.trim()) return;

            addAddressOption(dedupeMap, {
                identity: borrower.name,
                fieldName: key,
                value: rawValue,
                sourceID: Number(fileId),
                source: files.find((file) => file.id === Number(fileId))?.name || '',
            });
        });
    });
};

const addEmploymentAddressOptions = ({ dedupeMap, borrowersInfo }) => {
    borrowersInfo.forEach((borrower) => {
        const borrowerName = borrower?.name;
        if (!borrowerName) return;

        const incomes =
            borrower?.borrower_info?.income?.incomes ||
            borrower?.borrower_info?.incomes ||
            [];

        incomes.forEach((income, incomeIdx) => {
            const employments = income?.employment_details || [];

            employments.forEach((employment, empIdx) => {
                const employerAddress = employment?.employer_address;
                if (!employerAddress || typeof employerAddress !== 'string') return;

                addAddressOption(dedupeMap, {
                    identity: borrowerName,
                    fieldName: 'employer_address',
                    value: employerAddress,
                    sourceID: `income-${incomeIdx}-${empIdx}`,
                    source: 'Income / Employment',
                });
            });
        });
    });
};

const addConflictAddressOptions = ({ dedupeMap, reviewSubmitData, borrowersInfo }) => {
    getReviewConflictValueOptions({
        reviewSubmitData,
        borrowersInfo,
        fieldNames: ADDRESS_KEYS,
    }).forEach((option) => addAddressOption(dedupeMap, option));
};

export const groupAddressesByIdentity = (extractedData, files, borrowersInfo, reviewSubmitData) => {
    const grouped = {};
    if (!Array.isArray(borrowersInfo)) return grouped;

    borrowersInfo.forEach((borrower) => {
        if (borrower?.name) grouped[borrower.name] = [];
    });

    const dedupeMap = {};
    addExtractedAddressOptions({ dedupeMap, extractedData, files, borrowersInfo });
    addEmploymentAddressOptions({ dedupeMap, borrowersInfo });
    addConflictAddressOptions({ dedupeMap, reviewSubmitData, borrowersInfo });

    Object.values(dedupeMap).forEach((item) => {
        const primarySource = item.sources[0];
        grouped[item.identity].push({
            key: `${item.identity}:${item.fieldName}:${item.value}`,
            identity: item.identity,
            fieldName: item.fieldName,
            value: item.value,
            sourceID: primarySource.sourceID,
            source: primarySource.source,
            allSources: item.sources,
            sourceCount: item.sources.length,
            reviewActions: item.reviewActions,
        });
    });

    return grouped;
};
