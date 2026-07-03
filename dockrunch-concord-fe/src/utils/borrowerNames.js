export const normalizeBorrowerRole = (role) => {
    const normalized = (role || '').trim().toLowerCase().replace(/-/g, '_');
    if (normalized === 'borrower' || normalized === 'primary') {
        return 'primary_borrower';
    }
    return normalized;
};

export const normalizeBorrowerDisplayName = (value) => (
    String(value || '')
        .replace(/\s+/g, ' ')
        .trim()
        .replace(/^\s*(?:&|\band\b)\s*/i, '')
        .replace(/\s*(?:&|\band\b)\s*$/i, '')
        .trim()
);

export const isLikelyBorrowerName = (value) => {
    const name = normalizeBorrowerDisplayName(value);
    if (!name || name.length > 120) return false;
    if (/[0-9@$]/.test(name)) return false;
    if (name.includes('?')) return false;
    if (/^(?:&|and)\b/i.test(name) || /(?:\s|^)(?:&|and)\s*$/i.test(name)) return false;

    const alphaGroups = name.match(/[A-Za-z][A-Za-z'.-]*/g) || [];
    if (alphaGroups.length === 0) return false;

    return alphaGroups.join('').length >= 2;
};

export const tokenizeBorrowerName = (name) => (
    String(name || '')
        .replace(/[^a-zA-Z\s']/g, ' ')
        .replace(/\s*'\s*/g, "'")
        .split(/\s+/)
        .map((part) => part.trim().toLowerCase())
        .filter((part) => part && part.replace(/'/g, '').length > 1)
);

export const hasJointNameConnector = (name) => (
    /(?:&|\band\b)/i.test(String(name || ''))
);

export const borrowerNamesMatch = (leftName, rightName) => {
    if (!leftName || !rightName) return false;

    if (hasJointNameConnector(leftName) !== hasJointNameConnector(rightName)) {
        return false;
    }

    const leftTokens = tokenizeBorrowerName(leftName);
    const rightTokens = tokenizeBorrowerName(rightName);

    if (!leftTokens.length || !rightTokens.length) return false;
    if (leftTokens.length === 1 || rightTokens.length === 1) {
        return leftTokens.join(' ') === rightTokens.join(' ');
    }

    const [leftFirst] = leftTokens;
    const leftLast = leftTokens[leftTokens.length - 1];
    const [rightFirst] = rightTokens;
    const rightLast = rightTokens[rightTokens.length - 1];

    return (
        (leftFirst === rightFirst && leftLast === rightLast) ||
        (leftFirst === rightLast && leftLast === rightFirst)
    );
};

const borrowerNameQuality = (name) => {
    const trimmed = String(name || '').trim();
    return {
        hasPlaceholder: trimmed.includes('?'),
        hasDanglingJoiner: /^(?:&|and)\b/i.test(trimmed) || /(?:\s|^)(?:&|and)\s*$/i.test(trimmed),
        tokenCount: tokenizeBorrowerName(trimmed).length,
        alphaCount: trimmed.replace(/[^a-zA-Z]/g, '').length,
        rawLength: trimmed.length,
    };
};

export const choosePreferredBorrowerName = (currentName, incomingName) => {
    const current = String(currentName || '').trim();
    const incoming = String(incomingName || '').trim();

    if (!current) return incoming;
    if (!incoming) return current;

    const currentQuality = borrowerNameQuality(current);
    const incomingQuality = borrowerNameQuality(incoming);

    if (currentQuality.hasPlaceholder !== incomingQuality.hasPlaceholder) {
        return incomingQuality.hasPlaceholder ? current : incoming;
    }
    if (currentQuality.hasDanglingJoiner !== incomingQuality.hasDanglingJoiner) {
        return incomingQuality.hasDanglingJoiner ? current : incoming;
    }
    if (incomingQuality.tokenCount !== currentQuality.tokenCount) {
        return incomingQuality.tokenCount > currentQuality.tokenCount ? incoming : current;
    }
    if (incomingQuality.alphaCount !== currentQuality.alphaCount) {
        return incomingQuality.alphaCount > currentQuality.alphaCount ? incoming : current;
    }
    if (incomingQuality.rawLength !== currentQuality.rawLength) {
        return incomingQuality.rawLength > currentQuality.rawLength ? incoming : current;
    }

    return current;
};

export const isBorrowerRole = (role) => {
    const normalized = normalizeBorrowerRole(role);
    return normalized === 'primary_borrower' || normalized.startsWith('co_borrower');
};

export const compareBorrowerRoles = (left, right) => {
    const leftRole = normalizeBorrowerRole(left?.role);
    const rightRole = normalizeBorrowerRole(right?.role);

    if (leftRole === 'primary_borrower') return -1;
    if (rightRole === 'primary_borrower') return 1;

    const leftNumber = Number(leftRole.match(/\d+/)?.[0] || Number.MAX_SAFE_INTEGER);
    const rightNumber = Number(rightRole.match(/\d+/)?.[0] || Number.MAX_SAFE_INTEGER);
    return leftNumber - rightNumber;
};

export const namesAreEquivalent = (leftName, rightName) => {
    const left = String(leftName || '').trim();
    const right = String(rightName || '').trim();
    if (!left || !right) return false;

    return left.toLowerCase() === right.toLowerCase() || borrowerNamesMatch(left, right);
};

export const normalizeNameSpelling = (value) => (
    String(value || '').trim().replace(/\s+/g, ' ').toLowerCase()
);

export const namesHaveSameSpelling = (leftName, rightName) => {
    const left = normalizeNameSpelling(leftName);
    const right = normalizeNameSpelling(rightName);
    return Boolean(left && right && left === right);
};
