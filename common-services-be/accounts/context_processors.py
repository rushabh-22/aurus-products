def user_menus(request):
    """
    Context processor to add available menus for the user's active role
    """
    if not request.user.is_authenticated:
        return {'user_menus': []}
    
    # Get the active role from the session
    active_role = request.session.get('active_role')
    if not active_role:
        return {'user_menus': []}
    
    # Fetch menus for the active role
    from .models import Menu  # Import your Menu model
    
    # Assuming your Menu model has a many-to-many relationship with Role
    menus = Menu.objects.filter(roles__name=active_role).order_by('order')
    
    return {'user_menus': menus}