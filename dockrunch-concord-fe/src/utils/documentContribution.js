const SECTION_RULES = {
    borrower: {
        categories: ['id'],
        documentTypes: ["driver's license", 'passport', 'social security card', 'identification card', 'residency permit', 'military id', 'marriage certificate'],
        dataKeys: ['fullName', 'dob', 'ssn', 'sex', 'citizenship', 'address'],
    },
    income: {
        categories: ['income', 'tax'],
        documentTypes: ['paystub', 'us tax form w-2', 'us tax form 1040', 'us tax form w-4'],
        dataKeys: ['employment_details', 'other_income_sources', 'income_type'],
    },
    employment: {
        categories: ['income', 'tax'],
        documentTypes: ['paystub', 'us tax form w-2'],
        dataKeys: ['employment_details', 'EmployerName', 'employer_name'],
    },
    assets: {
        categories: ['bank'],
        documentTypes: ['bank statement', 'bank check'],
        dataKeys: ['bankAccounts'],
    },
    liabilities: {
        categories: ['expenses', 'mortgage'],
        documentTypes: ['credit card statement', 'credit card', 'loan mortgage statement'],
        dataKeys: ['liabilityAccounts'],
    },
    property: {
        categories: ['mortgage'],
        documentTypes: ['loan mortgage statement', 'us mortgage form 1003 urla', 'us mortgage form 1004 urar'],
        dataKeys: ['property_address', 'property_address_components', 'propertyStreet', 'propertyValue'],
    },
    loan: {
        categories: ['mortgage'],
        documentTypes: ['loan mortgage statement', 'us mortgage form 1003 urla'],
        dataKeys: ['loanAmount', 'loanPurpose', 'amount_due', 'account_number'],
    },
    declarations: {
        categories: ['mortgage'],
        documentTypes: ['us mortgage form 1003 urla'],
        dataKeys: ['declarations'],
    },
    agreements: {
        categories: ['contract'],
        documentTypes: ['contract'],
        dataKeys: [],
    },
    acknowledgments: {
        categories: ['mortgage'],
        documentTypes: ['us mortgage form 1003 urla'],
        dataKeys: ['acknowledgments'],
    },
};

const normalize = (value) => String(value || '').trim().toLowerCase();

const fileCategories = (file) => (
    (file?.document_category || []).map((category) => normalize(category?.name))
);

const hasAnyDataKey = (data, keys) => (
    keys.some((key) => {
        const value = data?.[key];
        if (Array.isArray(value)) return value.length > 0;
        if (value && typeof value === 'object') return Object.keys(value).length > 0;
        return value !== undefined && value !== null && String(value).trim() !== '';
    })
);

export const documentContributesToSection = (file, sectionId, extractedData = {}) => {
    const rule = SECTION_RULES[sectionId];
    if (!rule || file?.status !== 'completed') return false;

    const docType = normalize(file?.document_type_name || file?.document_type);
    const categoryNames = fileCategories(file);
    const data = extractedData?.[String(file?.id)] || file?.loan_data || {};

    if (rule.dataKeys.length && hasAnyDataKey(data, rule.dataKeys)) {
        return true;
    }
    if (rule.documentTypes.includes(docType)) {
        return true;
    }
    return categoryNames.some((categoryName) => rule.categories.includes(categoryName));
};
