from typing import Dict, Any, Optional
import json
from datetime import datetime, timedelta
from django.utils import timezone
from ..utils.parse_date import convert_to_iso_date
from loan_application.utils.address_parser import parse_employer_address

def paystub_identity_extractor(data: Dict[str, Any]) -> str:
    """
    Extracts identity information from paystub data.
    Args:
        data (dict): Dictionary containing extracted paystub data
    Returns:
        str: The employee name if found, empty string otherwise
    """
    
    # Extract employee name if present
    employee_name = data.get('EmployeeName')
    
    # If no name found in paystub, return empty string
    if not employee_name:
        return ""
    
    # Return the name, stripped and title-cased
    return employee_name.strip().title()

def paystub_data_extractor(data: Dict[str, Any]) -> Dict[str, Any]:
    """
    Extract and map paystub data.
    
    Args:
        data (dict): Dictionary containing extracted paystub data
        
    Returns:
        dict: Mapped data ready for the new income tables
    """
    values = {}
    validation_errors = []
    parsed_addresses = data.get('parsed_addresses') if isinstance(data.get('parsed_addresses'), dict) else {}

    def _normalize_parsed_address(raw):
        if not raw:
            return None
        if isinstance(raw, str):
            try:
                raw = json.loads(raw)
            except Exception:
                return None
        if not isinstance(raw, dict):
            return None
        return {
            'street': str(raw.get('address') or raw.get('street') or '').strip(),
            'unit': str(raw.get('unit') or '').strip(),
            'city': str(raw.get('city') or '').strip(),
            'state': str(raw.get('state') or '').strip(),
            'postal_code': str(raw.get('zip') or raw.get('postal_code') or '').strip(),
            'country': str(raw.get('country') or '').strip() or 'USA',
        }

    # Add SSN if present (this goes to other sections, not income)
    if data.get('EmployeeSSN'):
        values['ssn'] = data['EmployeeSSN']

    paystub_start_date_extracted = False
    if data.get('PayPeriodStartDate'):
        paystub_start_date = data.get('PayPeriodStartDate')

        # Convert string date using the helper function
        if isinstance(paystub_start_date, str):
            iso_date_string = convert_to_iso_date(paystub_start_date)
            
            if iso_date_string is None:
                validation_errors.append('Invalid date format for Pay Period Start Date')
                paystub_start_date = None
            else:
                # Convert ISO string to date object
                paystub_start_date_extracted = True
                paystub_start_date = datetime.strptime(iso_date_string, '%Y-%m-%d').date()
        
        # Check if date is older than 30 days
        if paystub_start_date:
            today = timezone.now().date()
            thirty_days_ago = today - timedelta(days=30)
            
            if paystub_start_date < thirty_days_ago:
                validation_errors.append('DoKrunch detected a stale paystub')
    
    # Create employment details for current employment
    current_employment = _extract_current_employment(data)
    if current_employment:
        if paystub_start_date_extracted:
            current_employment['paystub_start_date'] = iso_date_string
            # Also surface the pay period start on the general start_date field so it reaches the UI
            if not current_employment.get('start_date'):
                current_employment['start_date'] = iso_date_string

        # Prefer pre-parsed employer address from doc service if available
        employer_parsed = _normalize_parsed_address(parsed_addresses.get('employer_address'))
        if employer_parsed:
            if employer_parsed.get('street'):
                current_employment['employer_address'] = employer_parsed['street']
            if employer_parsed.get('unit'):
                current_employment['employer_unit'] = employer_parsed['unit']
            if employer_parsed.get('city'):
                current_employment['employer_city'] = employer_parsed['city']
            if employer_parsed.get('state'):
                current_employment['employer_state'] = employer_parsed['state']
            if employer_parsed.get('postal_code'):
                current_employment['employer_zip'] = employer_parsed['postal_code']
            if employer_parsed.get('country'):
                current_employment['employer_country'] = employer_parsed['country']

        values['employment_details'] = [current_employment]

    # Borrower address (employee) parsed via doc service LLM
    employee_parsed = _normalize_parsed_address(parsed_addresses.get('employee_address'))
    if employee_parsed:
        values['borrower_address_components'] = employee_parsed
        # Provide direct fields for borrower-info page
        if employee_parsed.get('street'):
            values['address'] = employee_parsed['street']
        if employee_parsed.get('unit'):
            values['unit'] = employee_parsed['unit']
        if employee_parsed.get('city'):
            values['city'] = employee_parsed['city']
        if employee_parsed.get('state'):
            values['state'] = employee_parsed['state']
        if employee_parsed.get('postal_code'):
            values['zip'] = employee_parsed['postal_code']
        if employee_parsed.get('country'):
            values['country'] = employee_parsed['country']

    raw_employee_address = data.get('EmployeeAddress')
    if not raw_employee_address:
        employee = data.get('Employee')
        if isinstance(employee, dict):
            raw_employee_address = employee.get('Address')

    if isinstance(raw_employee_address, str):
        cleaned_employee_address = raw_employee_address.strip()
        if cleaned_employee_address and not values.get('address'):
            values['address'] = cleaned_employee_address

    # Set other income sources applies to False by default for paystubs
    # values['other_income_sources_applies'] = False
    # values['other_income_sources'] = []

    if validation_errors:
        values['validation_errors'] = validation_errors
    
    return values


def _extract_current_employment(data: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    """
    Extract current employment details from paystub data.
    
    Args:
        data (dict): Dictionary containing extracted paystub data
        
    Returns:
        dict: Employment detail object or None if no relevant data
    """
    employment = {
        'employment_type': 'current',
        'employment_applies': True,
        'employer_name': '',
        'employer_phone': '',
        'employer_address': '',
        'employer_unit': '',
        'employer_city': '',
        'employer_state': '',
        'employer_zip': '',
        'employer_country': '',
        'position': '',
        'start_date': None,
        'end_date': None,
        'years_in_position': 0,
        'months_in_position': 0,
        'employed_by_transaction_party': False,
        'self_employed': False,
        'owner_share_25pc_or_more': False,
        'base_salary': 0,
        'stale': False,
        'explanation': [],
        'pay_frequency_used': '',
        'base_components_used': {},
        'overtime': 0,
        'bonus': 0,
        'commission': 0,
        'military_entitlement': 0,
        'other_income': 0,
        'monthly_business_income': 0,
        'monthly_income': 0,
        'paystub_start_date': None
    }
    
    has_employment_data = False
    
    # Add employer name if present
    if data.get('EmployerName'):
        employment['employer_name'] = str(data['EmployerName']).strip()
        has_employment_data = True
    
    # Add employer address if present
    if data.get('EmployerAddress'):
        employment['employer_address'] = str(data['EmployerAddress']).strip()
        has_employment_data = True
    
    # Extract and parse employer address components if available
    if data.get('EmployerCity'):
        employment['employer_city'] = str(data['EmployerCity']).strip()
        has_employment_data = True
    
    if data.get('EmployerState'):
        employment['employer_state'] = str(data['EmployerState']).strip()
        has_employment_data = True
    
    if data.get('EmployerZip'):
        employment['employer_zip'] = str(data['EmployerZip']).strip()
        has_employment_data = True

    if employment['employer_address'] and not all([
        employment['employer_unit'],
        employment['employer_city'],
        employment['employer_state'],
        employment['employer_zip'],
        employment['employer_country'],
    ]):
        parsed = parse_employer_address(employment['employer_address'])
        if parsed:
            if parsed.get('street'):
                employment['employer_address'] = parsed['street']
            if not employment['employer_unit'] and parsed.get('unit'):
                employment['employer_unit'] = parsed['unit']
            if not employment['employer_city'] and parsed.get('city'):
                employment['employer_city'] = parsed['city']
            if not employment['employer_state'] and parsed.get('state'):
                employment['employer_state'] = parsed['state']
            if not employment['employer_zip'] and parsed.get('postal_code'):
                employment['employer_zip'] = parsed['postal_code']
            if not employment['employer_country'] and parsed.get('country'):
                employment['employer_country'] = parsed['country']
    
    # Add position/job title if present
    if data.get('JobTitle') or data.get('Position'):
        employment['position'] = str(data.get('JobTitle') or data.get('Position')).strip()
        has_employment_data = True
    
    # Calculate and add salary information
    # annual_salary = _calculate_annual_salary_from_paystub(data)
    if data.get('annual_base_salary'):
        employment['base_salary'] = data['annual_base_salary']/12
        has_employment_data = True

    # Add new paystub extraction fields
    if data.get('stale') is not None:
        employment['stale'] = data['stale']
    
    if data.get('explanation'):
        employment['explanation'] = data['explanation']
    
    if data.get('pay_frequency_used'):
        employment['pay_frequency_used'] = str(data['pay_frequency_used']).strip()
    
    if data.get('base_components_used'):
        employment['base_components_used'] = data['base_components_used']
    
    # Add overtime pay if present
    if data.get('CurrentPeriodOvertimePay'):
        # Annualize overtime pay
        pay_frequency = _determine_pay_frequency(data)
        if pay_frequency:
            annual_overtime = float(data['CurrentPeriodOvertimePay']) * pay_frequency
            employment['overtime'] = annual_overtime/12
            has_employment_data = True
    elif data.get('YearToDateOvertimePay'):
        # Use YTD overtime and annualize
        ytd_overtime = _annualize_ytd_amount(data['YearToDateOvertimePay'], data.get('PayDate'))
        if ytd_overtime:
            employment['overtime'] = ytd_overtime
            has_employment_data = True
    
    # Add bonus pay if present
    if data.get('YearToDateBonusPay'):
        ytd_bonus = _annualize_ytd_amount(data['YearToDateBonusPay'], data.get('PayDate'))
        if ytd_bonus:
            employment['bonus'] = ytd_bonus
            has_employment_data = True
    
    # Add commission pay if present
    if data.get('CurrentPeriodCommission'):
        pay_frequency = _determine_pay_frequency(data)
        if pay_frequency:
            annual_commission = float(data['CurrentPeriodCommission']) * pay_frequency
            employment['commission'] = annual_commission
            has_employment_data = True
    elif data.get('YearToDateCommission'):
        ytd_commission = _annualize_ytd_amount(data['YearToDateCommission'], data.get('PayDate'))
        if ytd_commission:
            employment['commission'] = ytd_commission
            has_employment_data = True
    
    # Return employment data only if we found meaningful information
    return employment if has_employment_data else None


def _calculate_annual_salary_from_paystub(data: Dict[str, Any]) -> Optional[float]:
    """
    Calculate annual salary from paystub data.
    
    Args:
        data (dict): Dictionary containing extracted paystub data
        
    Returns:
        float: Estimated annual salary or None
    """
    # Try YTD gross pay first
    if data.get('YearToDateGrossPay') and data.get('PayDate'):
        annual_salary = _calculate_annual_salary(
            data['YearToDateGrossPay'], 
            data['PayDate']
        )
        if annual_salary and annual_salary > 0:
            return annual_salary
    
    # Alternative: Calculate from current period if YTD not available
    elif data.get('CurrentPeriodGrossPay'):
        pay_frequency = _determine_pay_frequency(data)
        if pay_frequency:
            annual_salary = float(data['CurrentPeriodGrossPay']) * pay_frequency
            return annual_salary if annual_salary > 0 else None
    
    # Try regular pay (base salary) if available
    elif data.get('CurrentPeriodRegularPay'):
        pay_frequency = _determine_pay_frequency(data)
        if pay_frequency:
            annual_salary = float(data['CurrentPeriodRegularPay']) * pay_frequency
            return annual_salary if annual_salary > 0 else None
    
    return None


def _annualize_ytd_amount(ytd_amount: float, pay_date: str) -> Optional[float]:
    """
    Annualize a YTD amount based on the pay date.
    
    Args:
        ytd_amount (float): Year-to-date amount
        pay_date (str): Pay date to determine how far into the year
        
    Returns:
        float: Annualized amount or None
    """
    try:
        if not ytd_amount or ytd_amount <= 0:
            return None
            
        # Parse pay date
        if isinstance(pay_date, str):
            for fmt in ('%Y-%m-%d', '%m/%d/%Y', '%m-%d-%Y'):
                try:
                    pay_date_obj = datetime.strptime(pay_date, fmt)
                    break
                except ValueError:
                    continue
            else:
                return None
        else:
            pay_date_obj = pay_date
        
        # Calculate days elapsed in the year
        year_start = datetime(pay_date_obj.year, 1, 1)
        days_elapsed = (pay_date_obj - year_start).days + 1
        
        # Calculate total days in the year
        year_end = datetime(pay_date_obj.year, 12, 31)
        total_days = (year_end - year_start).days + 1
        
        # Annualize the YTD amount
        if days_elapsed > 0:
            annualized = (float(ytd_amount) * total_days) / days_elapsed
            return round(annualized, 2)
        
    except Exception:
        pass
    
    return None


def _calculate_annual_salary(ytd_gross, pay_date):
    """
    Calculate annualized salary based on YTD gross pay and current date.
    
    Args:
        ytd_gross (float): Year-to-date gross pay
        pay_date (str): Pay date to determine how far into the year
        
    Returns:
        float: Estimated annual salary
    """
    try:
        # Parse pay date (assuming ISO format or common formats)
        if isinstance(pay_date, str):
            # Try common date formats
            for fmt in ('%Y-%m-%d', '%m/%d/%Y', '%m-%d-%Y'):
                try:
                    pay_date_obj = datetime.strptime(pay_date, fmt)
                    break
                except ValueError:
                    continue
            else:
                return None
        else:
            pay_date_obj = pay_date
        
        # Calculate days elapsed in the year
        year_start = datetime(pay_date_obj.year, 1, 1)
        days_elapsed = (pay_date_obj - year_start).days + 1
        
        # Calculate total days in the year
        year_end = datetime(pay_date_obj.year, 12, 31)
        total_days = (year_end - year_start).days + 1
        
        # Annualize the YTD gross pay
        if days_elapsed > 0:
            annual_salary = (float(ytd_gross) * total_days) / days_elapsed
            return round(annual_salary, 2)
        
    except Exception:
        # If date parsing fails, return None
        pass
    
    return None


def _determine_pay_frequency(data):
    """
    Determine pay frequency based on pay period dates.
    
    Args:
        data (dict): Paystub data containing pay period information
        
    Returns:
        int: Number of pay periods per year, or None if cannot determine
    """
    try:
        start_date = data.get('PayPeriodStartDate')
        end_date = data.get('PayPeriodEndDate')
        
        if not start_date or not end_date:
            return None
        
        # Parse dates
        for fmt in ('%Y-%m-%d', '%m/%d/%Y', '%m-%d-%Y'):
            try:
                if isinstance(start_date, str):
                    start_obj = datetime.strptime(start_date, fmt)
                else:
                    start_obj = start_date
                    
                if isinstance(end_date, str):
                    end_obj = datetime.strptime(end_date, fmt)
                else:
                    end_obj = end_date
                break
            except ValueError:
                continue
        else:
            return None
        
        # Calculate pay period length in days
        period_days = (end_obj - start_obj).days + 1
        
        # Determine frequency based on period length
        if period_days <= 7:
            return 52  # Weekly
        elif period_days <= 14:
            return 26  # Bi-weekly
        elif period_days <= 16:
            return 24  # Semi-monthly
        elif period_days <= 31:
            return 12  # Monthly
        else:
            return None
            
    except Exception:
        return None
