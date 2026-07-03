import {
    compareBorrowerRoles,
    isBorrowerRole,
    normalizeBorrowerDisplayName,
    normalizeBorrowerRole,
} from '@/utils/borrowerNames';

export const formatIncomeRoleDisplay = (role = '') => (
    role
        .replace(/_/g, ' ')
        .replace(/(\d+)/g, ' $1')
        .replace(/\b\w/g, char => char.toUpperCase())
        .trim()
);

const getBorrowerInfoPage = (borrower) => {
    const info = borrower?.borrower_info || borrower?.borrowerInfo;
    if (!info || typeof info !== 'object' || Array.isArray(info)) return {};
    return Object.prototype.hasOwnProperty.call(info, 'borrower-info')
        ? (info['borrower-info'] || {})
        : info;
};

export const buildIncomeBorrowerTabs = (borrowersInfo, incomeRecords) => {
    const tabsByRole = new Map();

    (borrowersInfo || []).forEach((borrower) => {
        const role = normalizeBorrowerRole(borrower?.role);
        if (!isBorrowerRole(role)) return;
        const pageInfo = getBorrowerInfoPage(borrower);
        const name = normalizeBorrowerDisplayName(
            borrower?.name ||
            pageInfo?.fullName ||
            ''
        );
        if (!name) return;
        tabsByRole.set(role, {
            id: borrower?.id,
            role,
            role_display: formatIncomeRoleDisplay(role),
            name,
        });
    });

    (incomeRecords || []).forEach((income) => {
        const role = normalizeBorrowerRole(income?.identity_role);
        if (!isBorrowerRole(role)) return;
        const existing = tabsByRole.get(role) || {};
        tabsByRole.set(role, {
            id: existing.id ?? income?.identity,
            role,
            role_display: income?.identity_role_display || existing.role_display || formatIncomeRoleDisplay(role),
            name: existing.name || normalizeBorrowerDisplayName(income?.identity_name || ''),
        });
    });

    if (!tabsByRole.size) {
        tabsByRole.set('primary_borrower', {
            role: 'primary_borrower',
            role_display: 'Primary Borrower',
            name: '',
        });
    }

    return Array.from(tabsByRole.values()).sort(compareBorrowerRoles);
};
