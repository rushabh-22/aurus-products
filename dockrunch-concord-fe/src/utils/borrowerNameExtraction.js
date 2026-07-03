import { getPayloadSource, parseObjectPayload, pickFirstString } from '@/utils/formPayload';
import {
    isLikelyBorrowerName,
    normalizeBorrowerDisplayName,
} from '@/utils/borrowerNames';

const BORROWER_NAME_FIELD_KEYS = new Set([
    'fullname',
    'borrowername',
    'applicantname',
    'customername',
    'employeename',
    'accountholdername',
    'accountownername',
    'ownername',
    'payername',
    'payeename',
    'recipientname',
]);

const BORROWER_NAME_CONTAINER_KEYS = new Set([
    'borrower',
    'applicant',
    'customer',
    'employee',
    'accountholder',
    'accountowner',
    'owner',
    'payer',
    'payee',
    'recipient',
]);

const NON_BORROWER_NAME_FIELD_KEYS = new Set([
    'bankname',
    'businessname',
    'companyname',
    'employername',
    'institutionname',
    'lendername',
    'servicername',
    'vendorname',
]);

const normalizeNameFieldKey = (value) => (
    String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '')
);

const pathHasBorrowerNameContext = (path) => (
    (path || []).some((part) => BORROWER_NAME_CONTAINER_KEYS.has(normalizeNameFieldKey(part)))
);

const addSingleUniqueNameCandidate = (names, value) => {
    const name = normalizeBorrowerDisplayName(value);
    if (!isLikelyBorrowerName(name)) return;

    const normalized = name.toLowerCase().replace(/\s+/g, ' ');
    if (!names.some((existingName) => existingName.toLowerCase().replace(/\s+/g, ' ') === normalized)) {
        names.push(name);
    }
};

const addUniqueNameCandidate = (names, value) => {
    addSingleUniqueNameCandidate(names, value);
};

export const collectBorrowerNameCandidates = (value, names = [], path = []) => {
    const source = parseObjectPayload(value);
    if (!source) return names;

    if (Array.isArray(source)) {
        source.forEach((item, index) => collectBorrowerNameCandidates(item, names, [...path, String(index)]));
        return names;
    }

    const firstName = pickFirstString(source.FirstName, source.firstName, source.first_name);
    const middleName = pickFirstString(source.MiddleName, source.middleName, source.middle_name);
    const lastName = pickFirstString(source.LastName, source.lastName, source.last_name);
    addUniqueNameCandidate(names, [firstName, middleName, lastName].filter(Boolean).join(' '));

    Object.entries(source).forEach(([key, nestedValue]) => {
        const normalizedKey = normalizeNameFieldKey(key);

        if (typeof nestedValue === 'string') {
            const shouldInclude =
                BORROWER_NAME_FIELD_KEYS.has(normalizedKey) ||
                (normalizedKey === 'name' && (path.length === 0 || pathHasBorrowerNameContext(path)));

            if (shouldInclude && !NON_BORROWER_NAME_FIELD_KEYS.has(normalizedKey)) {
                addUniqueNameCandidate(names, nestedValue);
            }
            return;
        }

        if (nestedValue && typeof nestedValue === 'object') {
            collectBorrowerNameCandidates(nestedValue, names, [...path, key]);
        }
    });

    return names;
};

export const extractIdentityNamesFromPayload = (rawData) => {
    const source = getPayloadSource(rawData);
    if (!source) return [];
    return collectBorrowerNameCandidates(source);
};

export const extractIdentityNameFromPayload = (rawData) => (
    extractIdentityNamesFromPayload(rawData)[0] || ''
);
