import re

def extract_field_values(fields, handle_special_fields=True):
    """
    Recursively extracts values from document fields into a JSON-serializable format.
    
    Args:
        fields (dict): The fields dictionary from Azure Document Intelligence API
        handle_special_fields (bool): Whether to apply special handling for known complex fields
        
    Returns:
        dict: A JSON-serializable dictionary with extracted values
    """
    if not fields:
        return {}
    
    result = {}
    
    for field_name, field_data in fields.items():
        # Skip if field_data is None
        if field_data is None:
            continue
        
        field_type = field_data.get("type")
        # Use match-case instead of multiple if-else statements
        match field_type:
            case "string":
                result[field_name] = field_data.get("valueString", "")
            
            case "number":
                result[field_name] = field_data.get("valueNumber", 0)
            
            case "date":
                result[field_name] = field_data.get("content", "")
            
            case "address" if handle_special_fields:
                result[field_name] = field_data.get("content", "")
                # Handle address objects specially
                # address_value = field_data.get("valueAddress", {})
                # if address_value:
                #     result[field_name] = {
                #         "houseNumber": address_value.get("houseNumber", ""),
                #         "road": address_value.get("road", ""),
                #         "postalCode": address_value.get("postalCode", ""),
                #         "city": address_value.get("city", ""),
                #         "countryRegion": address_value.get("countryRegion", ""),
                #         "streetAddress": address_value.get("streetAddress", "")
                #     }
                # else:
                #     result[field_name] = {}

            case 'phoneNumber':
                result[field_name] = field_data.get("content", "")
            case "array":
                # Process arrays recursively
                array_values = field_data.get("valueArray", [])
                result[field_name] = []
                
                for item in array_values:
                    if item.get("type") == "object":
                        # Recursively process nested objects
                        item_value = extract_field_values(
                            item.get("valueObject", {}), 
                            handle_special_fields
                        )
                        result[field_name].append(item_value)
                    elif item.get("type") == "phoneNumber":
                        result[field_name].append(item.get("content", ""))
                    else:
                        # Handle primitive array items
                        result[field_name].append(item)
            
            case "object":
                # Process objects recursively
                object_value = field_data.get("valueObject", {})
                result[field_name] = extract_field_values(
                    object_value, 
                    handle_special_fields
                )
            
            case _:
                # Fallback for other types or when no specific handling is available
                if "content" in field_data:
                    result[field_name] = field_data.get("content")
                elif "valueString" in field_data:
                    result[field_name] = field_data.get("valueString")
                else:
                    # Try to extract any value that might be present
                    for key in field_data:
                        if key.startswith("value"):
                            result[field_name] = field_data.get(key)
                            break
    
    return result

def extract_key_value_pairs(doc_data):
    """
    Extract key-value pairs from Azure Form Recognizer output.
    Args:
        doc_data (list): List of dictionaries from Azure Form Recognizer
    Returns:
        dict: Dictionary containing key-value pairs with content and confidence
    """
    result = {}
    
    for item in doc_data:
        # Check if the item has both key and value
        if 'key' in item and 'value' in item:
            # Extract key content
            key_content = item['key'].get('content', '').strip()
            
            # Extract value content
            value_content = item['value'].get('content', '').strip()

            # Extract confidence
            confidence = item.get('confidence', 0.0)
            
            # Skip items where key or value is empty
            if key_content and value_content:
                # Clean up the key (remove special characters, normalize)
                processed_key = clean_field_name(key_content)
                display_name = create_display_name(processed_key)
                
                # Handle special value markers
                if value_content in [':selected:', ':unselected:']:
                    # For checkbox-like fields, convert to boolean
                    processed_value = value_content == ':selected:'
                else:
                    # For regular text fields
                    processed_value = value_content

                # Store value with confidence
                result[processed_key] = {
                    'value': processed_value,
                    'display': display_name,
                    'confidence': confidence
                }
    
    return result


def clean_field_name(field_name):
    """
    Clean and normalize field names to make them more usable as dictionary keys.
    
    Args:
        field_name (str): Raw field name from the form
        
    Returns:
        str: Cleaned field name
    """
    
    # Remove parentheses and their contents
    field_name = re.sub(r'\([^)]*\)', '', field_name)
    
    # Remove special characters and extra spaces
    field_name = re.sub(r'[^\w\s]', '', field_name)
    
    # Convert to title case and remove spaces
    field_name = ''.join(word.capitalize() for word in field_name.split())
    
    return field_name

def create_display_name(field_name):
    """
    Convert cleaned field names to human-readable display names.
    
    Args:
        field_name (str): Cleaned field name (PascalCase)
        
    Returns:
        str: Human-readable display name
    """
    import re
    
    # Insert spaces before capital letters (except the first one)
    spaced = re.sub(r'(?<!^)(?=[A-Z])', ' ', field_name)
    
    # Handle numbers - add space before numbers that follow letters
    spaced = re.sub(r'([a-zA-Z])(\d)', r'\1 \2', spaced)
    
    # Handle special cases and common abbreviations
    replacements = {
        'Tin': 'TIN',
        'Fatca': 'FATCA',
        'Omb': 'OMB',
        'Api': 'API',
        'Ssn': 'SSN',
        'Ein': 'EIN',
        'Irs': 'IRS',
        'Id': 'ID',
        'Url': 'URL',
        'Fax': 'FAX',
        'Po Box': 'P.O. Box',
        'Zip': 'ZIP',
        'Dob': 'Date of Birth',
        'Doi': 'Date of Issue',
        'Doe': 'Date of Expiration',
        'Vs': 'vs.',
        'Llc': 'LLC',
        'Inc': 'Inc.',
        'Corp': 'Corp.',
        'Ltd': 'Ltd.',
        'Co': 'Co.',
    }
    
    # Apply replacements (case-sensitive for whole words)
    for old, new in replacements.items():
        spaced = re.sub(r'\b' + old + r'\b', new, spaced)
    
    return spaced