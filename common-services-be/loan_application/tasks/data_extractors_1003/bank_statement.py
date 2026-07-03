from typing import Dict, Any
from ..utils.name_compare import shorten_name
from .anomaly_detect import detect_anomalies

import logging

logger = logging.getLogger('loan_application')

def bankstatement_identity_extractor(data: Dict[str, Any]) -> str:
    """
    Extracts identity information from bank statement data.
    Args:
        data (dict): Dictionary containing extracted bank statement data
    Returns:
        str: The account holder name if found, empty string otherwise
    """
    
    # Extract the bank account holder name
    bank_full_name = data.get('AccountHolderName')
    
    # If no name found in bank statement, return empty string
    if not bank_full_name:
        return ""
    
    # Return the name, stripped and title-cased
    return bank_full_name.strip().title()

def _map_account_type(extracted_type):
    """
    Map extracted account type to valid form values.
    
    Args:
        extracted_type (str): Account type from extracted data
        
    Returns:
        str: Mapped account type or None if no valid mapping found
    """
    # Normalize the input
    if not extracted_type:
        return None
    
    extracted_lower = extracted_type.lower().strip()
    
    # Define mapping rules
    # TODO: Add liabilities mappings also
    type_mappings = {
        'checking': 'Checking',
        'savings': 'Savings',
        'money market': 'Money Market',
        'cd': 'Certificate of Deposit',
        'certificate of deposit': 'Certificate of Deposit',
        'mutual fund': 'Mutual Fund',
        'stocks': 'Stocks',
        'stock': 'Stocks',
        'stock options': 'Stock Options',
        'bonds': 'Bonds',
        'bond': 'Bonds',
        '401k': 'Retirement (e.g., 401k, IRA)',
        'ira': 'Retirement (e.g., 401k, IRA)',
        'retirement': 'Retirement (e.g., 401k, IRA)',
        'bridge loan': 'Bridge Loan Proceeds',
        'trust': 'Trust Account',
        'life insurance': 'Cash Value of Life Insurance',
        'cash value': 'Cash Value of Life Insurance'
    }
    
    # Try exact match first
    if extracted_lower in type_mappings:
        return type_mappings[extracted_lower]
    
    # Try partial matching
    for key, value in type_mappings.items():
        if key in extracted_lower:
            return value
    
    # Default to checking if no match found
    return 'Checking'

def bank_statement_data_extractor(data: Dict[str, Any]) -> Dict[str, Any]:
    """
    Extract loan data from bank statement document. Logic to skip processing
    accounts if the statement is too old or has invalid date formats is commented out.
    
    Args:
        data (dict): Dictionary containing extracted bank statement data
        
    Returns:
        dict: Loan data extracted from the bank statement
    """
    values = {}
    validation_errors = []
    
    # Check for accounts first, if no accounts add as an error.
    accounts = data.get('Accounts', [])
    if not accounts:
        validation_errors.append("No accounts found in the bank statement")
        # values['validation_error'] = validation_errors
        # return values

    large_deposits_detected, stale_statement_detected = detect_anomalies(data)

    if large_deposits_detected:
        validation_errors.append('DoKrunch detected large deposits in the bank statement')

    if stale_statement_detected:
        validation_errors.append('DoKrunch detected a stale bank statement')

    # Handle address extraction - add if present
    if data.get('AccountHolderAddress'):
        values['Address'] = data['AccountHolderAddress']

    # Add parsed address fields if present
    address_fields = ['unit', 'address', 'city', 'state', 'country', 'zip']
    for field in address_fields:
        if field in data and data[field]:
            values[field] = data[field]

    # Process bank accounts and validate deposits in single loop
    bank_accounts = []
    start_date = data.get('StatementStartDate')
    end_date = data.get('StatementEndDate')
    
    for account in accounts:
        ending_balance = account.get('EndingBalance')
        
        # Process account for output
        account_number = account.get('AccountNumber')
        # if not account_number:
        #     continue
        
        # Create new account object
        new_account = {
            'name': shorten_name(data.get('AccountHolderName', '')),
            'type': _map_account_type(account.get('AccountType', '')),
            'institution': data.get('BankName', ''),
            'number': account_number,
            'value': ending_balance or 0,
            'start': start_date,
            'end': end_date
        }
        
        bank_accounts.append(new_account)
    
    # Add bank accounts to output if any were found
    if bank_accounts:
        values['bankAccounts'] = bank_accounts
    
    # Add validation errors at the end always
    if validation_errors:
        values['validation_errors'] = validation_errors

    return values