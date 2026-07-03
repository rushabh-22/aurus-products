import { INITIAL_FORM_DATA } from '@/utils/lib';
import { cloneFormValue } from '@/utils/formPayload';
import {
    compareBorrowerRoles,
    isBorrowerRole,
    normalizeBorrowerDisplayName,
    normalizeBorrowerRole,
} from '@/utils/borrowerNames';

const coercePages = (borrower) => {
    const info = cloneFormValue(borrower?.borrower_info || borrower?.borrowerInfo);
    return info && typeof info === 'object' && !Array.isArray(info) ? info : {};
};

const toUniqueStringList = (...values) => {
    const results = [];
    values.flat().forEach((value) => {
        if (value == null || value === '') return;
        const normalized = String(value);
        if (!results.includes(normalized)) {
            results.push(normalized);
        }
    });
    return results;
};

const incomeRecordKey = (record = {}) => {
    const fileId = record?.file ?? record?.file_id ?? record?.fileId ?? '';
    if (fileId !== '') return `file:${fileId}`;
    const recordId = record?.id ?? '';
    if (recordId !== '') return `id:${recordId}`;
    const employerName = Array.isArray(record?.employment_details) && record.employment_details[0]?.employer_name
        ? String(record.employment_details[0].employer_name).trim().toLowerCase()
        : '';
    return [
        'borrower',
        record?.identity ?? '',
        normalizeBorrowerRole(record?.identity_role),
        record?.income_type ?? '',
        employerName,
    ].join(':');
};

const mergeIncomeRecords = (existingRecords = [], incomingRecords = []) => {
    const recordsByKey = new Map();
    const order = [];

    [...existingRecords, ...incomingRecords].forEach((record) => {
        if (!record || typeof record !== 'object') return;
        const key = incomeRecordKey(record);
        if (!recordsByKey.has(key)) {
            order.push(key);
            recordsByKey.set(key, cloneFormValue(record));
            return;
        }
        recordsByKey.set(key, {
            ...recordsByKey.get(key),
            ...cloneFormValue(record),
        });
    });

    return order.map((key) => recordsByKey.get(key));
};

const borrowerMatchesIncomeRecord = (borrower, record) => {
    const borrowerIds = new Set(
        [
            borrower?.id,
            ...(Array.isArray(borrower?.identityIds) ? borrower.identityIds : []),
        ]
            .filter((value) => value != null && value !== '')
            .map((value) => String(value))
    );
    const recordIdentity = record?.identity;
    if (recordIdentity != null && recordIdentity !== '' && borrowerIds.has(String(recordIdentity))) {
        return true;
    }

    const borrowerRole = normalizeBorrowerRole(borrower?.role);
    const recordRole = normalizeBorrowerRole(record?.identity_role);
    return Boolean(borrowerRole && borrowerRole === recordRole);
};

const buildBorrowerPages = (borrower, formData) => {
    const pages = coercePages(borrower);
    const role = normalizeBorrowerRole(borrower?.role);

    return Object.keys(INITIAL_FORM_DATA).reduce((acc, pageId) => {
        const template = cloneFormValue(INITIAL_FORM_DATA[pageId]) || {};
        const existingPage = cloneFormValue(pages?.[pageId]) || {};
        const primaryFallback = role === 'primary_borrower'
            ? (cloneFormValue(formData?.[pageId]) || {})
            : {};

        acc[pageId] = {
            ...template,
            ...primaryFallback,
            ...existingPage,
        };
        return acc;
    }, {});
};

export const getBorrowerPages = (borrower) => coercePages(borrower);

export const getBorrowerPage = (borrower, pageId) => {
    const pages = buildBorrowerPages(borrower, {});
    return cloneFormValue(pages?.[pageId]) || {};
};

export const setBorrowerPage = (borrower, pageId, pageData) => {
    const pages = coercePages(borrower);
    const nextPages = {
        ...pages,
        [pageId]: cloneFormValue(pageData) || {},
    };
    const nextBorrower = {
        ...borrower,
        borrower_info: nextPages,
    };
    if (pageId === 'borrower-info') {
        nextBorrower.borrowerInfo = nextPages['borrower-info'] || {};
    }
    return nextBorrower;
};

export const normalizeBorrowerProfiles = (borrowersInfo, formData = {}) => {
    if (!Array.isArray(borrowersInfo)) return [];
    const topLevelIncomeRecords = Array.isArray(formData?.income?.incomes)
        ? formData.income.incomes
        : [];

    return borrowersInfo
        .map((borrower, index) => {
            const role = normalizeBorrowerRole(borrower?.role);
            const pages = buildBorrowerPages(borrower, formData);
            const profileName = normalizeBorrowerDisplayName(
                borrower?.name ||
                pages?.['borrower-info']?.fullName ||
                ''
            );
            const profileIncomeRecords = topLevelIncomeRecords.filter((record) =>
                borrowerMatchesIncomeRecord(borrower, record)
            );
            if (profileIncomeRecords.length > 0) {
                pages.income = {
                    ...(pages.income || {}),
                    incomes: mergeIncomeRecords(
                        Array.isArray(pages?.income?.incomes) ? pages.income.incomes : [],
                        profileIncomeRecords
                    ),
                };
            }
            if (profileName && !pages['borrower-info']?.fullName) {
                pages['borrower-info'] = {
                    ...(pages['borrower-info'] || {}),
                    fullName: profileName,
                };
            }

            return {
                ...borrower,
                id: borrower?.id ?? `${role || 'borrower'}-${index}`,
                name: profileName,
                role,
                borrower_info: pages,
                borrowerInfo: pages['borrower-info'] || {},
                sourceFileIds: toUniqueStringList(
                    borrower?.sourceFileIds || [],
                    borrower?.source_file_ids || [],
                    borrower?.file_id,
                    borrower?.fileId
                ),
                identityIds: toUniqueStringList(
                    borrower?.identityIds || [],
                    borrower?.identity_ids || [],
                    borrower?.id
                ),
            };
        })
        .filter((borrower) => borrower.name || isBorrowerRole(borrower.role))
        .sort(compareBorrowerRoles);
};

export const buildFormIncomeFromBorrowers = (borrowersInfo = []) => ({
    incomes: borrowersInfo.flatMap((borrower) => {
        const role = normalizeBorrowerRole(borrower?.role);
        const records = getBorrowerPage(borrower, 'income')?.incomes;
        if (!Array.isArray(records)) return [];
        return records
            .filter((record) => record && typeof record === 'object')
            .map((record) => ({
                ...cloneFormValue(record),
                identity: record?.identity ?? borrower?.id,
                identity_role: record?.identity_role || role,
                identity_name: record?.identity_name || borrower?.name || '',
                file_id: record?.file_id ?? record?.fileId ?? record?.file ?? null,
            }));
    }),
});

export const getPrimaryBorrowerInfoFromBorrowers = (borrowersInfo = []) => {
    const primaryBorrower = (borrowersInfo || []).find(
        (borrower) => normalizeBorrowerRole(borrower?.role) === 'primary_borrower'
    );
    if (!primaryBorrower) return {};
    const borrowerInfo = getBorrowerPage(primaryBorrower, 'borrower-info');
    if (!borrowerInfo.fullName && primaryBorrower?.name) {
        borrowerInfo.fullName = primaryBorrower.name;
    }
    return borrowerInfo;
};
