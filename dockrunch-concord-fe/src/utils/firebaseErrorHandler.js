/**
 * Firebase Error Handler Utility
 * Provides consistent error handling, user-friendly messages, and retry logic for Firebase operations
 */

export class FirebaseErrorHandler {
    // Error code to user-friendly message mapping
    static errorMessages = {
        'auth/popup-closed-by-user': {
            title: 'Sign-In Cancelled',
            message: 'You closed the sign-in popup. Please try again.',
            severity: 'info'
        },
        'auth/popup-blocked': {
            title: 'Popup Blocked',
            message: 'Your browser blocked the sign-in popup. Please allow popups and try again.',
            severity: 'warning'
        },
        'auth/cancelled-popup-request': {
            title: 'Request Cancelled',
            message: 'The sign-in request was cancelled. Please try again.',
            severity: 'info'
        },
        'auth/network-request-failed': {
            title: 'Network Error',
            message: 'Failed to connect. Please check your internet connection and try again.',
            severity: 'error'
        },
        'auth/user-disabled': {
            title: 'Account Disabled',
            message: 'This account has been disabled. Please contact support.',
            severity: 'error'
        },
        'auth/user-not-found': {
            title: 'User Not Found',
            message: 'No account found with this email. Please sign up first.',
            severity: 'error'
        },
        'auth/wrong-password': {
            title: 'Invalid Password',
            message: 'The password is incorrect. Please try again.',
            severity: 'error'
        },
        'auth/email-already-in-use': {
            title: 'Email Already Used',
            message: 'An account with this email already exists. Please sign in instead.',
            severity: 'warning'
        },
        'auth/weak-password': {
            title: 'Weak Password',
            message: 'Your password is too weak. Use at least 6 characters.',
            severity: 'warning'
        },
        'auth/invalid-email': {
            title: 'Invalid Email',
            message: 'Please enter a valid email address.',
            severity: 'error'
        },
        'auth/account-exists-with-different-credential': {
            title: 'Account Exists',
            message: 'An account already exists with this email using a different sign-in method.',
            severity: 'warning'
        },
        'auth/credential-already-in-use': {
            title: 'Credential In Use',
            message: 'This credential is already associated with another account.',
            severity: 'warning'
        },
        'auth/operation-not-allowed': {
            title: 'Operation Not Allowed',
            message: 'This sign-in method is not currently available. Please try another method.',
            severity: 'error'
        },
        'auth/requires-recent-login': {
            title: 'Session Expired',
            message: 'Your session has expired. Please sign in again.',
            severity: 'warning'
        },
        'auth/too-many-requests': {
            title: 'Too Many Attempts',
            message: 'Too many failed login attempts. Please try again later.',
            severity: 'error'
        },
    };

    /**
     * Parse Firebase error and return user-friendly message
     * @param {Error} error - Firebase error object
     * @returns {Object} - { title, message, severity, code, retryable }
     */
    static parseError(error) {
        let code = error?.code || 'unknown';
        let customError = this.errorMessages[code];

        if (customError) {
            return {
                ...customError,
                code,
                retryable: this.isRetryable(code),
                originalError: error
            };
        }

        // Handle custom API errors
        if (error?.response?.status === 409) {
            return {
                title: 'Conflict',
                message: error.response.data?.detail || 'Email already in use. Please sign in.',
                severity: 'warning',
                code: 'api/conflict',
                retryable: false,
                originalError: error
            };
        }

        if (error?.response?.status === 422) {
            return {
                title: error.response.data?.error || 'Validation Error',
                message: error.response.data?.detail || 'Please check your input and try again.',
                severity: 'error',
                code: 'api/validation',
                retryable: false,
                originalError: error
            };
        }

        if (error?.response?.status >= 500) {
            return {
                title: 'Server Error',
                message: 'The server is experiencing issues. Please try again later.',
                severity: 'error',
                code: 'api/server-error',
                retryable: true,
                originalError: error
            };
        }

        if (error?.message?.includes('Network') || error?.message?.includes('Failed to fetch')) {
            return {
                title: 'Network Error',
                message: 'Unable to connect. Please check your internet and try again.',
                severity: 'error',
                code: 'network-error',
                retryable: true,
                originalError: error
            };
        }

        // Generic error
        return {
            title: 'An Error Occurred',
            message: error?.message || 'An unexpected error occurred. Please try again.',
            severity: 'error',
            code: code || 'unknown',
            retryable: false,
            originalError: error
        };
    }

    /**
     * Determine if an error is retryable
     * @param {string} code - Error code
     * @returns {boolean}
     */
    static isRetryable(code) {
        const retryableCodes = [
            'auth/network-request-failed',
            'auth/too-many-requests',
            'api/server-error',
            'network-error'
        ];
        return retryableCodes.includes(code);
    }

    /**
     * Retry function with exponential backoff
     * @param {Function} fn - Async function to retry
     * @param {number} maxAttempts - Maximum number of attempts
     * @param {number} baseDelay - Base delay in ms
     * @returns {Promise}
     */
    static async retryWithBackoff(fn, maxAttempts = 3, baseDelay = 1000) {
        let lastError;

        for (let attempt = 1; attempt <= maxAttempts; attempt++) {
            try {
                return await fn();
            } catch (error) {
                lastError = error;
                const parsedError = this.parseError(error);

                if (!parsedError.retryable || attempt === maxAttempts) {
                    throw error;
                }

                // Exponential backoff: 1s, 2s, 4s
                const delay = baseDelay * Math.pow(2, attempt - 1);
                await new Promise(resolve => setTimeout(resolve, delay));
            }
        }

        throw lastError;
    }

    /**
     * Log error for debugging (can be sent to error tracking service)
     * @param {Error} error - Error object
     * @param {string} context - Context where error occurred
     */
    static logError(error, context = 'firebase-operation') {
        const parsedError = this.parseError(error);
        console.error(`[${context}]`, {
            code: parsedError.code,
            message: parsedError.message,
            severity: parsedError.severity,
            timestamp: new Date().toISOString(),
            originalError: parsedError.originalError
        });

        // Here you could send to error tracking service like Sentry
        // Sentry.captureException(error);
    }

    /**
     * Translate error code to user-friendly display
     * @param {string} code - Firebase error code
     * @returns {string} - User-friendly message
     */
    static getErrorMessage(code) {
        const error = this.errorMessages[code];
        return error?.message || 'An unexpected error occurred. Please try again.';
    }

    /**
     * Translate error code to title
     * @param {string} code - Firebase error code
     * @returns {string} - Error title
     */
    static getErrorTitle(code) {
        const error = this.errorMessages[code];
        return error?.title || 'Error';
    }
}

/**
 * Check if error is auth-related
 * @param {Error} error
 * @returns {boolean}
 */
export const isAuthError = (error) => {
    return error?.code?.startsWith('auth/');
};

/**
 * Check if error is network-related
 * @param {Error} error
 * @returns {boolean}
 */
export const isNetworkError = (error) => {
    const code = error?.code || error?.message || '';
    return code.includes('network') || 
           code.includes('Network') || 
           code.includes('fetch') || 
           error?.response?.status === 0;
};

/**
 * Check if we should retry the operation
 * @param {Error} error
 * @returns {boolean}
 */
export const shouldRetry = (error) => {
    return FirebaseErrorHandler.parseError(error).retryable;
};

export default FirebaseErrorHandler;
