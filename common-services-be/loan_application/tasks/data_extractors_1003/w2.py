from typing import Dict, Any

def w2_identity_extractor(data: Dict[str, Any]) -> str:
    """
    Extracts identity information from W2 data.
    Args:
        data (dict): Dictionary containing extracted W2 data
    Returns:
        str: The employee name if found, empty string otherwise
    """
    
    # Extract employee name if present
    employee = data.get('Employee', {})
    w2_full_name = employee.get('Name')
    
    # If no name found in W2, return empty string
    if not w2_full_name:
        return ""
    
    # Return the name, stripped and title-cased
    return w2_full_name.strip().title()

def w2_data_extractor(data: Dict[str, Any]) -> Dict[str, Any]:
    """
    Extract and map W-2 tax document data to form fields.
    
    Args:
        data (dict): Dictionary containing extracted W-2 data
        
    Returns:
        dict: Mapped data ready for form field assignment
    """
    values = {}

    employee = data.get('Employee', {})
    
    # Add SSN
    if employee.get('SocialSecurityNumber'):
        values['ssn'] = employee['SocialSecurityNumber']
    
    # Parse and add employee address fields
    if employee.get('Address'):
        values['Address'] = employee['Address']
        
    # Add parsed address fields if present in Employee object
    address_fields = ['unit', 'address', 'city', 'state', 'country', 'zip']
    for field in address_fields:
        if field in employee and employee[field]:
            values[field] = employee[field]
    
    # Add employer information
    # employer = data.get('Employer', {})
    # if employer.get('Name'):
    #     values['currentEmployerName'] = employer['Name']
        
    #     for parsed_field, form_field in employer_address_mapping.items():
    #         if employer_parsed_address.get(parsed_field):
    #             values[form_field] = employer_parsed_address[parsed_field]
    
    # Add income information - use wages as base salary
    # if data.get('WagesTipsAndOtherCompensation'):
    #     values['currentBaseSalary'] = data['WagesTipsAndOtherCompensation']
    
    # Add additional compensation components
    # if data.get('SocialSecurityTips'):
    #     values['currentOtherIncome'] = data['SocialSecurityTips']
    # elif data.get('AllocatedTips'):
    #     values['currentOtherIncome'] = data['AllocatedTips']
    
    # Calculate total compensation including tips
    # total_compensation = _calculate_total_compensation(data)
    # if total_compensation and total_compensation != values.get('currentBaseSalary'):
    #     # If total is different from base salary, store difference as other income
    #     base_salary = values.get('currentBaseSalary', 0)
    #     values['currentOtherIncome'] = total_compensation - base_salary
    
    # Set employment status
    # values['currentEmployment'] = True
    # values['currentSelfEmployed'] = False
    
    # Handle statutory employee status
    # if data.get('IsStatutoryEmployee'):
    #     values['currentSelfEmployed'] = True
    
    return values

# def _calculate_total_compensation(data):
#     """
#     Calculate total compensation from W-2 data.
    
#     Args:
#         data (dict): W-2 data
        
#     Returns:
#         float: Total compensation amount
#     """
#     total = 0
    
#     # Base wages and compensation
#     wages = data.get('WagesTipsAndOtherCompensation', 0)
#     total += wages if wages else 0
    
#     # Add tips if not already included in wages
#     social_security_tips = data.get('SocialSecurityTips', 0)
#     allocated_tips = data.get('AllocatedTips', 0)
    
#     # Use the larger of the two tip amounts (they shouldn't both be present)
#     tips = max(social_security_tips or 0, allocated_tips or 0)
    
#     # Only add tips if they're substantial (tips might already be included in wages)
#     if tips > 0:
#         total += tips
    
#     # Add dependent care benefits if they represent additional compensation
#     dependent_care = data.get('DependentCareBenefits', 0)
#     if dependent_care:
#         total += dependent_care
    
#     return total if total > 0 else None