export const cloneFormValue = (value) => {
    if (value === undefined) return undefined;
    return JSON.parse(JSON.stringify(value));
};

const PAYLOAD_VALUE_KEYS = [
    'valueDate',
    'valueString',
    'valueNumber',
    'valuePhoneNumber',
    'value',
    'content',
    'text',
];

export const unwrapPayloadValue = (value) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        return value;
    }

    for (const key of PAYLOAD_VALUE_KEYS) {
        const nestedValue = value[key];
        if (nestedValue !== undefined && nestedValue !== null && nestedValue !== '') {
            return unwrapPayloadValue(nestedValue);
        }
    }

    return value;
};

export const parseObjectPayload = (value) => {
    if (!value) return null;
    if (typeof value === 'string') {
        try {
            return JSON.parse(value);
        } catch {
            return null;
        }
    }
    return typeof value === 'object' ? value : null;
};

export const pickFirstString = (...values) => {
    for (const value of values) {
        const unwrappedValue = unwrapPayloadValue(value);
        if (typeof unwrappedValue === 'string' && unwrappedValue.trim()) {
            return unwrappedValue.trim();
        }
        if (typeof unwrappedValue === 'number' && Number.isFinite(unwrappedValue)) {
            return String(unwrappedValue);
        }
    }
    return '';
};

export const getPayloadSource = (rawData) => {
    const data = parseObjectPayload(rawData);
    if (!data) return null;

    return parseObjectPayload(
        data?.validated_data ||
        data?.extracted_data ||
        data?.loan_data ||
        data
    );
};

export const normalizeExtractedPayload = (rawData) => {
    const source = getPayloadSource(rawData);
    if (!source) return null;

    const firstName = pickFirstString(source.FirstName);
    const lastName = pickFirstString(source.LastName);
    const combinedName = [firstName, lastName].filter(Boolean).join(' ').trim();

    const normalized = {
        ...source,
        fullName: pickFirstString(
            source.fullName,
            source.FullName,
            source.AccountHolderName,
            source.EmployeeName,
            source.CustomerName,
            source.Name,
            source.name,
            combinedName
        ),
        EmployeeName: pickFirstString(source.EmployeeName, source.employee_name),
        CustomerName: pickFirstString(source.CustomerName, source.customer_name),
        AccountHolderName: pickFirstString(source.AccountHolderName, source.account_holder_name),
        dob: pickFirstString(
            source.dob,
            source.dateOfBirth,
            source.DateOfBirth,
            source['Date of Birth'],
            source.DOB,
            source.BirthDate,
            source['Birth Date'],
            source.Birthdate
        ),
        sex: pickFirstString(source.sex, source.Sex, source.Gender, source.gender),
        ssn: pickFirstString(
            source.ssn,
            source.SSN,
            source.EmployeeSSN,
            source['Employee SSN'],
            source.SocialSecurityNumber,
            source.socialSecurityNumber,
            source['Social Security Number']
        ),
        citizenship: pickFirstString(source.citizenship, source.Citizenship),
        address: pickFirstString(
            source.address,
            source.borrower_address,
            source.BorrowerAddress,
            source.AccountHolderAddress,
            source.account_holder_address,
            source.EmployeeAddress,
            source.employee_address,
            source.mailingAddress,
            source.MailingAddress
        ),
        Address: pickFirstString(source.Address, source.address),
        unit: pickFirstString(source.unit, source.Unit),
        city: pickFirstString(source.city, source.City),
        state: pickFirstString(source.state, source.State),
        zip: pickFirstString(source.zip, source.Zip, source.postal_code, source.PostalCode),
        country: pickFirstString(source.country, source.Country),
    };

    if (normalized.identity_id == null) {
        normalized.identity_id = source.identity_id ?? source.identityId ?? source.identityID ?? null;
    }
    if (!normalized.identity) {
        normalized.identity = pickFirstString(source.identity, source.role);
    }
    if (!normalized.role) {
        normalized.role = pickFirstString(source.role, source.identity);
    }

    return normalized;
};
