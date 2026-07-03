import { INITIAL_FORM_DATA } from '@/utils/lib';
import { cloneFormValue } from '@/utils/formPayload';
import {
    borrowerNamesMatch,
    compareBorrowerRoles,
    isBorrowerRole,
    normalizeBorrowerDisplayName,
    normalizeBorrowerRole,
} from '@/utils/borrowerNames';
import {
    compareBorrowerIdentityPreference,
    getBorrowerIdentityDisplayName,
    toUniqueStringList,
} from '@/utils/borrowerIdentitySelection';
import { normalizeBorrowerProfiles } from '@/utils/borrowerProfiles';

const coerceBorrowerPages = (borrower) => {
    const pages = cloneFormValue(borrower?.borrower_info || borrower?.borrowerInfo);
    return pages && typeof pages === 'object' && !Array.isArray(pages) ? pages : {};
};

const buildBorrowerPages = (formData, role, name, coBorrowerNames, existingBorrowerPages = {}) => {
    const pages = Object.keys(INITIAL_FORM_DATA).reduce((acc, pageId) => {
        const template = cloneFormValue(INITIAL_FORM_DATA[pageId]) || {};
        const formPage = role === 'primary_borrower'
            ? (cloneFormValue(formData?.[pageId]) || {})
            : {};
        const existingPage = cloneFormValue(existingBorrowerPages?.[pageId]) || {};

        acc[pageId] = {
            ...template,
            ...formPage,
            ...existingPage,
        };
        return acc;
    }, {});

    if (!pages['borrower-info'].fullName) {
        pages['borrower-info'].fullName = name;
    }

    if (role === 'primary_borrower' && coBorrowerNames.length > 0) {
        if (!pages['borrower-info'].typeOfCredit) {
            pages['borrower-info'].typeOfCredit = 'Joint';
        }
        if (!Array.isArray(pages['borrower-info'].coBorrowerNames) || !pages['borrower-info'].coBorrowerNames.length) {
            pages['borrower-info'].coBorrowerNames = coBorrowerNames;
        }
        const currentCount = Number(pages['borrower-info'].numberOfBorrowers) || 0;
        const totalBorrowers = coBorrowerNames.length + 1;
        if (currentCount < totalBorrowers) {
            pages['borrower-info'].numberOfBorrowers = totalBorrowers;
        }
    }

    return pages;
};

const mergeBorrowersByRole = (validIdentities) => {
    const borrowerGroupsByRole = new Map();
    validIdentities.forEach((identity) => {
        if (!borrowerGroupsByRole.has(identity.role)) {
            borrowerGroupsByRole.set(identity.role, []);
        }
        borrowerGroupsByRole.get(identity.role).push(identity);
    });

    return Array.from(borrowerGroupsByRole.values())
        .map((group) => {
            const sortedGroup = [...group].sort(compareBorrowerIdentityPreference);
            const chosen = sortedGroup[0];
            const sourceFileIds = toUniqueStringList(
                ...sortedGroup.map((identity) => identity.sourceFileIds || []),
                ...sortedGroup.map((identity) => identity.file_id)
            );
            const identifyingSourceFileIds = toUniqueStringList(
                ...sortedGroup.map((identity) => identity.identifyingSourceFileIds || [])
            );
            const identityIds = toUniqueStringList(
                ...sortedGroup.map((identity) => [
                    identity.id,
                    identity.identity_id,
                    identity.identityId,
                    identity.identityID,
                ])
            );

            return {
                ...chosen,
                id: chosen.id ?? chosen.identity_id ?? chosen.identityId ?? chosen.file_id,
                name: getBorrowerIdentityDisplayName(chosen),
                sourceFileIds,
                identifyingSourceFileIds,
                identityIds,
            };
        })
        .sort(compareBorrowerRoles);
};

const findExistingBorrower = (existingBorrowers, identity) => {
    const existingBorrowerById = existingBorrowers.find((borrower) => {
        const borrowerId = borrower?.id ?? borrower?.identity_id ?? borrower?.identityId;
        return borrowerId != null && identity.id != null && String(borrowerId) === String(identity.id);
    });

    const existingBorrowerByName = existingBorrowers.find((borrower) => {
        const borrowerRole = normalizeBorrowerRole(borrower?.role);
        const borrowerName = normalizeBorrowerDisplayName(borrower?.name);
        return (
            borrowerRole === identity.role &&
            borrowerName &&
            borrowerNamesMatch(borrowerName, identity.name)
        );
    });

    const existingBorrowerByRole = existingBorrowers.find((borrower) => (
        normalizeBorrowerRole(borrower?.role) === identity.role
    ));

    return existingBorrowerById || existingBorrowerByName || existingBorrowerByRole;
};

export const ensureBorrowersInfo = (borrowersInfo, identities, formData) => {
    const normalizedProfiles = normalizeBorrowerProfiles(borrowersInfo, formData);
    if (normalizedProfiles.length > 0) {
        return normalizedProfiles;
    }

    if (!Array.isArray(identities) || identities.length === 0) {
        return [];
    }

    const validIdentities = identities
        .map((identity) => {
            const name = normalizeBorrowerDisplayName(identity?.name);
            const role = normalizeBorrowerRole(identity?.role);
            return { ...identity, name, role };
        })
        .filter((identity) => (
            !identity.hiddenFromBorrowerSelection &&
            identity.name &&
            isBorrowerRole(identity.role)
        ))
        .sort(compareBorrowerRoles);

    if (!validIdentities.length) {
        return [];
    }

    const mergedBorrowers = mergeBorrowersByRole(validIdentities);
    const coBorrowerNames = mergedBorrowers
        .filter((identity) => identity.role.startsWith('co_borrower'))
        .map((identity) => identity.name);
    const existingBorrowers = Array.isArray(borrowersInfo) ? borrowersInfo : [];

    return mergedBorrowers.map((identity, index) => {
        const existingBorrower = findExistingBorrower(existingBorrowers, identity);
        const borrowerPages = buildBorrowerPages(
            formData,
            identity.role,
            identity.name,
            coBorrowerNames,
            coerceBorrowerPages(existingBorrower)
        );
        borrowerPages['borrower-info'] = {
            ...(borrowerPages['borrower-info'] || {}),
            fullName: identity.name,
        };

        return {
            id: existingBorrower?.id ?? identity.id ?? identity.identity_id ?? identity.identityId ?? identity.file_id ?? `${identity.role}-${index}`,
            name: identity.name,
            role: identity.role,
            borrower_info: borrowerPages,
            borrowerInfo: borrowerPages['borrower-info'],
            identityIds: toUniqueStringList(
                identity.identityIds || [],
                existingBorrower?.identityIds || [],
                existingBorrower?.id,
                identity.id,
                identity.identity_id,
                identity.identityId
            ),
            sourceFileIds: toUniqueStringList(
                identity.sourceFileIds || [],
                existingBorrower?.sourceFileIds || [],
                existingBorrower?.file_id,
                identity.file_id,
                identity.fileId
            ),
            identifyingSourceFileIds: toUniqueStringList(
                identity.identifyingSourceFileIds || [],
                existingBorrower?.identifyingSourceFileIds || []
            ),
        };
    });
};
