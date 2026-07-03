import re

def get_default_borrower_info_data():
    """
    Returns default borrower info data structure.
    """
    return {
        "fullName": "",
        "alternateNames": [],
        "ssn": "",
        "dob": "",
        "citizenship": "",
        "typeOfCredit": "",
        "numberOfBorrowers": 1,
        "coBorrowerNames": [],
        "maritalStatus": "",
        "dependentAges": [],
        "homePhone": "",
        "cellPhone": "",
        "workPhone": "",
        "email": "",
        "address": "",
        "unit": "",
        "city": "",
        "state": "",
        "zip": "",
        "country": "",
        "yearsAtAddress": 0,
        "monthsAtAddress": 0,
        "housingStatus": "",
        "monthlyRent": 0,
        "formerAddresses": [],
        "sameAsCurrent": False,
        "mailingAddress": "",
        "mailingUnit": "",
        "mailingCity": "",
        "mailingState": "",
        "mailingZip": "",
        "mailingCountry": ""
    }

def get_default_all_borrowers_data():
    """
    Returns default all borrowers data structure.
    """
    return []


def get_default_assets_liabilities_data():
    """
    Returns default assets and liabilities data structure.
    """
    return {
        # Bank Accounts section
        "bankAccounts": [],
        # Other Assets section
        "otherAssets": True,
        "otherAsset1Type": "",
        "otherAsset1Value": 0,
        "otherAsset2Type": "",
        "otherAsset2Value": 0,
        "otherAsset3Type": "",
        "otherAsset3Value": 0,
        "otherAsset4Type": "",
        "otherAsset4Value": 0,
        # Liabilities section
        "liabilities": True,
        "liability1Type": "",
        "liability1Company": "",
        "liability1Account": "",
        "liability1Balance": 0,
        "liability1ToBePaidOff": False,
        "liability1MonthlyPayment": 0,
        "liability2Type": "",
        "liability2Company": "",
        "liability2Account": "",
        "liability2Balance": 0,
        "liability2ToBePaidOff": False,
        "liability2MonthlyPayment": 0,
        "liability3Type": "",
        "liability3Company": "",
        "liability3Account": "",
        "liability3Balance": 0,
        "liability3ToBePaidOff": False,
        "liability3MonthlyPayment": 0,
        "liability4Type": "",
        "liability4Company": "",
        "liability4Account": "",
        "liability4Balance": 0,
        "liability4ToBePaidOff": False,
        "liability4MonthlyPayment": 0,
        "liability5Type": "",
        "liability5Company": "",
        "liability5Account": "",
        "liability5Balance": 0,
        "liability5ToBePaidOff": False,
        "liability5MonthlyPayment": 0,
        # Other Liabilities section
        "otherLiabilities": True,
        "otherLiability1Type": "",
        "otherLiability1Payment": 0,
        "otherLiability2Type": "",
        "otherLiability2Payment": 0,
        "otherLiability3Type": "",
        "otherLiability3Payment": 0,
    }


def get_default_real_estate_data():
    """
    Returns default real estate data structure.
    """
    return {
        # Does not own real estate checkbox
        "doesNotOwnRealEstate": False,
        # Property 1 (Primary - refinancing property)
        "property1Street": "",
        "property1City": "",
        "property1State": "",
        "property1Zip": "",
        "property1UnitNumber": "",
        "property1Country": "",
        "property1Status": "",
        "property1IntendedOccupancy": "",
        "property1PropertyValue": 0,
        "property1MonthlyInsuranceTaxes": 0,
        "property1MonthlyRentalIncome": 0,
        "property1NetMonthlyRentalIncome": 0,
        "property1HasMortgage": True,
        "property1Mortgage1CreditorName": "",
        "property1Mortgage1AccountNumber": "",
        "property1Mortgage1MonthlyPayment": 0,
        "property1Mortgage1UnpaidBalance": 0,
        "property1Mortgage1ToBePaidOff": False,
        "property1Mortgage1Type": "",
        "property1Mortgage1CreditLimit": 0,
        "property1Mortgage2CreditorName": "",
        "property1Mortgage2AccountNumber": "",
        "property1Mortgage2MonthlyPayment": 0,
        "property1Mortgage2UnpaidBalance": 0,
        "property1Mortgage2ToBePaidOff": False,
        "property1Mortgage2Type": "",
        "property1Mortgage2CreditLimit": 0,
        # Property 2 (Additional)
        "property2Street": "",
        "property2City": "",
        "property2State": "",
        "property2Zip": "",
        "property2UnitNumber": "",
        "property2Country": "",
        "property2Status": "",
        "property2IntendedOccupancy": "",
        "property2PropertyValue": 0,
        "property2MonthlyInsuranceTaxes": 0,
        "property2MonthlyRentalIncome": 0,
        "property2NetMonthlyRentalIncome": 0,
        "property2HasMortgage": True,
        "property2Mortgage1CreditorName": "",
        "property2Mortgage1AccountNumber": "",
        "property2Mortgage1MonthlyPayment": 0,
        "property2Mortgage1UnpaidBalance": 0,
        "property2Mortgage1ToBePaidOff": False,
        "property2Mortgage1Type": "",
        "property2Mortgage1CreditLimit": 0,
        "property2Mortgage2CreditorName": "",
        "property2Mortgage2AccountNumber": "",
        "property2Mortgage2MonthlyPayment": 0,
        "property2Mortgage2UnpaidBalance": 0,
        "property2Mortgage2ToBePaidOff": False,
        "property2Mortgage2Type": "",
        "property2Mortgage2CreditLimit": 0,
        # Property 3 (Additional)
        "property3Street": "",
        "property3City": "",
        "property3State": "",
        "property3Zip": "",
        "property3UnitNumber": "",
        "property3Country": "",
        "property3Status": "",
        "property3IntendedOccupancy": "",
        "property3PropertyValue": 0,
        "property3MonthlyInsuranceTaxes": 0,
        "property3MonthlyRentalIncome": 0,
        "property3NetMonthlyRentalIncome": 0,
        "property3HasMortgage": True,
        "property3Mortgage1CreditorName": "",
        "property3Mortgage1AccountNumber": "",
        "property3Mortgage1MonthlyPayment": 0,
        "property3Mortgage1UnpaidBalance": 0,
        "property3Mortgage1ToBePaidOff": False,
        "property3Mortgage1Type": "",
        "property3Mortgage1CreditLimit": 0,
        "property3Mortgage2CreditorName": "",
        "property3Mortgage2AccountNumber": "",
        "property3Mortgage2MonthlyPayment": 0,
        "property3Mortgage2UnpaidBalance": 0,
        "property3Mortgage2ToBePaidOff": False,
        "property3Mortgage2Type": "",
        "property3Mortgage2CreditLimit": 0,
    }


def get_default_loan_property_data():
    """
    Returns default loan and property data structure.
    """
    return {
        # 4a. Loan and Property Information
        "loanAmount": 0,
        "loanPurpose": "",  # 'Purchase', 'Refinance', 'Other'
        "loanPurposeOther": "",
        "propertyStreet": "",
        "propertyCity": "",
        "propertyState": "",
        "propertyZip": "",
        "propertyUnitNumber": "",
        "propertyCounty": "",
        "numberOfUnits": 1,
        "propertyValue": 0,
        "occupancy": "",  # 'Primary Residence', 'Second Home', 'Investment Property'
        "fhaSecondaryResidence": False,
        "mixedUseProperty": "",  # 'NO', 'YES'
        "manufacturedHome": "",  # 'NO', 'YES'
        # 4b. Other New Mortgage Loans
        "hasOtherMortgageLoans": False,
        "mortgage1CreditorName": "",
        "mortgage1LienType": "",
        "mortgage1MonthlyPayment": 0,
        "mortgage1LoanAmount": 0,
        "mortgage1CreditLimit": 0,
        "mortgage2CreditorName": "",
        "mortgage2LienType": "",
        "mortgage2MonthlyPayment": 0,
        "mortgage2LoanAmount": 0,
        "mortgage2CreditLimit": 0,
        # 4c. Rental Income (Purchase Only)
        "hasRentalIncome": False,
        "expectedMonthlyRentalIncome": 0,
        "expectedNetMonthlyRentalIncome": 0,
        # 4d. Gifts or Grants
        "hasGiftsOrGrants": False,
        "gift1AssetType": "",
        "gift1Deposited": "",  # 'Deposited', 'Not Deposited'
        "gift1Source": "",
        "gift1CashValue": 0,
        "gift2AssetType": "",
        "gift2Deposited": "",  # 'Deposited', 'Not Deposited'
        "gift2Source": "",
        "gift2CashValue": 0,
    }


def get_default_declarations_data():
    """
    Returns default declarations data structure.
    """
    return {
        # 5a. About this Property and Your Money for this Loan
        "occupyAsPrimaryResidence": "",
        "ownershipInterestInAnotherProperty": "",
        "completedQuestions1And2": "",
        "propertyType": "",  # PR, SR, SH, IP
        "howDidYouObtainProperty": "",  # S, SP, O
        "familyRelationshipWithSeller": "",
        "borrowingMoney": "",
        "borrowingMoneyAmount": 0,
        "applyingForMortgageLoanOnAnotherProperty": "",
        "applyingForNewCredit": "",
        "lienThatCouldTakePriority": "",
        # 5b. About Your Finances
        "coSignerOrGuarantor": "",
        "outstandingJudgments": "",
        "currentlyDelinquent": "",
        "partyToLawsuit": "",
        "conveyedTitleInLieu": "",
        "preForeclosureSaleOrShortSale": "",
        "propertyForeclosed": "",
        "declaredBankruptcy": "",
        "bankruptcyChapter7": False,
        "bankruptcyChapter11": False,
        "bankruptcyChapter12": False,
        "bankruptcyChapter13": False,
    }


def get_default_acknowledgments_data():
    """
    Returns default acknowledgments data structure.
    """
    return {
        # Electronic signatures and records
        "intendToSignElectronically": False,
        "agreeToElectronicRecords": False,
        # Borrower signatures
        "borrowerSignature": "",
        "borrowerSignatureDate": "",
        "additionalBorrowerSignature": "",
        "additionalBorrowerSignatureDate": "",
        # Acknowledgment checkboxes
        "acknowledgeDefinitions": False,
        "acknowledgeApplicationAccuracy": False,
        "acknowledgePropertySecurity": False,
        "acknowledgePropertyAppraisal": False,
        "acknowledgeElectronicRecords": False,
        "acknowledgeDelinquency": False,
        "acknowledgeAuthorization": False,
    }


def get_default_military_service_data():
    """
    Returns default military service data structure.
    """
    return {
        # Military Service Question
        "everServedInMilitary": "",
        # Follow-up checkboxes (if YES is selected)
        "currentlyServingActiveDuty": False,
        "projectedExpirationDate": "",
        "currentlyRetiredDischarged": False,
        "nonActivatedReserveService": False,
        "survivingSpouse": False,
    }


def get_default_demographics_data():
    """
    Returns default demographics data structure.
    """
    return {
        # Ethnicity - Check one or more
        "ethnicityHispanicLatino": False,
        "ethnicityMexican": False,
        "ethnicityPuertoRican": False,
        "ethnicityCuban": False,
        "ethnicityOtherHispanicLatino": False,
        "ethnicityOtherHispanicLatinoText": "",
        "ethnicityNotHispanicLatino": False,
        "ethnicityDoNotWish": False,
        # Race - Check one or more
        "raceAmericanIndianAlaskaNative": False,
        "raceAmericanIndianAlaskaNativeText": "",
        "raceAsian": False,
        "raceAsianIndian": False,
        "raceChinese": False,
        "raceFilipino": False,
        "raceJapanese": False,
        "raceKorean": False,
        "raceVietnamese": False,
        "raceOtherAsian": False,
        "raceOtherAsianText": "",
        "raceBlackAfricanAmerican": False,
        "raceNativeHawaiianPacificIslander": False,
        "raceNativeHawaiian": False,
        "raceGuamanianChamorro": False,
        "raceSamoan": False,
        "raceOtherPacificIslander": False,
        "raceOtherPacificIslanderText": "",
        "raceWhite": False,
        "raceDoNotWish": False,
        # Sex - Check one or more
        "sexMale": False,
        "sexFemale": False,
        "sexDoNotWish": False,
    }


def get_default_review_submit_data():
    """
    Returns default review and submit data structure.
    """
    return {
        "finalReview": False,
        "certificationAccepted": False,
        "electronicSignature": ""
    }

def get_default_page_statuses():
    """
    Returns a dictionary with default page statuses.
    """
    return {
        "document-upload": "Completed",
        "borrower-info": "In Progress",
        "income": "Pending",
        "assets-liabilities": "Pending",
        "real-estate": "Pending",
        "loan-property": "Pending",
        "declarations": "Pending",
        "acknowledgments": "Pending",
        "military-service": "Pending",
        "demographics": "Pending",
        "review-submit": "Pending"
    }

def clean_name(name):
    """Clean and normalize name for comparison"""
    if not name:
        return ""
    
    # Common prefixes to remove
    prefixes = ['mr', 'mrs', 'ms', 'miss', 'dr', 'prof', 'professor', 'rev', 'reverend', 
                'capt', 'captain', 'col', 'colonel', 'gen', 'general', 'lt', 'lieutenant',
                'maj', 'major', 'sgt', 'sergeant', 'hon', 'honorable', 'sir', 'dame',
                'lord', 'lady', 'count', 'countess', 'duke', 'duchess', 'baron', 'baroness']
    
    # Common suffixes to remove
    suffixes = ['jr', 'sr', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x',
                'phd', 'md', 'esq', 'dds', 'dvm', 'rn', 'cpa', 'mba', 'jd', 'do',
                'msc', 'bsc', 'ba', 'ma', 'pe', 'ceo', 'cfo', 'cto', 'coo']
    
    # Remove special characters and keep only letters, spaces, and apostrophes
    # This handles names like "O'Connor", "D'Angelo", etc.
    cleaned = re.sub(r"[^a-zA-Z\s']", " ", name)
    
    # Handle apostrophes in names (keep them but normalize spacing)
    cleaned = re.sub(r"\s*'\s*", "'", cleaned)
    
    # Split name into parts and clean
    parts = [part.strip().lower() for part in cleaned.split() if part.strip()]
    
    # Remove prefixes and suffixes
    cleaned_parts = []
    for part in parts:
        # Remove apostrophes for comparison but keep the original part
        part_for_comparison = part.replace("'", "")
        
        # Skip if it's a prefix, suffix, or too short
        if (part_for_comparison not in prefixes and 
            part_for_comparison not in suffixes and 
            len(part_for_comparison) > 1):  # Keep parts longer than 1 char (avoid lone initials)
            cleaned_parts.append(part)
    
    return cleaned_parts

def shorten_name(account_holder_name):
    """
    Process account holder name by taking only first and last parts,
    and cleaning the name using the provided clean_name function.
    
    Args:
        account_holder_name (str): The original account holder name
        clean_name_func (callable): The clean_name function to remove prefixes
        
    Returns:
        str: Processed and cleaned name
    """
    if not account_holder_name:
        return ""
    
    # Split the name into parts
    cleaned_parts = clean_name(account_holder_name)
    
    # If no parts or empty, return empty string
    if not cleaned_parts:
        return ""
    
     # Process based on number of cleaned parts
    if len(cleaned_parts) == 1:
        # Only one part, use it as is
        processed_parts = [cleaned_parts[0]]
    elif len(cleaned_parts) == 2:
        # Two parts, use both
        processed_parts = cleaned_parts
    else:
        # More than 2 parts, use only first and last
        processed_parts = [cleaned_parts[0], cleaned_parts[-1]]
    
    # Join the parts and apply title case
    return " ".join(processed_parts).title()
