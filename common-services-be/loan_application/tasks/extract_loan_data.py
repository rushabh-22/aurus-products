from typing import Dict, Any
from .data_extractors_1003.passport import passport_data_extractor
from .data_extractors_1003.drivers_license import drivers_license_data_extractor
from .data_extractors_1003.bank_statement import bank_statement_data_extractor
from .data_extractors_1003.w2 import w2_data_extractor
from .data_extractors_1003.paystub import paystub_data_extractor
from .data_extractors_1003.invoice import invoice_data_extractor
from .data_extractors_1003.loan_mortgage_statements_extractor import (
    loan_mortgage_data_extractor,
    mortgage_identity_extractor,
)
import logging

logger = logging.getLogger('loan_application')

# Document type to extractor function mapping
EXTRACTOR_MAP = {
    'passport': passport_data_extractor,
    'drivers_license': drivers_license_data_extractor,
    'bank_statement': bank_statement_data_extractor,
    'paystub': paystub_data_extractor,
    'invoice': invoice_data_extractor,
    'us_tax_form_w-2': w2_data_extractor,
    'us_tax_form_w_2': w2_data_extractor,
    'loan_mortage_statements': loan_mortgage_data_extractor,  # matches normalized doc type
    'loan_mortgage_statement': loan_mortgage_data_extractor,  # alias with proper spelling/singular
}

def extract_loan_data(result: Dict[str, Any], doc_type_normalized: str, identity) -> Dict[str, Any]:
    """
    This function extracts relevant loan data from the processed document result.
    It uses specific extractors based on the document type.
    It returns the loan data with identity information.
    
    Args:
        result (dict): The extracted data from the document.
        doc_type_normalized (str): The type of document processed (e.g., 'passport', 'driver_license', etc.).
        identity (Identity): The Identity model instance this document is associated with
        
    Returns:
        loan_data (dict): Extracted loan data with identity information.
    """

    # Get the appropriate extractor function
    extractor_func = EXTRACTOR_MAP.get(doc_type_normalized)
    print("doc",doc_type_normalized)

    if not extractor_func:
        logger.warning(f"No extractor function found for document type: {doc_type_normalized}")
        return {}

    # Extract data (pass read-only form_data)
    ext_data = extractor_func(result)
    # Preserve parsed addresses from doc service so downstream normalization can use them
    if isinstance(ext_data, dict) and isinstance(result, dict) and 'parsed_addresses' in result:
        ext_data['parsed_addresses'] = result.get('parsed_addresses')
    # Add identity information - now using the Identity model
    ext_data['identity_id'] = identity.id  # Use the Identity model ID
    ext_data['identity'] = identity.role   # Keep role for backward compatibility

    return ext_data
