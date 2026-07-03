/**
 * Email Verification Check Utility
 * Handles checking if email is already registered and under verification
 */

import { API, AuthAPI } from './API';
import FirebaseErrorHandler from './firebaseErrorHandler';

const VERIFICATION_NOTICE_KEY = 'verificationNoticeStage';

const showVerificationNotice = (status, email) => {
    try {
        const hasSeen = localStorage.getItem(VERIFICATION_NOTICE_KEY) === 'repeat';
        const baseText = status === 'rejected'
            ? 'Thank you for submitting your details. This registration is under review.'
            : 'Thanks for completing registration. The account is under review.';
        const supportText = hasSeen ? '\n\nNeed assistance? Reach us at support@aurus.ai.' : '\n\nWe will email once verification is complete.';
        if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('verification-notice', { detail: { status, email } }));
        }
        if (!hasSeen) {
            localStorage.setItem(VERIFICATION_NOTICE_KEY, 'repeat');
        }
    } catch (e) {
        console.error('Failed to show verification notice:', e);
    }
};

/**
 * Check if email exists and what is its verification status
 * @param {string} email - Email to check
 * @returns {Promise<Object>}
 */
export const checkEmailExistence = async (email) => {
    try {
        // Try to find if user exists via the loan officers endpoint
        const response = await API.get('/loan-officers/', {
            params: { email: email }
        });

        if (response.data?.loan_officers?.length > 0) {
            const officer = response.data.loan_officers[0];
            return {
                exists: true,
                status: officer.verification_status,
                user: officer,
                message: getEmailStatusMessage(officer.verification_status)
            };
        }

        return {
            exists: false,
            message: 'Email not found'
        };
    } catch (error) {
        // Email not found or API error
        console.warn('Email check error:', error);
        return {
            exists: false,
            error: 'Could not verify email status'
        };
    }
};

/**
 * Get user-friendly message based on email verification status
 * @param {string} status - Verification status
 * @returns {string}
 */
export const getEmailStatusMessage = (status) => {
    const messages = {
        'pending': 'This email is registered but currently under verification. Please wait for approval.',
        'approved': 'This email is already registered and verified. Please log in.',
        'rejected': 'This email was previously rejected. Please contact support.'
    };
    return messages[status] || 'This email is already registered.';
};

/**
 * Handle existing email during Firebase signup
 * @param {string} email - Email from Firebase
 * @param {string} idToken - Firebase ID token
 * @returns {Promise<Object>}
 */
export const handleExistingEmail = async (email, idToken) => {
    try {
        // Check email status
        const emailCheck = await checkEmailExistence(email);

        if (emailCheck.exists) {
            if (emailCheck.status === 'pending') {
                // Email under verification - redirect to verification page
                return {
                    action: 'show-verification-pending',
                    status: emailCheck.status,
                    email: email,
                    note: emailCheck.user?.verification_note
                };
            } else if (emailCheck.status === 'rejected') {
                // Email rejected - show rejection message
                return {
                    action: 'show-verification-rejected',
                    status: emailCheck.status,
                    email: email,
                    note: emailCheck.user?.verification_note
                };
            } else if (emailCheck.status === 'approved') {
                // Email already approved - show login message
                return {
                    action: 'show-already-registered',
                    email: email
                };
            }
        }

        // Email doesn't exist, continue with registration
        return {
            action: 'continue-registration',
            email: email
        };
    } catch (error) {
        FirebaseErrorHandler.logError(error, 'email-existence-check');
        // On error, allow to continue (might be network issue)
        return {
            action: 'continue-registration',
            email: email
        };
    }
};

/**
 * Show appropriate message and handle user flow based on email status
 * @param {Object} result - Result from handleExistingEmail
 * @param {Function} showError - Function to show error modal
 * @param {Function} router - Next router
 */
export const processEmailCheckResult = async (result, showError, router) => {
    switch (result.action) {
        case 'show-verification-pending':
            showVerificationNotice(result.status, result.email);
            return false;

        case 'show-verification-rejected':
            showVerificationNotice(result.status, result.email);
            return false;

        case 'show-already-registered':
            showError({
                title: 'Email Already Registered',
                message: `This email (${result.email}) is already registered and verified. Please log in instead.`,
                action: 'login'
            });
            break;

        case 'continue-registration':
            // Proceed with normal registration
            return true;

        default:
            return true;
    }

    return false;
};

export default {
    checkEmailExistence,
    getEmailStatusMessage,
    handleExistingEmail,
    processEmailCheckResult
};
