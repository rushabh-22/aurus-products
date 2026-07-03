export const roleNames = {
    loan_processor: 'Loan Processor',
    underwriter: 'Underwriter',
    processor: 'Processor',
    closer: 'Closer',
    compliance_officer: 'Compliance Officer',
    loan_assistant: 'Loan Assistant',
    appraiser: 'Appraiser',
    client_admin: 'Client Admin',
    dokrunch_admin: 'DoKrunch Admin',
    loan_applicant: 'Loan Applicant',
    loan_administrator: 'Loan Admin',
    loan_officer: 'Loan Officer'
}

export const allowedTypes = [
    'image/jpeg',      // Covers .jpg, .jpeg
    'image/pjpeg',     // Progressive JPEG
    'image/jfif',      // JFIF format explicitly
    'image/png',
    // 'image/apng',      // Animated PNG
    // 'image/gif',
    'image/svg+xml',
    'image/webp',
    'image/bmp',
    // 'image/x-icon',    // ICO files
    'image/tiff',
    'image/tif',
    'image/heic',      // High Efficiency Image Format
    'image/heif',      // High Efficiency Image Format
    'image/avif',       // AV1 Image Format
    'application/pdf',  // PDF
    // 'application/msword', // DOC (older Word format)
    // 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', // DOCX (newer Word format)
    // 'application/vnd.ms-word.document.macroEnabled.12' // DOCM (Word with macros)
];

export const CortusAllowedTypes = [
    // 'image/jpeg',      // Covers .jpg, .jpeg
    // 'image/pjpeg',     // Progressive JPEG
    // 'image/jfif',      // JFIF format explicitly
    // 'image/png',
    // // 'image/apng',      // Animated PNG
    // // 'image/gif',
    // 'image/svg+xml',
    // 'image/webp',
    // 'image/bmp',
    // // 'image/x-icon',    // ICO files
    // 'image/tiff',
    // 'image/tif',
    // 'image/heic',      // High Efficiency Image Format
    // 'image/heif',      // High Efficiency Image Format
    // 'image/avif',       // AV1 Image Format
    'application/pdf',  // PDF
    'application/msword', // DOC (older Word format)
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document', // DOCX (newer Word format)
    'application/vnd.ms-word.document.macroEnabled.12', // DOCM (Word with macros)
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', // XLSX
    'text/plain', // TXT
    'application/x-pdf',
    'application/x-mspdf',
    'application/x-ms-excel',
    'application/x-msexcel',
    'application/x-mspowerpoint',
    'application/x-mspowerpoint',
    'application/x-msword',
    'application/x-excel',
    'application/x-msexcel',
    'application/x-powerpoint',
    'application/x-mspowerpoint',
    'text/markdown',
    'text/x-markdown',
    'text/x-mdown',
    'text/x-md',
    'text/x-mdown',
    'text/x-md',
];

export const facts = [
    {
        text: "The mortgage industry spends approximately $9,000 per loan on processing and underwriting costs, much of which can be reduced through AI automation.",
        source: "STRATMOR Group Mortgage Insights Report, 2023",
        bgColor: "rgba(255, 255, 255, 0.1)",
        borderColor: "#2563eb"
    },
    {
        text: "Document fraud detection accuracy improves by 73% when using AI-powered verification systems compared to manual reviews.",
        source: "Fannie Mae Digital Lending Study, 2023",
        bgColor: "rgba(255, 255, 255, 0.1)",
        borderColor: "#5a3ca7"
    },
    {
        text: "Financial institutions that implement AI document processing solutions report a 65% reduction in compliance-related errors.",
        source: "Deloitte Financial Services Industry Outlook, 2023",
        bgColor: "rgba(255, 255, 255, 0.1)",
        borderColor: "#2a8c5a"
    },
    {
        text: "AI-powered document processing can reduce mortgage approval times by up to 80%, saving an average of $2,000 per loan in operational costs.",
        source: "Mortgage Bankers Association (MBA) Digital Mortgage Report, 2023",
        bgColor: "rgba(255, 255, 255, 0.1)",
        borderColor: "#3c5aa7"
    },
    {
        text: "Lenders using AI document processing report a 42% increase in customer satisfaction scores due to faster processing times.",
        source: "J.D. Power Mortgage Origination Satisfaction Study, 2023",
        bgColor: "rgba(255, 255, 255, 0.1)",
        borderColor: "#a78c3c"
    }
];

export const features = [
    {
        title: "AI-driven Document Parsing",
        description: "Extract data from complex documents with 95% accuracy using our proprietary neural networks."
    },
    {
        title: "Rules Engine",
        description: "Configure custom validation rules that automatically verify extracted data against your lending criteria."
    },
    {
        title: "Fully Compliant",
        description: "Built-in compliance with FCRA, TILA, KYC/AML, PII and other regulatory requirements."
    },
    {
        title: "Real-time Cross-verification",
        description: "Instantly compare data across multiple documents to identify discrepancies and potential fraud."
    }
];

export const AIfacts = [
    "AI-powered document processing can reduce manual data entry by up to 95%, saving thousands of hours annually.",
    "Modern OCR technology can achieve over 99% accuracy in text recognition from clear documents.",
    "The mortgage industry processes over 500 million pages of documents annually in the United States alone.",
    "Advanced document intelligence systems can detect potential fraud by analyzing patterns invisible to the human eye.",
    "Machine learning algorithms can now understand context in documents, not just recognize text.",
    "Document intelligence systems can process thousands of pages per minute, compared to 1-2 pages per minute manually.",
    "AI document processing can reduce mortgage approval times from weeks to days.",
    "Modern document intelligence can extract data from over 200 different document types in the mortgage industry.",
    "Natural Language Processing can identify discrepancies in loan applications that might indicate fraud.",
    "Document intelligence systems can reduce errors in data entry by up to 90% compared to manual processing.",
];

export const US_StateNames = {
    "AL": "Alabama",
    "AK": "Alaska",
    "AZ": "Arizona",
    "AR": "Arkansas",
    "CA": "California",
    "CO": "Colorado",
    "CT": "Connecticut",
    "DE": "Delaware",
    "FL": "Florida",
    "GA": "Georgia",
    "HI": "Hawaii",
    "ID": "Idaho",
    "IL": "Illinois",
    "IN": "Indiana",
    "IA": "Iowa",
    "KS": "Kansas",
    "KY": "Kentucky",
    "LA": "Louisiana",
    "ME": "Maine",
    "MD": "Maryland",
    "MA": "Massachusetts",
    "MI": "Michigan",
    "MN": "Minnesota",
    "MS": "Mississippi",
    "MO": "Missouri",
    "MT": "Montana",
    "NE": "Nebraska",
    "NV": "Nevada",
    "NH": "New Hampshire",
    "NJ": "New Jersey",
    "NM": "New Mexico",
    "NY": "New York",
    "NC": "North Carolina",
    "ND": "North Dakota",
    "OH": "Ohio",
    "OK": "Oklahoma",
    "OR": "Oregon",
    "PA": "Pennsylvania",
    "RI": "Rhode Island",
    "SC": "South Carolina",
    "SD": "South Dakota",
    "TN": "Tennessee",
    "TX": "Texas",
    "UT": "Utah",
    "VT": "Vermont",
    "VA": "Virginia",
    "WA": "Washington",
    "WV": "West Virginia",
    "WI": "Wisconsin",
    "WY": "Wyoming",
    "DC": "District of Columbia"
}

export const INITIAL_FORM_DATA = {
    'borrower-info': {
        fullName: '',
        alternateNames: [],
        ssn: '',
        dob: '',
        sex: '',
        citizenship: '',
        typeOfCredit: '',
        numberOfBorrowers: 1,
        coBorrowerNames: [],
        maritalStatus: '',
        dependentAges: [],
        homePhone: '',
        cellPhone: '',
        workPhone: '',
        email: '',
        address: '',
        unit: '',
        city: '',
        state: '',
        zip: '',
        country: '',
        yearsAtAddress: 0,
        monthsAtAddress: 0,
        housingStatus: '',
        monthlyRent: 0,
        formerAddresses: [],
        sameAsCurrent: false,
        mailingAddress: '',
        mailingUnit: '',
        mailingCity: '',
        mailingState: '',
        mailingZip: '',
        mailingCountry: ''
    },
    'income': {
        incomes: []
    },
    'assets-liabilities': {
        // Bank Accounts section
        bankAccounts: [
            // {
            //     type: '',
            //     institution: '',
            //     number: '',
            //     value: 0
            // }
        ],

        // Other Assets section
        otherAssets: true,
        otherAsset1Type: '',
        otherAsset1Value: 0,
        otherAsset2Type: '',
        otherAsset2Value: 0,
        otherAsset3Type: '',
        otherAsset3Value: 0,
        otherAsset4Type: '',
        otherAsset4Value: 0,

        // Liabilities section
        liabilities: true,
        liability1Type: '',
        liability1Company: '',
        liability1Account: '',
        liability1Balance: 0,
        liability1ToBePaidOff: false,
        liability1MonthlyPayment: 0,
        liability2Type: '',
        liability2Company: '',
        liability2Account: '',
        liability2Balance: 0,
        liability2ToBePaidOff: false,
        liability2MonthlyPayment: 0,
        liability3Type: '',
        liability3Company: '',
        liability3Account: '',
        liability3Balance: 0,
        liability3ToBePaidOff: false,
        liability3MonthlyPayment: 0,
        liability4Type: '',
        liability4Company: '',
        liability4Account: '',
        liability4Balance: 0,
        liability4ToBePaidOff: false,
        liability4MonthlyPayment: 0,
        liability5Type: '',
        liability5Company: '',
        liability5Account: '',
        liability5Balance: 0,
        liability5ToBePaidOff: false,
        liability5MonthlyPayment: 0,

        // Other Liabilities section
        otherLiabilities: true,
        otherLiability1Type: '',
        otherLiability1Payment: 0,
        otherLiability2Type: '',
        otherLiability2Payment: 0,
        otherLiability3Type: '',
        otherLiability3Payment: 0,
    },
    'real-estate': {
        // Does not own real estate checkbox
        doesNotOwnRealEstate: false,

        // Property 1 (Primary - refinancing property)
        property1Street: '',
        property1City: '',
        property1State: '',
        property1Zip: '',
        property1UnitNumber: '',
        property1Country: '',
        property1Status: '',
        property1IntendedOccupancy: '',
        property1PropertyValue: 0,
        property1MonthlyInsuranceTaxes: 0,
        property1MonthlyRentalIncome: 0,
        property1NetMonthlyRentalIncome: 0,
        property1HasMortgage: true,
        property1Mortgage1CreditorName: '',
        property1Mortgage1AccountNumber: '',
        property1Mortgage1MonthlyPayment: 0,
        property1Mortgage1UnpaidBalance: 0,
        property1Mortgage1ToBePaidOff: false,
        property1Mortgage1Type: '',
        property1Mortgage1CreditLimit: 0,
        property1Mortgage2CreditorName: '',
        property1Mortgage2AccountNumber: '',
        property1Mortgage2MonthlyPayment: 0,
        property1Mortgage2UnpaidBalance: 0,
        property1Mortgage2ToBePaidOff: false,
        property1Mortgage2Type: '',
        property1Mortgage2CreditLimit: 0,

        // Property 2 (Additional)
        property2Street: '',
        property2City: '',
        property2State: '',
        property2Zip: '',
        property2UnitNumber: '',
        property2Country: '',
        property2Status: '',
        property2IntendedOccupancy: '',
        property2PropertyValue: 0,
        property2MonthlyInsuranceTaxes: 0,
        property2MonthlyRentalIncome: 0,
        property2NetMonthlyRentalIncome: 0,
        property2HasMortgage: true,
        property2Mortgage1CreditorName: '',
        property2Mortgage1AccountNumber: '',
        property2Mortgage1MonthlyPayment: 0,
        property2Mortgage1UnpaidBalance: 0,
        property2Mortgage1ToBePaidOff: false,
        property2Mortgage1Type: '',
        property2Mortgage1CreditLimit: 0,
        property2Mortgage2CreditorName: '',
        property2Mortgage2AccountNumber: '',
        property2Mortgage2MonthlyPayment: 0,
        property2Mortgage2UnpaidBalance: 0,
        property2Mortgage2ToBePaidOff: false,
        property2Mortgage2Type: '',
        property2Mortgage2CreditLimit: 0,

        // Property 3 (Additional)
        property3Street: '',
        property3City: '',
        property3State: '',
        property3Zip: '',
        property3UnitNumber: '',
        property3Country: '',
        property3Status: '',
        property3IntendedOccupancy: '',
        property3PropertyValue: 0,
        property3MonthlyInsuranceTaxes: 0,
        property3MonthlyRentalIncome: 0,
        property3NetMonthlyRentalIncome: 0,
        property3HasMortgage: true,
        property3Mortgage1CreditorName: '',
        property3Mortgage1AccountNumber: '',
        property3Mortgage1MonthlyPayment: 0,
        property3Mortgage1UnpaidBalance: 0,
        property3Mortgage1ToBePaidOff: false,
        property3Mortgage1Type: '',
        property3Mortgage1CreditLimit: 0,
        property3Mortgage2CreditorName: '',
        property3Mortgage2AccountNumber: '',
        property3Mortgage2MonthlyPayment: 0,
        property3Mortgage2UnpaidBalance: 0,
        property3Mortgage2ToBePaidOff: false,
        property3Mortgage2Type: '',
        property3Mortgage2CreditLimit: 0,
    },
    'loan-property': {
        // 4a. Loan and Property Information
        loanAmount: 0,
        loanPurpose: '', // 'Purchase', 'Refinance', 'Other'
        loanPurposeOther: '',
        propertyStreet: '',
        propertyCity: '',
        propertyState: '',
        propertyZip: '',
        propertyUnitNumber: '',
        propertyCounty: '',
        numberOfUnits: 1,
        propertyValue: 0,
        occupancy: '', // 'Primary Residence', 'Second Home', 'Investment Property'
        fhaSecondaryResidence: false,
        mixedUseProperty: '', // 'NO', 'YES'
        manufacturedHome: '', // 'NO', 'YES'
        // 4b. Other New Mortgage Loans
        hasOtherMortgageLoans: false,
        mortgage1CreditorName: '',
        mortgage1LienType: '',
        mortgage1MonthlyPayment: 0,
        mortgage1LoanAmount: 0,
        mortgage1CreditLimit: 0,
        mortgage2CreditorName: '',
        mortgage2LienType: '',
        mortgage2MonthlyPayment: 0,
        mortgage2LoanAmount: 0,
        mortgage2CreditLimit: 0,
        // 4c. Rental Income (Purchase Only)
        hasRentalIncome: false,
        expectedMonthlyRentalIncome: 0,
        expectedNetMonthlyRentalIncome: 0,
        // 4d. Gifts or Grants
        hasGiftsOrGrants: false,
        gift1AssetType: '',
        gift1Deposited: '', // 'Deposited', 'Not Deposited'
        gift1Source: '',
        gift1CashValue: 0,
        gift2AssetType: '',
        gift2Deposited: '', // 'Deposited', 'Not Deposited'
        gift2Source: '',
        gift2CashValue: 0,
    },
    'declarations': {
        // 5a. About this Property and Your Money for this Loan
        occupyAsPrimaryResidence: '',
        ownershipInterestInAnotherProperty: '',
        completedQuestions1And2: '',
        propertyType: '', // PR, SR, SH, IP
        howDidYouObtainProperty: '', // S, SP, O
        familyRelationshipWithSeller: '',
        borrowingMoney: '',
        borrowingMoneyAmount: 0,
        applyingForMortgageLoanOnAnotherProperty: '',
        applyingForNewCredit: '',
        lienThatCouldTakePriority: '',
        // 5b. About Your Finances
        coSignerOrGuarantor: '',
        outstandingJudgments: '',
        currentlyDelinquent: '',
        partyToLawsuit: '',
        conveyedTitleInLieu: '',
        preForeclosureSaleOrShortSale: '',
        propertyForeclosed: '',
        declaredBankruptcy: '',
        bankruptcyChapter7: false,
        bankruptcyChapter11: false,
        bankruptcyChapter12: false,
        bankruptcyChapter13: false,
    },
    'acknowledgments': {
        // Electronic signatures and records
        intendToSignElectronically: false,
        agreeToElectronicRecords: false,
        // Borrower signatures
        borrowerSignature: '',
        borrowerSignatureDate: '',
        additionalBorrowerSignature: '',
        additionalBorrowerSignatureDate: '',
        // Acknowledgment checkboxes
        acknowledgeDefinitions: false,
        acknowledgeApplicationAccuracy: false,
        acknowledgePropertySecurity: false,
        acknowledgePropertyAppraisal: false,
        acknowledgeElectronicRecords: false,
        acknowledgeDelinquency: false,
        acknowledgeAuthorization: false,
    },
    'military-service': {
        // Military Service Question
        everServedInMilitary: '',
        // Follow-up checkboxes (if YES is selected)
        currentlyServingActiveDuty: false,
        projectedExpirationDate: '',
        currentlyRetiredDischarged: false,
        nonActivatedReserveService: false,
        survivingSpouse: false,
    },
    'demographics': {
        // Ethnicity - Check one or more
        ethnicityHispanicLatino: false,
        ethnicityMexican: false,
        ethnicityPuertoRican: false,
        ethnicityCuban: false,
        ethnicityOtherHispanicLatino: false,
        ethnicityOtherHispanicLatinoText: '',
        ethnicityNotHispanicLatino: false,
        ethnicityDoNotWish: false,
        // Race - Check one or more
        raceAmericanIndianAlaskaNative: false,
        raceAmericanIndianAlaskaNativeText: '',
        raceAsian: false,
        raceAsianIndian: false,
        raceChinese: false,
        raceFilipino: false,
        raceJapanese: false,
        raceKorean: false,
        raceVietnamese: false,
        raceOtherAsian: false,
        raceOtherAsianText: '',
        raceBlackAfricanAmerican: false,
        raceNativeHawaiianPacificIslander: false,
        raceNativeHawaiian: false,
        raceGuamanianChamorro: false,
        raceSamoan: false,
        raceOtherPacificIslander: false,
        raceOtherPacificIslanderText: '',
        raceWhite: false,
        raceDoNotWish: false,
        // Sex
        sexFemale: false,
        sexMale: false,
        sexDoNotWish: false,
    },
    'review-submit': {
        finalReview: false,
        certificationAccepted: false,
        electronicSignature: ''
    }
};

export const FORM_PAGES_CONFIG = [
    { id: 'document-upload', title: 'Document Upload', description: 'Upload required documents' },
    { id: 'borrower-info', title: 'Borrower Info', description: 'Personal information' },
    { id: 'income', title: 'Income', description: 'Income verification' },
    { id: 'assets-liabilities', title: 'Assets & Liabilities', description: 'Financial info - Assets and Liabilities' },
    { id: 'real-estate', title: 'Real Estate', description: 'Financial Info - Real estate' },
    { id: 'loan-property', title: 'Loan & Property', description: 'Loan and property details' },
    { id: 'declarations', title: 'Declarations', description: 'Legal declarations' },
    { id: 'acknowledgments', title: 'Acknowledgments', description: 'Terms and conditions' },
    { id: 'military-service', title: 'Military Service', description: 'Military service information' },
    { id: 'demographics', title: 'Demographics', description: 'Demographic information' },
    { id: 'review-submit', title: 'Review & Submit', description: 'Final review and submission' }
];


export const formatPhoneNumber = (value) => {
    // Return empty string if value is falsy
    if (!value) return '';

    // Remove all non-numeric characters
    const phoneNumber = value.replace(/\D/g, '');
    const phoneNumberLength = phoneNumber.length;

    // Don't format if empty
    if (phoneNumberLength === 0) return '';

    // For numbers with 1-3 digits, return as is
    if (phoneNumberLength <= 3) {
        return phoneNumber;
    }

    // For numbers with 4-6 digits, format as (XXX) XXX
    if (phoneNumberLength <= 6) {
        return `(${phoneNumber.slice(0, 3)}) ${phoneNumber.slice(3)}`;
    }

    // For numbers with 7-10 digits, format as (XXX) XXX-XXXX
    // Also handles numbers longer than 10 digits by slicing
    return `(${phoneNumber.slice(0, 3)}) ${phoneNumber.slice(3, 6)}-${phoneNumber.slice(6, 10)}`;
};
