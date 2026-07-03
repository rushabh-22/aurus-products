from typing import Dict, Any
from ..utils.parse_date import convert_to_iso_date

def passport_identity_extractor(data: Dict[str, Any]) -> str:
    """
    Extracts identity information from passport data.
    Args:
        data (dict): Dictionary containing extracted passport data
    Returns:
        str: The passport holder name if found, empty string otherwise
    """
    
    # Extract the passport name
    passport_full_name = ''
    if data.get('FirstName') and data.get('LastName'):
        passport_full_name = f"{data['FirstName']} {data['LastName']}"
    elif data.get('FullName'):
        passport_full_name = data['FullName']
    
    # If no name found in passport, return empty string
    if not passport_full_name:
        return ""
    
    # Return the name, stripped and title-cased
    return passport_full_name.strip().title()

def _get_passport_citizenship_category(data):
        """
        Determine citizenship category from passport data.
        
        Returns:
            str: One of 'U.S. Citizen', 'Permanent Resident Alien', 'Non-Permanent Resident Alien', or None
        """
        # Get citizenship/nationality from either field
        citizenship = data.get('Nationality') or data.get('CountryRegion')
        
        if not citizenship:
            return None
            
        citizenship_lower = citizenship.lower().strip()
        
        # US citizenship indicators
        us_indicators = [
            'us', 'usa', 'united states', 'united states of america', 
            'american', 'us citizen', 'usa citizen'
        ]
        
        # Check if it's US citizenship
        if any(indicator in citizenship_lower for indicator in us_indicators):
            return 'U.S. Citizen'
        
        # Permanent resident indicators (if passport explicitly mentions this)
        permanent_resident_indicators = [
            'permanent resident', 'green card', 'lawful permanent resident',
            'lpr', 'permanent resident alien'
        ]
        
        if any(indicator in citizenship_lower for indicator in permanent_resident_indicators):
            return 'Permanent Resident Alien'
        
        # All other nationalities/countries default to Non-Permanent Resident Alien
        return 'Non-Permanent Resident Alien'

def passport_data_extractor(data: Dict[str, Any]) -> Dict[str, Any]:
    """
    Extract and map passport data to form fields.
    
    Args:
        data (dict): Dictionary containing extracted passport data
        
    Returns:
        dict: Mapped data ready for form field assignment
    """
    values = {}
    
    # Add sex
    sex = data.get('Sex')
    if sex:
        values['sex'] = sex
    
    # Add date of birth
    dob = data.get('DateOfBirth')
    if dob:
        iso_dob = convert_to_iso_date(dob)
        if iso_dob:
            values['dob'] = iso_dob
    
    # Add citizenship
    passport_citizenship_category = _get_passport_citizenship_category(data)
    if passport_citizenship_category:
        values['citizenship'] = passport_citizenship_category

    return values