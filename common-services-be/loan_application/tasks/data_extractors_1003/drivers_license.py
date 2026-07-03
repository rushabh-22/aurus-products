from typing import Dict, Any
from ..utils.parse_date import convert_to_iso_date

def drivers_license_identity_extractor(data: Dict[str, Any]) -> str:
    """
    Extracts identity information from driver's license data
    Args:
        data (dict): Dictionary containing extracted driver's license data
        
    Returns:
        str: The driver's license holder name if found, empty string otherwise
    """
    
    # Extract the driver's license name
    dl_full_name = ''
    if data.get('FirstName') and data.get('LastName'):
        dl_full_name = f"{data['FirstName']} {data['LastName']}"
    elif data.get('FullName'):
        dl_full_name = data['FullName']
    
    # If no name found in driver's license, return empty string
    if not dl_full_name:
        return ""
    
    # Return the name, stripped and title-cased
    return dl_full_name.strip().title()

def drivers_license_data_extractor(data: Dict[str, Any]) -> Dict[str, Any]:
    """
    Extract relevant values from driver's license data.
    
    Args:
        data (dict): Dictionary containing extracted driver's license data
        
    Returns:
        dict: Dictionary of extracted values from the driver's license
    """
    
    extracted_data = {}
    
    # Add DOB if present
    dob = data.get('DateOfBirth')
    if dob:
        iso_dob = convert_to_iso_date(dob)
        if iso_dob:
            extracted_data['dob'] = iso_dob
    
    # Add sex if present
    sex = data.get('Sex')
    if sex:
        extracted_data['sex'] = sex

    # Add original Address field if present
    address = data.get('Address')
    if address:
        extracted_data['Address'] = address
    
    # Add parsed address fields if present
    address_fields = ['unit', 'address', 'city', 'state', 'country', 'zip']
    for field in address_fields:
        if field in data and data[field]:
            extracted_data[field] = data[field]
    
    return extracted_data