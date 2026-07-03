# accounts/decorators.py
from django.shortcuts import redirect
from django.contrib import messages
from functools import wraps

def role_required(required_role):
    """
    Decorator to restrict view access based on active role
    
    Usage:
    @role_required('dokrunch_admin')
    def admin_view(request):
        # View code
    """
    def decorator(view_func):
        @wraps(view_func)
        def _wrapped_view(request, *args, **kwargs):
            active_role = request.session.get('active_role')
            
            if active_role == required_role:
                return view_func(request, *args, **kwargs)
            
            messages.error(request, f"You need {required_role} role to access this page.")
            return redirect('dashboard')  # Replace with fallback URL
            
        return _wrapped_view
    return decorator


def has_role(user, role_name):
    """
    Utility function to check if a user has a specific role
    
    Usage:
    if has_role(request.user, 'dokrunch_admin'):
        # Do something for admins
    """
    return user.roles.filter(name=role_name).exists()