import re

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
    """Check if two names match with flexible comparison"""
    if not name1 or not name2:
        return False
        
    parts1 = clean_name(name1)
    parts2 = clean_name(name2)

    # Extract first and last names (use first and last parts)
    first1, last1 = parts1[0], parts1[-1]
    first2, last2 = parts2[0], parts2[-1]

    return (first1 == first2 and last1 == last2) or (first1 == last2 and last1 == first2)
    
    # if len(parts1) < 2 or len(parts2) < 2:
    #     return False
    
    # # Extract first and last names (use first and last parts)
    # first1, last1 = parts1[0], parts1[-1]
    # first2, last2 = parts2[0], parts2[-1]
    
    # # Get all middle parts for comparison
    # middle1 = parts1[1:-1] if len(parts1) > 2 else []
    # middle2 = parts2[1:-1] if len(parts2) > 2 else []
    
    # # Create sets for overlap checking
    # all_parts1 = set(parts1)
    # all_parts2 = set(parts2)
    
    # # Check normal order (first matches first, last matches last)
    # normal_match = first1 == first2 and last1 == last2
    
    # # Check reversed order (first matches last, last matches first)
    # reversed_match = first1 == last2 and last1 == first2
    
    # # For names with middle parts, check if they're compatible
    # if normal_match or reversed_match:
    #     # If both have middle names, check for overlap or subset relationship
    #     if middle1 and middle2:
    #         middle1_set = set(middle1)
    #         middle2_set = set(middle2)
    #         return bool(middle1_set.intersection(middle2_set)) or middle1_set.issubset(middle2_set) or middle2_set.issubset(middle1_set)
    #     else:
    #         # If one or both don't have middle names, the first/last match is sufficient
    #         return True
    
    # # Additional check: see if any middle name matches first/last in other name
    # # This handles cases like "John Michael Smith" vs "Michael Smith"
    # core1 = {first1, last1}
    # core2 = {first2, last2}
    
    # # If the core parts of one name are a subset of all parts of the other name
    # if core1.issubset(all_parts2) or core2.issubset(all_parts1):
    #     return True
    
    # # NEW: Check for initial matching with at least one full name match
    # # This handles cases like "Alejandro L Morales" vs "Alejandro Morales Ledesma"
    # def has_initial_match(parts_a, parts_b):
    #     """Check if there's at least one full match and one initial match"""
    #     full_matches = 0
    #     initial_matches = 0
        
    #     for part_a in parts_a:
    #         for part_b in parts_b:
    #             if part_a == part_b:
    #                 full_matches += 1
    #             elif len(part_a) == 1 and part_b.startswith(part_a.upper()):
    #                 initial_matches += 1
    #             elif len(part_b) == 1 and part_a.startswith(part_b.upper()):
    #                 initial_matches += 1
        
    #     # Need at least one full match AND one initial match
    #     return full_matches >= 1 and initial_matches >= 1
    
    # if has_initial_match(parts1, parts2):
    #     return True
    
    # return False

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
