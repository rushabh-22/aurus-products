from xml.etree.ElementTree import Element, SubElement, tostring, register_namespace
from xml.dom import minidom
from datetime import datetime

import logging

logger = logging.getLogger('loan_application')

def generate_mismo_xml(form_data):
    """
    Generate MISMO 3.4 XML from form data
    """
    try:
        # logger.info("Starting XML generation")
        # Create root element with proper namespace registration
        
        register_namespace('', 'http://www.mismo.org/residential/2009/schemas')
        register_namespace('xlink', 'http://www.w3.org/1999/xlink')
        register_namespace('DU', 'http://www.datamodelextension.org/Schema/DU')
        register_namespace('ULAD', 'http://www.datamodelextension.org/Schema/ULAD')
        
        message = Element('MESSAGE')
        message.set('MISMOReferenceModelIdentifier', '3.4.032420160128')
        message.set('xmlns', 'http://www.mismo.org/residential/2009/schemas')
        message.set('xmlns:DU', 'http://www.datamodelextension.org/Schema/DU')
        message.set('xmlns:ULAD', 'http://www.datamodelextension.org/Schema/ULAD')
        message.set('xmlns:xlink', 'http://www.w3.org/1999/xlink')
        message.set('xmlns:xsi', 'http://www.w3.org/2001/XMLSchema-instance')
        message.set('xsi:schemaLocation', 'http://www.mismo.org/residential/2009/schemas DU_Wrapper_3.4.0_B324.xsd')
        
        # Add sections with individual error handling
        # logger.debug("Adding ABOUT_VERSIONS")
        about_versions = SubElement(message, 'ABOUT_VERSIONS')
        about_version = SubElement(about_versions, 'ABOUT_VERSION')
        SubElement(about_version, 'CreatedDatetime').text = datetime.now().strftime('%Y-%m-%dT%H:%M:%S.%fZ')
        
        # logger.debug("Creating DEAL structure")
        deal_sets = SubElement(message, 'DEAL_SETS')
        deal_set = SubElement(deal_sets, 'DEAL_SET')
        deals = SubElement(deal_set, 'DEALS')
        deal = SubElement(deals, 'DEAL')
        
        _add_assets_section_34(deal, form_data)
        _add_collaterals_section_34(deal, form_data)
        _add_liabilities_section_34(deal, form_data)
        _add_loans_section_34(deal, form_data)
        _add_parties_section_34(deal, form_data)
        _add_relationships_section_34(deal)
        rough_string = tostring(message, 'unicode')
        return rough_string
        
    except Exception as e:
        logger.error(f"Error generating MISMO XML: {str(e)}", exc_info=True)
        raise


def _add_assets_section_34(deal, form_data):
    """Add ASSETS section in MISMO 3.4 format"""
    assets_data = form_data.get('assets-liabilities', {})
    # logger.debug(f"Assets data type: {type(assets_data)}")

    if isinstance(assets_data, dict):
        bank_accounts = assets_data.get('bankAccounts', [])
        # logger.debug(f"Bank accounts type: {type(bank_accounts)}, count: {len(bank_accounts) if isinstance(bank_accounts, list) else 'N/A'}")
        
        if isinstance(bank_accounts, list) and bank_accounts:
            assets = SubElement(deal, 'ASSETS')
            
            for idx, account in enumerate(bank_accounts, 1):
                asset = SubElement(assets, 'ASSET')
                asset.set('SequenceNumber', str(idx))
                asset.set('xlink:label', f'ASSET_{idx}')
                
                # Asset detail
                asset_detail = SubElement(asset, 'ASSET_DETAIL')
                SubElement(asset_detail, 'AssetCashOrMarketValueAmount').text = f"{float(account.get('value', 0)):.2f}"
                
                # Map account types to MISMO 3.4 values
                account_type = account.get('type', 'CheckingAccount')
                asset_type_mapping = {
                    'Checking': 'CheckingAccount',
                    'Savings': 'SavingsAccount',
                    'Retirement': 'RetirementFund',
                    'Investment': 'Investment'
                }
                asset_type = asset_type_mapping.get(account_type, 'CheckingAccount')
                SubElement(asset_detail, 'AssetType').text = asset_type
                
                # Asset holder
                asset_holder = SubElement(asset, 'ASSET_HOLDER')
                name_elem = SubElement(asset_holder, 'NAME')
                SubElement(name_elem, 'FullName').text = account.get('name', '')
        # else:
        #     logger.info("No bank accounts to process or bank_accounts is not a list")
    # else:
    #     logger.warning(f"Assets data is not a dict: {type(assets_data)}")
        

def _add_collaterals_section_34(deal, form_data):
    """Add COLLATERALS section in MISMO 3.4 format"""
    loan_property = form_data.get('loan-property', {})
    
    collaterals = SubElement(deal, 'COLLATERALS')
    collateral = SubElement(collaterals, 'COLLATERAL')
    subject_property = SubElement(collateral, 'SUBJECT_PROPERTY')
    subject_property.set('SequenceNumber', '1')
    
    # Property address
    address = SubElement(subject_property, 'ADDRESS')
    property_address = loan_property.get('propertyAddress', 'TBD')
    SubElement(address, 'AddressLineText').text = property_address
    SubElement(address, 'CountryCode').text = 'US'
    
    # Property detail
    property_detail = SubElement(subject_property, 'PROPERTY_DETAIL')
    SubElement(property_detail, 'AttachmentType').text = 'Detached'
    SubElement(property_detail, 'ConstructionMethodType').text = 'SiteBuilt'
    SubElement(property_detail, 'PropertyEstateType').text = 'FeeSimple'
    SubElement(property_detail, 'PropertyExistingCleanEnergyLienIndicator').text = 'false'
    SubElement(property_detail, 'PropertyInProjectIndicator').text = 'false'
    SubElement(property_detail, 'PropertyMixedUsageIndicator').text = 'false'
    SubElement(property_detail, 'PropertyUsageType').text = 'PrimaryResidence'
    SubElement(property_detail, 'PUDIndicator').text = 'false'
    
    # Sales contracts
    if loan_property.get('propertyValue'):
        sales_contracts = SubElement(subject_property, 'SALES_CONTRACTS')
        sales_contract = SubElement(sales_contracts, 'SALES_CONTRACT')
        sales_contract_detail = SubElement(sales_contract, 'SALES_CONTRACT_DETAIL')
        SubElement(sales_contract_detail, 'SalesContractAmount').text = f"{float(loan_property.get('propertyValue', 0)):.2f}"


def _add_liabilities_section_34(deal, form_data):
    """Add LIABILITIES section in MISMO 3.4 format"""
    try:
        assets_data = form_data.get('assets-liabilities', {})
        # logger.debug(f"Processing liabilities from assets_data type: {type(assets_data)}")

        if isinstance(assets_data, dict):
            liabilities = assets_data.get('liabilities', [])
            # logger.debug(f"Liabilities type: {type(liabilities)}, count: {len(liabilities) if isinstance(liabilities, list) else 'N/A'}")
            
            if isinstance(liabilities, list) and liabilities:
                liabilities_elem = SubElement(deal, 'LIABILITIES')

                for idx, liability in enumerate(liabilities, 1):
                    logger.debug(f"Processing liability {idx}: {type(liability)}")

                    liability_elem = SubElement(liabilities_elem, 'LIABILITY')
                    liability_elem.set('SequenceNumber', str(idx))
                    liability_elem.set('xlink:label', f'LIABILITY_{idx}')
                    
                    # Liability detail
                    liability_detail = SubElement(liability_elem, 'LIABILITY_DETAIL')
                    
                    if liability.get('accountNumber'):
                        SubElement(liability_detail, 'LiabilityAccountIdentifier').text = str(liability['accountNumber'])
                    
                    SubElement(liability_detail, 'LiabilityExclusionIndicator').text = str(liability.get('exclude', False)).lower()
                    SubElement(liability_detail, 'LiabilityMonthlyPaymentAmount').text = f"{float(liability.get('monthlyPayment', 0)):.2f}"
                    SubElement(liability_detail, 'LiabilityPaymentIncludesTaxesInsuranceIndicator').text = 'false'
                    SubElement(liability_detail, 'LiabilityPayoffStatusIndicator').text = 'false'
                    
                    # Map liability types
                    liability_type_mapping = {
                        'Credit Card': 'Revolving',
                        'Student Loan': 'Installment',
                        'Auto Loan': 'Installment',
                        'Personal Loan': 'PersonalLoan',
                        'Mortgage': 'Mortgage'
                    }
                    liability_type = liability_type_mapping.get(liability.get('type'), 'Revolving')
                    SubElement(liability_detail, 'LiabilityType').text = liability_type
                    SubElement(liability_detail, 'LiabilityUnpaidBalanceAmount').text = f"{float(liability.get('balance', 0)):.2f}"
                    
                    # Liability holder
                    liability_holder = SubElement(liability_elem, 'LIABILITY_HOLDER')
                    name_elem = SubElement(liability_holder, 'NAME')
                    SubElement(name_elem, 'FullName').text = liability.get('creditorName', '')
            # else:
            #     logger.info("No liabilities to process")

        # else:
        #     logger.warning(f"Assets data is not a dict: {type(assets_data)}")

    except Exception as e:
        logger.error(f"Error in _add_liabilities_section_34: {str(e)}", exc_info=True)
        raise


def _add_loans_section_34(deal, form_data):
    """Add LOANS section in MISMO 3.4 format"""
    loan_property = form_data.get('loan-property', {})
    
    loans = SubElement(deal, 'LOANS')
    loan = SubElement(loans, 'LOAN')
    loan.set('LoanRoleType', 'SubjectLoan')
    loan.set('xlink:label', 'LOAN_1')
    loan.set('SequenceNumber', '1')
    
    # Amortization
    amortization = SubElement(loan, 'AMORTIZATION')
    amortization_rule = SubElement(amortization, 'AMORTIZATION_RULE')
    SubElement(amortization_rule, 'AmortizationType').text = 'Fixed'
    SubElement(amortization_rule, 'LoanAmortizationPeriodCount').text = '360'
    SubElement(amortization_rule, 'LoanAmortizationPeriodType').text = 'Month'
    
    # Document specific data sets
    doc_sets = SubElement(loan, 'DOCUMENT_SPECIFIC_DATA_SETS')
    doc_set = SubElement(doc_sets, 'DOCUMENT_SPECIFIC_DATA_SET')
    doc_set.set('SequenceNumber', '1')
    urla = SubElement(doc_set, 'URLA')
    urla_detail = SubElement(urla, 'URLA_DETAIL')
    SubElement(urla_detail, 'ApplicationTakenMethodType').text = 'Internet'
    
    # Government loan
    SubElement(loan, 'GOVERNMENT_LOAN')
    
    # Loan detail
    loan_detail = SubElement(loan, 'LOAN_DETAIL')
    SubElement(loan_detail, 'BalloonIndicator').text = 'false'
    SubElement(loan_detail, 'BelowMarketSubordinateFinancingIndicator').text = 'false'
    SubElement(loan_detail, 'BuydownTemporarySubsidyFundingIndicator').text = 'false'
    SubElement(loan_detail, 'ConstructionLoanIndicator').text = 'false'
    SubElement(loan_detail, 'ConversionOfContractForDeedIndicator').text = 'false'
    SubElement(loan_detail, 'NegativeAmortizationIndicator').text = 'false'
    SubElement(loan_detail, 'PrepaymentPenaltyIndicator').text = 'false'
    SubElement(loan_detail, 'TotalMortgagedPropertiesCount').text = '0'
    
    # Terms of loan
    terms_of_loan = SubElement(loan, 'TERMS_OF_LOAN')
    loan_amount = float(loan_property.get('loanAmount', 0))
    SubElement(terms_of_loan, 'BaseLoanAmount').text = f"{loan_amount:.2f}"
    SubElement(terms_of_loan, 'LienPriorityType').text = 'FirstLien'
    
    # Map loan purpose
    purpose_mapping = {
        'Purchase': 'Purchase',
        'Refinance': 'Refinance',
        'CashOut': 'CashOutRefinance'
    }
    loan_purpose = purpose_mapping.get(loan_property.get('loanPurpose'), 'Purchase')
    SubElement(terms_of_loan, 'LoanPurposeType').text = loan_purpose
    
    # Map mortgage type
    mortgage_type_mapping = {
        'Conventional': 'Conventional',
        'FHA': 'FHA',
        'VA': 'VA',
        'USDA': 'RHS'
    }
    mortgage_type = mortgage_type_mapping.get(loan_property.get('loanType'), 'Conventional')
    SubElement(terms_of_loan, 'MortgageType').text = mortgage_type
    
    # Note amount (usually same as loan amount unless different)
    note_amount = loan_amount * 0.92  # Example: 8% less for fees, adjust as needed
    SubElement(terms_of_loan, 'NoteAmount').text = f"{note_amount:.2f}"


def _add_parties_section_34(deal, form_data):
    """Add PARTIES section in MISMO 3.4 format"""
    borrower_info = form_data.get('borrower-info', {})
    income_info = form_data.get('income', {})
    demographics = form_data.get('demographics', {})
    declarations = form_data.get('declarations', {})
    military = form_data.get('military-service', {})
    
    parties = SubElement(deal, 'PARTIES')
    
    # Process each borrower from income data
    incomes = income_info.get('incomes', [])
    if not incomes:
        # Fallback to borrower info if no income data
        incomes = [{'identity': 'primary_borrower'}]
    
    party_sequence = 1
    borrower_sequence = 1
    
    for income_record in incomes:
        identity = income_record.get('identity', 'primary_borrower')
        
        # Create party
        party = SubElement(parties, 'PARTY')
        party.set('SequenceNumber', str(party_sequence))
        
        # Individual section
        individual = SubElement(party, 'INDIVIDUAL')
        
        # Contact points
        contact_points = SubElement(individual, 'CONTACT_POINTS')
        
        # Email contact
        if borrower_info.get('email'):
            email_contact = SubElement(contact_points, 'CONTACT_POINT')
            email_contact.set('SequenceNumber', '1')
            email_elem = SubElement(email_contact, 'CONTACT_POINT_EMAIL')
            SubElement(email_elem, 'ContactPointEmailValue').text = borrower_info['email']
        
        # Phone contact
        phone_contact = SubElement(contact_points, 'CONTACT_POINT')
        phone_contact.set('SequenceNumber', '2')
        phone_elem = SubElement(phone_contact, 'CONTACT_POINT_TELEPHONE')
        phone_value = borrower_info.get('cellPhone', borrower_info.get('homePhone', ''))
        SubElement(phone_elem, 'ContactPointTelephoneValue').text = phone_value
        phone_detail = SubElement(phone_contact, 'CONTACT_POINT_DETAIL')
        SubElement(phone_detail, 'ContactPointRoleType').text = 'Mobile'
        
        # Name
        name_elem = SubElement(individual, 'NAME')
        full_name = borrower_info.get('fullName', '')
        SubElement(name_elem, 'FullName').text = full_name
        
        # Parse name
        name_parts = full_name.split(' ') if full_name else []
        if name_parts:
            SubElement(name_elem, 'FirstName').text = name_parts[0]
            if len(name_parts) > 1:
                SubElement(name_elem, 'LastName').text = name_parts[-1]
            if len(name_parts) > 2:
                SubElement(name_elem, 'MiddleName').text = ' '.join(name_parts[1:-1])
        
        # Addresses
        addresses = SubElement(party, 'ADDRESSES')
        address = SubElement(addresses, 'ADDRESS')
        SubElement(address, 'AddressLineText').text = borrower_info.get('address', '')
        SubElement(address, 'AddressType').text = 'Mailing'
        SubElement(address, 'CityName').text = borrower_info.get('city', '')
        SubElement(address, 'CountryCode').text = 'US'
        SubElement(address, 'PostalCode').text = borrower_info.get('zip', '')
        SubElement(address, 'StateCode').text = borrower_info.get('state', '')
        
        # Roles
        roles = SubElement(party, 'ROLES')
        role = SubElement(roles, 'ROLE')
        role.set('SequenceNumber', '1')
        role.set('xlink:label', f'BORROWER_{borrower_sequence}')
        
        # Borrower details
        borrower = SubElement(role, 'BORROWER')
        borrower_detail = SubElement(borrower, 'BORROWER_DETAIL')
        
        if borrower_info.get('dob'):
            SubElement(borrower_detail, 'BorrowerBirthDate').text = borrower_info['dob']
        
        classification = 'Primary' if identity == 'primary_borrower' else 'Secondary'
        SubElement(borrower_detail, 'BorrowerClassificationType').text = classification
        
        SubElement(borrower_detail, 'CommunityPropertyStateResidentIndicator').text = 'false'
        SubElement(borrower_detail, 'DependentCount').text = str(len(borrower_info.get('dependentAges', [])))
        SubElement(borrower_detail, 'MaritalStatusType').text = borrower_info.get('maritalStatus', 'Unmarried')
        SubElement(borrower_detail, 'SelfDeclaredMilitaryServiceIndicator').text = str(military.get('militaryService', False)).lower()
        
        # Current income from employment details
        employment_details = income_record.get('employment_details', [])

        if isinstance(employment_details, list) and employment_details:
            current_employments = [emp for emp in employment_details if emp.get('employment_type') == 'current']
            
            if current_employments:
                current_income = SubElement(borrower, 'CURRENT_INCOME')
                current_income_items = SubElement(current_income, 'CURRENT_INCOME_ITEMS')

                for emp_idx, employment in enumerate(current_employments, 1):
                    
                    income_item = SubElement(current_income_items, 'CURRENT_INCOME_ITEM')
                    income_item.set('SequenceNumber', str(emp_idx))
                    income_item.set('xlink:label', f'CURRENT_INCOME_ITEM_{party_sequence}')
                    
                    income_item_detail = SubElement(income_item, 'CURRENT_INCOME_ITEM_DETAIL')
                    
                    # Calculate total monthly income
                    monthly_total = (
                        float(employment.get('base_salary', 0)) +
                        float(employment.get('overtime', 0)) +
                        float(employment.get('bonus', 0)) +
                        float(employment.get('commission', 0)) +
                        float(employment.get('other_income', 0))
                    )
                    
                    SubElement(income_item_detail, 'CurrentIncomeMonthlyTotalAmount').text = f"{monthly_total:.2f}"
                    SubElement(income_item_detail, 'EmploymentIncomeIndicator').text = 'true'
                    SubElement(income_item_detail, 'IncomeType').text = 'Base'
        # else:
        #     logger.info(f"No employment details or employment_details is not a list: {type(employment_details)}")

            
        # Declarations
        if declarations:
            declaration = SubElement(borrower, 'DECLARATION')
            declaration_detail = SubElement(declaration, 'DECLARATION_DETAIL')
            
            SubElement(declaration_detail, 'BankruptcyIndicator').text = str(declarations.get('bankruptcy', False)).lower()
            SubElement(declaration_detail, 'CitizenshipResidencyType').text = 'USCitizen'  # Default
            SubElement(declaration_detail, 'FHASecondaryResidenceIndicator').text = 'false'
            SubElement(declaration_detail, 'HomeownerPastThreeYearsType').text = 'No'  # Default
            SubElement(declaration_detail, 'IntentToOccupyType').text = 'Yes'  # Default
            SubElement(declaration_detail, 'OutstandingJudgmentsIndicator').text = str(declarations.get('judgments', False)).lower()
            SubElement(declaration_detail, 'PartyToLawsuitIndicator').text = str(declarations.get('lawsuit', False)).lower()
            SubElement(declaration_detail, 'PresentlyDelinquentIndicator').text = str(declarations.get('delinquent', False)).lower()
            SubElement(declaration_detail, 'PriorPropertyDeedInLieuConveyedIndicator').text = 'false'
            SubElement(declaration_detail, 'PriorPropertyForeclosureCompletedIndicator').text = str(declarations.get('foreclosure', False)).lower()
            SubElement(declaration_detail, 'PriorPropertyShortSaleCompletedIndicator').text = 'false'
            SubElement(declaration_detail, 'PropertyProposedCleanEnergyLienIndicator').text = 'false'
            SubElement(declaration_detail, 'UndisclosedBorrowedFundsIndicator').text = str(declarations.get('borrowedDownPayment', False)).lower()
            SubElement(declaration_detail, 'UndisclosedComakerOfNoteIndicator').text = 'false'
            SubElement(declaration_detail, 'UndisclosedCreditApplicationIndicator').text = 'false'
            SubElement(declaration_detail, 'UndisclosedMortgageApplicationIndicator').text = 'false'
        
        # Add employers from employment details
        if employment_details:
            employers = SubElement(borrower, 'EMPLOYERS')
            
            employer_seq = 1
            for employment in employment_details:
                if employment.get('employer_name'):
                    employer = SubElement(employers, 'EMPLOYER')
                    employer.set('SequenceNumber', str(employer_seq))
                    employer.set('xlink:label', f'EMPLOYER_{employer_seq}')
                    
                    # Legal entity
                    legal_entity = SubElement(employer, 'LEGAL_ENTITY')
                    
                    if employment.get('employer_phone'):
                        contacts = SubElement(legal_entity, 'CONTACTS')
                        contact = SubElement(contacts, 'CONTACT')
                        contact_points = SubElement(contact, 'CONTACT_POINTS')
                        contact_point = SubElement(contact_points, 'CONTACT_POINT')
                        contact_point.set('SequenceNumber', '1')
                        contact_telephone = SubElement(contact_point, 'CONTACT_POINT_TELEPHONE')
                        SubElement(contact_telephone, 'ContactPointTelephoneValue').text = employment['employer_phone']
                        contact_detail = SubElement(contact_point, 'CONTACT_POINT_DETAIL')
                        SubElement(contact_detail, 'ContactPointRoleType').text = 'Work'
                    
                    legal_entity_detail = SubElement(legal_entity, 'LEGAL_ENTITY_DETAIL')
                    SubElement(legal_entity_detail, 'FullName').text = employment['employer_name']
                    
                    # Address
                    if employment.get('employer_address'):
                        emp_address = SubElement(employer, 'ADDRESS')
                        SubElement(emp_address, 'AddressLineText').text = employment['employer_address']
                        if employment.get('employer_city'):
                            SubElement(emp_address, 'CityName').text = employment['employer_city']
                        if employment.get('employer_state'):
                            SubElement(emp_address, 'StateCode').text = employment['employer_state']
                        if employment.get('employer_zip'):
                            SubElement(emp_address, 'PostalCode').text = employment['employer_zip']
                        SubElement(emp_address, 'CountryCode').text = 'US'
                    
                    # Employment
                    emp_elem = SubElement(employer, 'EMPLOYMENT')
                    SubElement(emp_elem, 'EmploymentBorrowerSelfEmployedIndicator').text = str(employment.get('self_employed', False)).lower()
                    
                    # Classification type mapping
                    classification_mapping = {
                        'current': 'Primary',
                        'additional': 'Secondary',
                        'previous': 'Secondary'
                    }
                    classification = classification_mapping.get(employment.get('employment_type'), 'Primary')
                    SubElement(emp_elem, 'EmploymentClassificationType').text = classification
                    
                    # Status type mapping
                    status_mapping = {
                        'current': 'Current',
                        'additional': 'Current',
                        'previous': 'Previous'
                    }
                    status = status_mapping.get(employment.get('employment_type'), 'Current')
                    SubElement(emp_elem, 'EmploymentStatusType').text = status
                    
                    if employment.get('start_date'):
                        SubElement(emp_elem, 'EmploymentStartDate').text = employment['start_date']
                    
                    if employment.get('end_date'):
                        SubElement(emp_elem, 'EmploymentEndDate').text = employment['end_date']
                    
                    # Monthly income amount
                    monthly_income = float(employment.get('base_salary', 0)) + float(employment.get('monthly_income', 0))
                    if monthly_income > 0:
                        SubElement(emp_elem, 'EmploymentMonthlyIncomeAmount').text = f"{monthly_income:.2f}"
                    
                    if employment.get('position'):
                        SubElement(emp_elem, 'EmploymentPositionDescription').text = employment['position']
                    
                    # Time in position
                    total_months = (employment.get('years_in_position', 0) * 12) + employment.get('months_in_position', 0)
                    if total_months > 0:
                        SubElement(emp_elem, 'EmploymentTimeInLineOfWorkMonthsCount').text = str(total_months)
                    
                    SubElement(emp_elem, 'SpecialBorrowerEmployerRelationshipIndicator').text = str(employment.get('employed_by_transaction_party', False)).lower()
                    
                    employer_seq += 1
        
        # Role detail
        role_detail = SubElement(role, 'ROLE_DETAIL')
        SubElement(role_detail, 'PartyRoleType').text = 'Borrower'
        
        # Taxpayer identifiers
        if borrower_info.get('ssn'):
            taxpayer_identifiers = SubElement(party, 'TAXPAYER_IDENTIFIERS')
            taxpayer_identifier = SubElement(taxpayer_identifiers, 'TAXPAYER_IDENTIFIER')
            taxpayer_identifier.set('SequenceNumber', '1')
            SubElement(taxpayer_identifier, 'TaxpayerIdentifierType').text = 'SocialSecurityNumber'
            # Remove dashes from SSN for XML
            ssn_clean = borrower_info['ssn'].replace('-', '')
            SubElement(taxpayer_identifier, 'TaxpayerIdentifierValue').text = ssn_clean
        
        party_sequence += 1
        borrower_sequence += 1


def _add_relationships_section_34(deal):
    """Add RELATIONSHIPS section in MISMO 3.4 format"""
    # This section links various elements together
    # Basic implementation - would need to be expanded based on actual data relationships
    relationships = SubElement(deal, 'RELATIONSHIPS')
    
    # Example relationship - would need to be dynamic based on actual data
    relationship = SubElement(relationships, 'RELATIONSHIP')
    relationship.set('SequenceNumber', '1')
    relationship.set('xlink:from', 'CURRENT_INCOME_ITEM_1')
    relationship.set('xlink:to', 'EMPLOYER_1')
    relationship.set('xlink:arcrole', 'urn:fdc:mismo.org:2009:residential/CURRENT_INCOME_ITEM_IsAssociatedWith_EMPLOYER')