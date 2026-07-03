import logging

def get_logger(name):
    """Get a logger instance for the given name"""
    return logging.getLogger(name)

def log_user_action(user, action, details=None):
    """Log user actions across the application"""
    logger = logging.getLogger('dokrunch_platform')
    message = f"User {user.username} performed action: {action}"
    if details:
        message += f" - Details: {details}"
    logger.info(message)
