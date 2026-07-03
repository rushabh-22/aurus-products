from datetime import datetime
import re

def convert_to_iso_date(date_string):
    """
    Convert various date formats to ISO format (yyyy-mm-dd)
    
    Args:
        date_string (str): Date string in various formats
        
    Returns:
        str: ISO formatted date string (yyyy-mm-dd) or None if invalid
    """
    if not date_string:
        return None
    
    # Clean the string
    date_string = str(date_string).strip()
    
    # Common date formats to try
    formats = [
        '%m/%d/%Y',    # 12/25/2024
        '%m-%d-%Y',    # 12-25-2024
        '%Y-%m-%d',    # 2024-12-25 (already ISO)
        '%d/%m/%Y',    # 25/12/2024
        '%d-%m-%Y',    # 25-12-2024
        '%B %d, %Y',   # December 25, 2024
        '%b %d, %Y',   # Dec 25, 2024
        '%d %B %Y',    # 25 December 2024
        '%d %b %Y',    # 25 Dec 2024
        '%m/%d/%y',    # 12/25/24
        '%m-%d-%y',    # 12-25-24
    ]
    
    for fmt in formats:
        try:
            date_obj = datetime.strptime(date_string, fmt)
            return date_obj.strftime('%Y-%m-%d')  # Return in ISO format
        except ValueError:
            continue
    
    # If no format matches, try to extract with regex for mm/dd/yyyy
    match = re.match(r'(\d{1,2})[/\-](\d{1,2})[/\-](\d{4})', date_string)
    if match:
        month, day, year = match.groups()
        try:
            date_obj = datetime(int(year), int(month), int(day))
            return date_obj.strftime('%Y-%m-%d')
        except ValueError:
            pass
    
    # Try 2-digit year format
    match = re.match(r'(\d{1,2})[/\-](\d{1,2})[/\-](\d{2})', date_string)
    if match:
        month, day, year = match.groups()
        try:
            # Assume years 00-30 are 2000-2030, 31-99 are 1931-1999
            full_year = int(year)
            if full_year <= 30:
                full_year += 2000
            else:
                full_year += 1900
            date_obj = datetime(full_year, int(month), int(day))
            return date_obj.strftime('%Y-%m-%d')
        except ValueError:
            pass
    
    return None  # Return None if no valid date found