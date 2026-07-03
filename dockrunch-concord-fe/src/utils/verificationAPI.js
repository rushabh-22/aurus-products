/**
 * Verification API Helper
 * Handles all verification status checks and updates
 */

import { API } from './API';
import FirebaseErrorHandler from './firebaseErrorHandler';

export const VerificationAPI = {
    /**
     * Check verification status of a loan officer
     * @param {number} userId - User ID
     * @param {string} token - Optional bearer token
     * @returns {Promise<Object>} - Verification status data
     */
    checkVerificationStatus: async (userId, token = null) => {
        try {
            const headers = token ? { Authorization: `Bearer ${token}` } : {};
            const response = await API.get(`/verification-status/${userId}/`, { headers });
            return {
                success: true,
                data: response.data,
                status: response.data.verification_status,
                note: response.data.verification_note,
                verifiedAt: response.data.verified_at
            };
        } catch (error) {
            const parsedError = FirebaseErrorHandler.parseError(error);
            FirebaseErrorHandler.logError(error, 'verification-status-check');
            return {
                success: false,
                error: parsedError.message,
                code: parsedError.code,
                retryable: parsedError.retryable
            };
        }
    },

    /**
     * Get verification status by email (for existing email check)
     * Useful for checking if email is already under verification
     * @param {string} email - Email address
     * @returns {Promise<Object>} - Verification status if found
     */
    checkEmailVerificationStatus: async (email) => {
        try {
            // This would be a new endpoint or check via existing endpoints
            // For now, we'll return a structure that can be implemented
            const response = await API.get(`/loan-officers/?email=${email}`);
            
            if (response.data.loan_officers && response.data.loan_officers.length > 0) {
                const officer = response.data.loan_officers[0];
                return {
                    success: true,
                    exists: true,
                    data: officer,
                    status: officer.verification_status,
                    message: `Account with this email is currently ${officer.verification_status}`
                };
            }

            return {
                success: true,
                exists: false,
                message: 'Email not found in system'
            };
        } catch (error) {
            const parsedError = FirebaseErrorHandler.parseError(error);
            FirebaseErrorHandler.logError(error, 'email-verification-check');
            return {
                success: false,
                error: parsedError.message,
                code: parsedError.code
            };
        }
    },

    /**
     * Get all loan officers (admin only)
     * Can filter by verification status
     * @param {string} verificationStatus - Filter by status (pending|approved|rejected)
     * @param {string} token - Bearer token
     * @returns {Promise<Object>}
     */
    getAllLoanOfficers: async (verificationStatus = null, token = null) => {
        try {
            const params = verificationStatus ? { verification_status: verificationStatus } : {};
            const headers = token ? { Authorization: `Bearer ${token}` } : {};
            const response = await API.get('/loan-officers/', { params, headers });
            
            return {
                success: true,
                count: response.data.count,
                officers: response.data.loan_officers
            };
        } catch (error) {
            const parsedError = FirebaseErrorHandler.parseError(error);
            FirebaseErrorHandler.logError(error, 'get-all-officers');
            return {
                success: false,
                error: parsedError.message,
                code: parsedError.code
            };
        }
    },

    /**
     * Update verification status (admin only)
     * @param {number} userId - User ID
     * @param {string} newStatus - New status (approved|rejected|pending)
     * @param {string} note - Optional verification note
     * @param {string} token - Bearer token
     * @returns {Promise<Object>}
     */
    updateVerificationStatus: async (userId, newStatus, note = '', token = null) => {
        try {
            const headers = token ? { Authorization: `Bearer ${token}` } : {};
            const response = await API.post(`/update-verification-status/${userId}/`, {
                verification_status: newStatus,
                verification_note: note
            }, { headers });

            return {
                success: true,
                message: response.data.message,
                data: {
                    status: response.data.verification_status,
                    verifiedAt: response.data.verified_at,
                    note: response.data.verification_note
                }
            };
        } catch (error) {
            const parsedError = FirebaseErrorHandler.parseError(error);
            FirebaseErrorHandler.logError(error, 'update-verification-status');
            return {
                success: false,
                error: parsedError.message,
                code: parsedError.code
            };
        }
    },

    /**
     * Check if a user is under verification (pending status)
     * @param {Object} user - User object with loan_officer_profile
     * @returns {boolean}
     */
    isUnderVerification: (user) => {
        return user?.loan_officer_profile?.verification_status === 'pending';
    },

    /**
     * Check if a user's verification was rejected
     * @param {Object} user - User object with loan_officer_profile
     * @returns {boolean}
     */
    isRejected: (user) => {
        return user?.loan_officer_profile?.verification_status === 'rejected';
    },

    /**
     * Check if a user is verified and approved
     * @param {Object} user - User object with loan_officer_profile
     * @returns {boolean}
     */
    isApproved: (user) => {
        return user?.loan_officer_profile?.verification_status === 'approved';
    },

    /**
     * Get verification status display text
     * @param {string} status - Verification status
     * @returns {string} - User-friendly status text
     */
    getStatusDisplayText: (status) => {
        const statusMap = {
            'pending': 'Under Verification',
            'approved': 'Verified',
            'rejected': 'Verification Failed'
        };
        return statusMap[status] || 'Unknown';
    },

    /**
     * Get verification status badge color
     * @param {string} status - Verification status
     * @returns {string} - CSS color class
     */
    getStatusColor: (status) => {
        const colorMap = {
            'pending': 'bg-yellow-100 text-yellow-800',
            'approved': 'bg-green-100 text-green-800',
            'rejected': 'bg-red-100 text-red-800'
        };
        return colorMap[status] || 'bg-gray-100 text-gray-800';
    }
};

export default VerificationAPI;
