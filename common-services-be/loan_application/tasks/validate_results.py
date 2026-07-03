from datetime import datetime
import re

import logging

logger = logging.getLogger('core')

# ERROR_TYPE_CHOICES = [
#     ('validation', 'Validation Error'),
#     ('constraint', 'Constraint Violation'),
#     ('format', 'Format Error'), # data type as per schema is not matching
#     ('missing_data', 'Missing Data'), # required field as per schema is missing or empty in result
#     ('invalid_value', 'Invalid Value'), # not found in schema.
#     ('other', 'Other Error'),
# ]

def validate_results(result, schema):
    """
    Validates the result against the provided schema.
    
    Parameters:
    - result (dict): The result data to validate
    - schema (dict): The schema to validate against
    
    Returns:
    - dict: The validated and cleaned result
    - list: Any validation errors encountered
    """
    validation_errors = []
    
    # Helper function to validate a value against a type
    def validate_value_type(value, expected_type, field_path):
        if value is None:
            return True, value  # Skip type validation for null values
            
        if expected_type == 'string':
            if not isinstance(value, str):
                validation_errors.append({
                    'type': 'format',
                    'data': f"Field '{field_path}' should be a string, got {type(value).__name__}"
                })
                return False, str(value) if value is not None else None
            return True, value
            
        elif expected_type == 'date':
            if not isinstance(value, str):
                validation_errors.append({
                    'type': 'format',
                    'data': f"Field '{field_path}' should be a date string, got {type(value).__name__}"
                })
                return False, None
                
            standardized = _standardize_date(value)
            if standardized:
                return True, standardized
            # else:
            #     validation_errors.append({
            #         'type': 'format',
            #         'data': f"Field '{field_path}' has invalid date format: {value}"
            #     })
            #     return False, value
                
        elif expected_type == 'float' or expected_type == 'number' or expected_type == 'money':
            # Handle empty strings as null for optional fields
            if isinstance(value, str) and value.strip() == '':
                return True, None
            
            try:
                # If it's already a float or int, return it as is
                if isinstance(value, (float, int)):
                    return True, float(value)
                
                # Handle money strings with currency symbols
                if expected_type == 'money' and isinstance(value, str):
                    # Strip currency symbols and whitespace, keep only digits, decimal points, commas, and signs
                    cleaned_value = re.sub(r'[^\d.,\-+]', '', value.strip())
                    
                    # Handle different decimal separators (. and ,)
                    if ',' in cleaned_value and '.' in cleaned_value:
                        # Both present - assume last one is decimal separator
                        if cleaned_value.rfind(',') > cleaned_value.rfind('.'):
                            # Comma is decimal separator
                            cleaned_value = cleaned_value.replace('.', '').replace(',', '.')
                        else:
                            # Period is decimal separator
                            cleaned_value = cleaned_value.replace(',', '')
                    elif ',' in cleaned_value:
                        # Only comma - check if it's decimal or thousands separator
                        comma_parts = cleaned_value.split(',')
                        if len(comma_parts) == 2 and len(comma_parts[1]) <= 2:
                            # Decimal separator (e.g., "1,50")
                            cleaned_value = cleaned_value.replace(',', '.')
                        else:
                            # Thousands separator (e.g., "1,000")
                            cleaned_value = cleaned_value.replace(',', '')
                    
                    return True, float(cleaned_value)
                
                # For non-money fields, try direct conversion
                return True, float(value)
                
            except (ValueError, TypeError):
                validation_errors.append({
                    'type': 'format',
                    'data': f"Field '{field_path}' should be a number, got: {value}"
                })
                return False, None
                
        elif expected_type == 'integer':
            try:
                # If it's already an int, return it as is
                if isinstance(value, int):
                    return True, value
                # If it's a float, convert to int
                elif isinstance(value, float):
                    return True, int(value)
                # Otherwise try to convert it
                return True, int(value)
            except (ValueError, TypeError):
                validation_errors.append({
                    'type': 'format',
                    'data': f"Field '{field_path}' should be an integer, got: {value}"
                })
                return False, 0
                
        elif expected_type == 'boolean':
            if isinstance(value, bool):
                return True, value
            # Try to convert string to bool
            if isinstance(value, str):
                if value.lower() in ('true', 'yes', '1', 't', 'y'):
                    return True, True
                elif value.lower() in ('false', 'no', '0', 'f', 'n', ''):
                    return True, False
            # If it's None or any other value
            validation_errors.append({
                'type': 'format',
                'data': f"Field '{field_path}' should be a boolean, got: {value}"
            })
            return False, False
            
        elif expected_type == 'object':
            if not isinstance(value, dict):
                validation_errors.append({
                    'type': 'format',
                    'data': f"Field '{field_path}' should be an object, got {type(value).__name__}"
                })
                return False, {}
            return True, value
            
        elif expected_type == 'list':
            if not isinstance(value, list):
                validation_errors.append({
                    'type': 'format',
                    'data': f"Field '{field_path}' should be a list, got {type(value).__name__}"
                })
                return False, []
            return True, value
            
        # Default case
        return True, value
    
    # Helper function to validate a list against its schema
    def validate_list(items, item_schema, field_path):
        if not items:
            return []
            
        validated_items = []
        
        for i, item in enumerate(items):
            item_path = f"{field_path}[{i}]"
            
            if item_schema.get('type') == 'object':
                validated_item = validate_object(item, item_schema, item_path)
                validated_items.append(validated_item)
            else:
                # For simple types
                is_valid, validated_value = validate_value_type(
                    item, 
                    item_schema.get('type', 'string'),
                    item_path
                )
                validated_items.append(validated_value)
                
        return validated_items
    
    # Helper function to validate a single object against its schema
    def validate_object(obj, obj_schema, path=""):
        # Initialize an empty object if None is provided
        validated_obj = {} if obj is None else obj.copy()
        
        # Get field definitions from the schema
        schema_fields = {field['name']: field for field in obj_schema.get('fields', [])}
        
        # Process all schema fields - add missing fields and check required constraints
        for field_name, field_info in schema_fields.items():
            field_type = field_info.get('type')
            is_required = field_info.get('required', False)
            display_name = field_info.get('display')
            full_field_path = f"{path}.{display_name}" if path else display_name
            
            # Check if field is missing and add it with null value
            if field_name not in validated_obj:
                if field_type == 'list':
                    validated_obj[field_name] = []
                else:
                    validated_obj[field_name] = None
                
                # Add validation error if it's a required field
                if is_required:
                    validation_errors.append({
                        'type': 'missing_data',
                        'data': f"Required field '{full_field_path}' is missing from the result"
                    })
        
        # Process all result fields - remove fields not in schema
        keys_to_remove = []
        for key in list(validated_obj.keys()):
            full_field_path = f"{path}.{key}" if path else key
            
            if key not in schema_fields:
                keys_to_remove.append(key)
                logger.warning(f"Field '{full_field_path}' found in result but not defined in schema")
                # validation_errors.append({
                #     'type': 'invalid_value',
                #     'data': f"Field '{full_field_path}' found in result but not defined in schema"
                # })
        
        # Remove fields not in the schema
        for key in keys_to_remove:
            validated_obj.pop(key)
        
        # Validate data types and values
        for field_name, field_info in schema_fields.items():
            field_type = field_info.get('type')
            is_required = field_info.get('required', False)
            value = validated_obj.get(field_name)
            display_name = field_info.get('display', field_name)
            full_field_path = f"{path}.{display_name}" if path else display_name
            
            # Check if required field is empty but present (we already handled missing fields)
            if is_required and field_name in obj and (value is None or value == "" or (field_type == 'list' and not value)):
                validation_errors.append({
                    'type': 'missing_data',
                    'data': f"Required field '{full_field_path}' is empty"
                })
            
            # Skip type validation for null values
            if value is None:
                continue
            
            # Handle different types of validation
            if field_type == 'object' and 'fields' in field_info:
                # Recursively validate nested object
                validated_obj[field_name] = validate_object(value, field_info, full_field_path)
                
            elif field_type == 'list':
                # Validate list items
                if 'item_schema' in field_info:
                    validated_obj[field_name] = validate_list(
                        value,
                        field_info['item_schema'],
                        full_field_path
                    )
                else:
                    # If no item_schema specified, just validate it's a list
                    is_valid, validated_value = validate_value_type(value, 'list', full_field_path)
                    validated_obj[field_name] = validated_value
            else:
                # Validate simple types
                is_valid, validated_value = validate_value_type(value, field_type, full_field_path)
                validated_obj[field_name] = validated_value
        
        return validated_obj
    
    # Start validation from the root object
    validated_result = validate_object(result, schema)
    
    return validated_result, validation_errors

# Helper function to validate dates in various formats
def _standardize_date(date_str):
    if not isinstance(date_str, str):
        return None
        
    # List of date formats to try
    date_formats = [
        '%m/%d/%Y',       # 09/23/1959
        '%m-%d-%Y',       # 09-23-1959
        '%d/%m/%Y',       # 23/09/1959
        '%d-%m-%Y',       # 23-09-1959
        '%d %b %Y',       # 18 Oct 1978
        '%d %B %Y',       # 18 October 1978
        '%b %d %Y',       # Oct 18 1978
        '%B %d %Y',       # October 18 1978
        '%Y%m%d',         # 19590923
        '%m/%d',          # 10/05 (for bank statement dates without year)
    ]
    
    # Try each format
    for fmt in date_formats:
        try:
            parsed_date = datetime.strptime(date_str, fmt)
            # If it's a short date like 10/05, assume current year
            if fmt == '%m/%d':
                current_year = datetime.now().year
                return f"{current_year}-{parsed_date.month:02d}-{parsed_date.day:02d}"
            return parsed_date.strftime('%Y-%m-%d')  # Return in ISO format
        except ValueError:
            continue
            
    # Special case for MRZ date formats (YYMMDD)
    if re.match(r'^\d{6}$', date_str):
        try:
            # Parse as YYMMDD
            yy = int(date_str[0:2])
            mm = int(date_str[2:4])
            dd = int(date_str[4:6])
            
            # Basic validation
            if 1 <= mm <= 12 and 1 <= dd <= 31:
                # Determine century (19xx or 20xx)
                current_year = datetime.now().year
                century = 1900 if yy > current_year % 100 else 2000
                year = century + yy
                
                # Create ISO format string
                return f"{year:04d}-{mm:02d}-{dd:02d}"
        except:
            pass
            
    return None