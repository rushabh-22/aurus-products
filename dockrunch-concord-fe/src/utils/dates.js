export const PACIFIC_TIME_ZONE = 'America/Los_Angeles';

const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;
const DATE_PREFIX_RE = /^(\d{4}-\d{2}-\d{2})(?:[T\s].*)?$/;
const DEFAULT_DATE_ONLY_OPTIONS = {
    month: '2-digit',
    day: '2-digit',
    year: 'numeric',
};
const DEFAULT_SHORT_DATE_OPTIONS = {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
};

const pad = (value) => String(value).padStart(2, '0');

const buildDateOnlyString = (year, month, day) => (
    `${year}-${pad(month)}-${pad(day)}`
);

const getPacificDateParts = (date) => {
    const formatter = new Intl.DateTimeFormat('en-US', {
        timeZone: PACIFIC_TIME_ZONE,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    });
    const parts = formatter.formatToParts(date);
    const lookup = Object.fromEntries(parts.map((part) => [part.type, part.value]));

    return {
        year: Number(lookup.year),
        month: Number(lookup.month),
        day: Number(lookup.day),
    };
};

export const isDateOnlyString = (value) => (
    typeof value === 'string' && DATE_ONLY_RE.test(value.trim())
);

const getDatePrefixString = (value) => {
    if (typeof value !== 'string') return '';

    const match = value.trim().match(DATE_PREFIX_RE);
    return match?.[1] || '';
};

export const toPacificDateOnlyString = (value) => {
    if (!value) return '';
    if (isDateOnlyString(value)) return value.trim();

    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return '';

    const { year, month, day } = getPacificDateParts(date);
    return buildDateOnlyString(year, month, day);
};

export const parseDateOnlyForPicker = (value) => {
    if (!value) return null;

    if (value instanceof Date) {
        return Number.isNaN(value.getTime())
            ? null
            : new Date(value.getFullYear(), value.getMonth(), value.getDate());
    }

    if (isDateOnlyString(value)) {
        const [year, month, day] = value.trim().split('-').map(Number);
        return new Date(year, month - 1, day);
    }

    if (typeof value === 'string') {
        const datePrefix = getDatePrefixString(value);
        if (datePrefix) {
            return parseDateOnlyForPicker(datePrefix);
        }

        const pacificDate = toPacificDateOnlyString(value);
        if (pacificDate) {
            return parseDateOnlyForPicker(pacificDate);
        }
    }

    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime())
        ? null
        : new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
};

export const formatDateOnlyForStorage = (value) => {
    const date = parseDateOnlyForPicker(value);
    if (!date) return '';

    return buildDateOnlyString(
        date.getFullYear(),
        date.getMonth() + 1,
        date.getDate()
    );
};

export const formatDateOnlyForDisplay = (
    value,
    options = DEFAULT_DATE_ONLY_OPTIONS,
) => {
    const date = parseDateOnlyForPicker(value);
    if (!date) return '';
    return new Intl.DateTimeFormat('en-US', options).format(date);
};

export const formatDateOnlyShortLabel = (value) => (
    formatDateOnlyForDisplay(value, DEFAULT_SHORT_DATE_OPTIONS)
);

export const parseTimestamp = (value) => {
    if (!value) return null;
    if (value instanceof Date) {
        return Number.isNaN(value.getTime()) ? null : value;
    }

    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
};

export const formatPacificTimestamp = (value, options = {}) => {
    const date = parseTimestamp(value);
    if (!date) return '';

    return new Intl.DateTimeFormat('en-US', {
        timeZone: PACIFIC_TIME_ZONE,
        ...options,
    }).format(date);
};

export const formatPacificShortDate = (value) => (
    formatPacificTimestamp(value, DEFAULT_SHORT_DATE_OPTIONS)
);

export const formatPacificDateTime = (value, options = {}) => (
    formatPacificTimestamp(value, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        ...options,
    })
);

export const formatPacificDateOrDateOnly = (value, options = DEFAULT_SHORT_DATE_OPTIONS) => {
    if (!value) return '';
    if (isDateOnlyString(value)) {
        return formatDateOnlyForDisplay(value, options);
    }
    return formatPacificTimestamp(value, options);
};

export const parseBusinessDate = (value) => {
    if (!value) return null;
    if (isDateOnlyString(value)) {
        return parseDateOnlyForPicker(value);
    }

    if (typeof value === 'string') {
        const datePrefix = getDatePrefixString(value);
        if (datePrefix) {
            return parseDateOnlyForPicker(datePrefix);
        }
    }

    const pacificDateOnly = toPacificDateOnlyString(value);
    return pacificDateOnly ? parseDateOnlyForPicker(pacificDateOnly) : null;
};

export const addDaysToBusinessDate = (value, days) => {
    const date = parseBusinessDate(value);
    if (!date) return null;

    const next = new Date(date);
    next.setDate(next.getDate() + days);
    return next;
};

export const formatBusinessDateInput = (value) => (
    formatDateOnlyForStorage(parseBusinessDate(value))
);
