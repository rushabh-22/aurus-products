from typing import Dict, Any

def invoice_identity_extractor(data: Dict[str, Any]) -> str:
    """
    Extracts identity information from invoice data.
    Args:
        data (dict): Dictionary containing extracted invoice data
    Returns:
        str: The invoice customer name if found, empty string otherwise
    """
    
    # Extract the invoice customer name
    invoice_full_name = data.get('CustomerName')
    
    # If no name found in invoice, return empty string
    if not invoice_full_name:
        return ""
    
    # Return the name, stripped and title-cased
    return invoice_full_name.strip().title()

def invoice_data_extractor(data: Dict[str, Any]) -> Dict[str, Any]:
    """
    Extract and map invoice data to form fields.
    
    Args:
        data (dict): Dictionary containing extracted invoice data
        
    Returns:
        dict: Mapped data ready for form field assignment
    """
    values = {}
    
    # Map customer address - try different address sources
    customer_address = data.get('CustomerAddress') or data.get('BillingAddress') or data.get('ServiceAddress')
    
    if customer_address:
        values['address'] = customer_address
    
    return values

# def _is_self_employment_context(data):
#     """
#     Determine if the invoice represents self-employment income.
    
#     Args:
#         data (dict): Invoice data
        
#     Returns:
#         bool: True if this appears to be self-employment income
#     """
#     # Simple heuristics to detect self-employment
#     customer_name = data.get('CustomerName', '').strip().lower()
#     vendor_name = data.get('VendorName', '').strip().lower()
    
#     # Check if customer and vendor names are similar (indicating freelance/consulting work)
#     if customer_name and vendor_name:
#         # Simple similarity check - could be enhanced
#         if customer_name in vendor_name or vendor_name in customer_name:
#             return True
    
#     # Check for business-related keywords in descriptions
#     items = data.get('Items', [])
#     business_keywords = [
#         'consulting', 'freelance', 'service', 'professional', 
#         'design', 'development', 'marketing', 'training'
#     ]
    
#     for item in items:
#         description = item.get('Description', '').lower()
#         if any(keyword in description for keyword in business_keywords):
#             return True
    
#     return False

# def _calculate_monthly_business_income(data):
#     """
#     Calculate monthly business income from invoice data.
    
#     Args:
#         data (dict): Invoice data
        
#     Returns:
#         float: Estimated monthly business income
#     """
#     try:
#         invoice_total = data.get('InvoiceTotal')
#         if not invoice_total:
#             return None
        
#         # For self-employment income, we might need to estimate monthly income
#         # This is a simplified approach - in practice, you'd want multiple invoices
#         # to calculate a proper average
        
#         service_start = data.get('ServiceStartDate')
#         service_end = data.get('ServiceEndDate')
        
#         if service_start and service_end:
#             # Calculate income per month based on service period
#             from datetime import datetime
            
#             # Parse dates
#             for fmt in ('%Y-%m-%d', '%m/%d/%Y', '%m-%d-%Y'):
#                 try:
#                     if isinstance(service_start, str):
#                         start_obj = datetime.strptime(service_start, fmt)
#                     else:
#                         start_obj = service_start
                        
#                     if isinstance(service_end, str):
#                         end_obj = datetime.strptime(service_end, fmt)
#                     else:
#                         end_obj = service_end
#                     break
#                 except ValueError:
#                     continue
#             else:
#                 # If date parsing fails, return the invoice total as monthly income
#                 return invoice_total
            
#             # Calculate months in service period
#             months_diff = (end_obj.year - start_obj.year) * 12 + (end_obj.month - start_obj.month)
#             if months_diff == 0:
#                 months_diff = 1  # Minimum one month
            
#             monthly_income = invoice_total / months_diff
#             return round(monthly_income, 2)
        
#         else:
#             # If no service period, assume this is one month's income
#             return invoice_total
            
#     except Exception:
#         return None
