import re
import logging

logger = logging.getLogger('loan_application')

def clean_name(name):
    """Clean and normalize name for comparison"""
    if not name:
        return ""
    
    # Common prefixes to remove
    prefixes = ['mr', 'mrs', 'ms', 'miss', 'dr', 'prof', 'professor', 'rev', 'reverend', 
                'capt', 'captain', 'col', 'colonel', 'gen', 'general', 'lt', 'lieutenant',
                'maj', 'major', 'sgt', 'sergeant', 'hon', 'honorable', 'sir', 'dame',
                'lord', 'lady', 'count', 'countess', 'duke', 'duchess', 'baron', 'baroness']
    
    # Common suffixes to remove
    suffixes = ['jr', 'sr', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x',
                'phd', 'md', 'esq', 'dds', 'dvm', 'rn', 'cpa', 'mba', 'jd', 'do',
                'msc', 'bsc', 'ba', 'ma', 'pe', 'ceo', 'cfo', 'cto', 'coo']
    
    # Remove special characters and keep only letters, spaces, and apostrophes
    # This handles names like "O'Connor", "D'Angelo", etc.
    cleaned = re.sub(r"[^a-zA-Z\s']", " ", name)
    
    # Handle apostrophes in names (keep them but normalize spacing)
    cleaned = re.sub(r"\s*'\s*", "'", cleaned)
    
    # Split name into parts and clean
    parts = [part.strip().lower() for part in cleaned.split() if part.strip()]
    
    # Remove prefixes and suffixes
    cleaned_parts = []
    for part in parts:
        # Remove apostrophes for comparison but keep the original part
        part_for_comparison = part.replace("'", "")
        
        # Skip if it's a prefix, suffix, or too short
        if (part_for_comparison not in prefixes and 
            part_for_comparison not in suffixes and 
            len(part_for_comparison) > 1):  # Keep parts longer than 1 char (avoid lone initials)
            cleaned_parts.append(part)
    
    return cleaned_parts

def names_match(name1, name2):
    """Check if two names match with flexible comparison for first/last names and exact middle matching"""
    if not name1 or not name2:
        return False
        
    parts1 = clean_name(name1)
    parts2 = clean_name(name2)
    
    # Names must have the same number of parts
    if len(parts1) != len(parts2):
        return False
    
    # If both are empty after cleaning
    if len(parts1) == 0:
        return False
    
    # If both have only one part (first name only)
    if len(parts1) == 1:
        return parts1[0] == parts2[0]
    
    # For names with 2+ parts, extract first and last names
    first1, last1 = parts1[0], parts1[-1]
    first2, last2 = parts2[0], parts2[-1]
    
    # First and last names must match
    if not ((first1 == first2 and last1 == last2) or (first1 == last2 and last1 == first2)):
        return False
    
    # Extract middle names/initials (if any)
    middle1 = parts1[1:-1] if len(parts1) > 2 else []
    middle2 = parts2[1:-1] if len(parts2) > 2 else []
    
    # If both have middle names, they must match exactly
    if middle1 and middle2:
        return middle1 == middle2
    
    # If we get here, it's a 2-part name with matching first/last
    return True

def shorten_name(account_holder_name):
    """
    Process account holder name by taking only first and last parts,
    and cleaning the name using the provided clean_name function.
    
    Args:
        account_holder_name (str): The original account holder name
        clean_name_func (callable): The clean_name function to remove prefixes
        
    Returns:
        str: Processed and cleaned name
    """
    if not account_holder_name:
        return ""
    
    # Split the name into parts
    cleaned_parts = clean_name(account_holder_name)
    
    # If no parts or empty, return empty string
    if not cleaned_parts:
        return ""
    
     # Process based on number of cleaned parts
    if len(cleaned_parts) == 1:
        # Only one part, use it as is
        processed_parts = [cleaned_parts[0]]
    elif len(cleaned_parts) == 2:
        # Two parts, use both
        processed_parts = cleaned_parts
    else:
        # More than 2 parts, use only first and last
        processed_parts = [cleaned_parts[0], cleaned_parts[-1]]
    
    # Join the parts and apply title case
    return " ".join(processed_parts).title()

# Example usage and testing
if __name__ == "__main__":
    # Test cases
    test_cases = [
        ("Dr. John Smith Jr.", "john smith"),
        ("Mr. John O'Connor", "John O'Connor"),
        ("Prof. Mary Johnson-Williams PhD", "mary johnson"),
        ("Rev. Michael Brown III", "michael brown"),
        ("John Smith, Jr.", "Smith, John"),
        ("Ms. Sarah Davis-Miller", "sarah davis"),
        ("Lt. Col. James Wilson Sr.", "james wilson"),
        ("Dr. Patricia O'Brien MD", "patricia o'brien"),
    ]
    
    print("Testing name cleaning:")
    for name in [case[0] for case in test_cases]:
        print(f"'{name}' -> {clean_name(name)}")
    
    print("\nTesting name matching:")
    for name1, name2 in test_cases:
        result = names_match(name1, name2)
        print(f"'{name1}' matches '{name2}': {result}")
