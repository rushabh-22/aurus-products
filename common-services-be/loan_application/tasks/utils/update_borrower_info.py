from .name_compare import names_match

def update_borrower_info_from_identities(borrower_info, identities):
    """
    Update borrower-info formData section based on verified identities.
    
    Args:
        borrower_info (dict): Current borrower-info section from formData
        identities (list): List of identity objects with 'name' and 'role' fields
    
    Returns:
        dict: Updated borrower_info dictionary
    """
    # Extract names by role from identities
    primary_borrower_names = [
        identity['name'] for identity in identities 
        if identity.get('role') == 'primary_borrower'
    ]
    
    # Extract co-borrower names (all co_borrower variants)
    co_borrower_names = [
        identity['name'] for identity in identities 
        if identity.get('role', '').startswith('co_borrower')
    ]
    
    # Remove duplicates while preserving order
    primary_borrower_names = list(dict.fromkeys(primary_borrower_names))
    co_borrower_names = list(dict.fromkeys(co_borrower_names))
    
    # Get current values from borrower_info
    current_full_name = borrower_info.get('fullName', '').strip()
    current_alternate_names = borrower_info.get('alternateNames', []).copy()
    current_co_borrower_names = borrower_info.get('coBorrowerNames', []).copy()
    
    # Process primary borrower names
    if primary_borrower_names:
        # If fullName is empty, use the first primary borrower name
        if not current_full_name:
            borrower_info['fullName'] = primary_borrower_names[0]
            remaining_primary_names = primary_borrower_names[1:]
        else:
            # Check if current fullName matches any of the primary borrower names
            matched_current_name = False
            for name in primary_borrower_names:
                if names_match(current_full_name, name):
                    matched_current_name = True
                    break
            
            if matched_current_name:
                # Keep current fullName, use remaining names as alternates
                remaining_primary_names = [
                    name for name in primary_borrower_names 
                    if not names_match(current_full_name, name)
                ]
            else:
                # Current fullName doesn't match any primary borrower, keep it and add all as alternates
                remaining_primary_names = primary_borrower_names
        
        # Add remaining primary borrower names to alternateNames (avoid duplicates)
        for name in remaining_primary_names:
            # Check if this name is already in alternateNames
            name_exists = any(names_match(name, existing_name) for existing_name in current_alternate_names)
            if not name_exists:
                current_alternate_names.append(name)
        
        borrower_info['alternateNames'] = current_alternate_names
    
    # Process co-borrower names (avoid duplicates)
    updated_co_borrower_names = current_co_borrower_names
    for name in co_borrower_names:
        # Check if this name is already in coBorrowerNames
        name_exists = any(names_match(name, existing_name) for existing_name in updated_co_borrower_names)
        if not name_exists:
            updated_co_borrower_names.append(name)
    
    borrower_info['coBorrowerNames'] = updated_co_borrower_names
    
    # Update numberOfBorrowers based on total borrowers
    total_borrowers = 1  # Always at least 1 for primary borrower
    if updated_co_borrower_names:
        total_borrowers += len(updated_co_borrower_names)
    
    borrower_info['numberOfBorrowers'] = total_borrowers
    
    # Update typeOfCredit based on co-borrower presence
    if updated_co_borrower_names:  # If there's at least 1 co-borrower
        borrower_info['typeOfCredit'] = 'Joint'
    # If no co-borrowers, leave typeOfCredit as it is (don't modify)
    
    return borrower_info


def update_identities_with_borrower_info(identities, borrower_info):
    """
    Update identities based on borrower-info section.
    
    Args:
        identities (list): List of identity objects
        borrower_info (dict): Borrower-info section from formData
    
    Returns:
        list: Updated list of identities
    """
    
    # Helper function to get next available co-borrower role
    def get_next_co_borrower_role(identities):
        existing_co_borrower_roles = set()
        for identity in identities:
            role = identity.get('role', '')
            if role.startswith('co_borrower'):
                existing_co_borrower_roles.add(role)
        
        counter = 1
        while f'co_borrower{counter}' in existing_co_borrower_roles:
            counter += 1
        return f'co_borrower{counter}'
    
    # Process primary borrower names (fullName + alternateNames)
    primary_borrower_names = []
    
    # Add fullName if it exists and is not empty
    full_name = borrower_info.get('fullName', '').strip()
    if full_name:
        primary_borrower_names.append(full_name)
    
    # Add alternateNames
    alternate_names = borrower_info.get('alternateNames', [])
    if isinstance(alternate_names, list):
        primary_borrower_names.extend([name.strip() for name in alternate_names if name.strip()])
    
    # Process each primary borrower name
    for pb_name in primary_borrower_names:
        if not pb_name:
            continue
            
        primary_borrower_exists = False
        # Check if this name already exists in identities
        for identity in identities:
            if names_match(identity.get('name', ''), pb_name):
                identity['name'] = pb_name
                identity['role'] = 'primary_borrower'
                primary_borrower_exists = True
                break
        
        # If name doesn't exist, add new identity
        if not primary_borrower_exists:
            identities.append({
                'name': pb_name,
                'role': 'primary_borrower'
            })
    
    # Process co-borrower names
    co_borrower_names = borrower_info.get('coBorrowerNames', [])
    if isinstance(co_borrower_names, list):
        for co_borrower_name in co_borrower_names:
            co_borrower_name = co_borrower_name.strip()
            if not co_borrower_name:
                continue
                
            co_borrower_exists = False
            
            # Check if this name already exists in identities
            for identity in identities:
                if names_match(identity.get('name', ''), co_borrower_name):
                    current_role = identity.get('role', '')
                    
                    # Update the name to the co-borrower name
                    identity['name'] = co_borrower_name
                    
                    # Check role and update if necessary
                    if current_role == 'primary_borrower' or current_role == 'unknown' or not current_role:
                        # Change to next available co-borrower role
                        identity['role'] = get_next_co_borrower_role(identities)
                    # If already co_borrower1, co_borrower2, etc., keep it as is
                    elif current_role.startswith('co_borrower'):
                        # Keep existing co-borrower role
                        pass
                    else:
                        # For any other role, assign next available co-borrower role
                        identity['role'] = get_next_co_borrower_role(identities)
                    
                    co_borrower_exists = True
                    break
            
            # If name doesn't exist, add new identity with next available co-borrower role
            if not co_borrower_exists:
                identities.append({
                    'name': co_borrower_name,
                    'role': get_next_co_borrower_role(identities)
                })
    
    return identities