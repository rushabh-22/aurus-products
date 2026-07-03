import { useState, useEffect } from 'react';
import { useAuth } from '@/context/AuthContext';
import { API } from '@/utils/API';
import { geist, manrope } from '@/utils/fonts';
import styles from '@/styles/verificationPending.module.css';
import RegisterForm from '@/components/agent-onboarding/RegisterForm';

const VerificationPending = ({ email, status, note }) => {
    const { user } = useAuth();
    const [userDetails, setUserDetails] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [refreshing, setRefreshing] = useState(false);
    const [showUpdateForm, setShowUpdateForm] = useState(false);

    // Fetch user details on mount
    useEffect(() => {
        const fetchUserDetails = async () => {
            try {
                setLoading(true);
                // Try to get details from user data if available
                const storedUser = localStorage.getItem('pendingUser');
                let parsedUser = storedUser ? JSON.parse(storedUser) : null;

                // If pending user lacks id but auth user is present, merge in the id
                if (parsedUser && !parsedUser.id && user?.id) {
                    parsedUser = { ...parsedUser, id: user.id };
                    localStorage.setItem('pendingUser', JSON.stringify(parsedUser));
                }

                // If nothing is stored yet, fall back to the current auth user
                if (!parsedUser && user) {
                    parsedUser = {
                        id: user.id,
                        email: user.email,
                        verification_status: user?.loan_officer_profile?.verification_status || 'pending',
                        verification_note: user?.loan_officer_profile?.verification_note,
                    };
                    localStorage.setItem('pendingUser', JSON.stringify(parsedUser));
                }

                if (parsedUser) {
                    setUserDetails(parsedUser);
                    setLoading(false);
                    return;
                }
                setLoading(false);
            } catch (err) {
                console.error('Error fetching user details:', err);
                setError('Failed to load details');
                setLoading(false);
            }
        };

        fetchUserDetails();
    }, [email, user]);

    const handleRefreshStatus = async () => {
        try {
            setRefreshing(true);
            setError(null);

            if (!userDetails?.id) {
                setError('Missing user information. Please sign in again.');
                setRefreshing(false);
                return;
            }
            
            // Call API to check current verification status
            const res = await API.get(`/verification-status/${userDetails?.id}/`, {
                headers: {
                    Authorization: `Bearer ${localStorage.getItem('accessToken')}`
                }
            });

            const newStatus = res.data.verification_status;
            const newNote = res.data.verification_note;

            if (newStatus === 'approved') {
                const clearedUser = { ...(userDetails || {}), verification_status: 'approved', verification_note: newNote };
                localStorage.setItem('pendingUser', JSON.stringify(clearedUser));
                localStorage.removeItem('pendingUser');
                window.location.href = '/share-invites';
            } else if (newStatus === 'rejected') {
                // Status changed to rejected
                setUserDetails(prev => ({
                    ...prev,
                    verification_status: 'rejected',
                    verification_note: newNote
                }));
                localStorage.setItem('pendingUser', JSON.stringify({
                    ...(userDetails || {}),
                    verification_status: 'rejected',
                    verification_note: newNote
                }));
            } else {
                setUserDetails(prev => ({ ...prev, verification_status: newStatus, verification_note: newNote }));
                localStorage.setItem('pendingUser', JSON.stringify({
                    ...(userDetails || {}),
                    verification_status: newStatus,
                    verification_note: newNote
                }));
            }
        } catch (err) {
            console.error('Error refreshing status:', err);
            setError('Failed to refresh status. Please try again later.');
        } finally {
            setRefreshing(false);
        }
    };

    const getStatusIcon = (verificationStatus) => {
        switch (verificationStatus) {
            case 'pending':
                return (
                    <div className={styles.spinnerIcon}>
                        <svg className={styles.spinner} fill="none" viewBox="0 0 24 24">
                            <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" opacity="0.25"></circle>
                            <path fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                        </svg>
                    </div>
                );
            case 'rejected':
                return (
                    <div className={styles.rejectedIcon}>
                        <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12"></path>
                        </svg>
                    </div>
                );
            default:
                return null;
        }
    };

    const verificationStatus = status || (userDetails?.verification_status) || 'pending';
    const verificationNote = note || userDetails?.verification_note;
    const displayEmail = email || userDetails?.email;
    const displayName = userDetails ? `${userDetails?.first_name || ''} ${userDetails?.last_name || ''}`.trim() : '';
    const companyName = user?.loan_officer_profile?.company_name || userDetails?.loan_officer_profile?.company_name;

    // Auto-poll status every 5 seconds while pending
    useEffect(() => {
        if (verificationStatus !== 'pending') return;
        const interval = setInterval(() => {
            if (!refreshing) {
                handleRefreshStatus();
            }
        }, 5000);
        return () => clearInterval(interval);
    }, [verificationStatus, refreshing]);

    if (loading) {
        return (
            <div className={styles.container}>
                <div className={styles.loadingContent}>
                    <div className={styles.spinner}>
                        <svg fill="none" viewBox="0 0 24 24">
                            <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" opacity="0.25"></circle>
                            <path fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                        </svg>
                    </div>
                    <p>Loading verification details...</p>
                </div>
            </div>
        );
    }

    return (
        <div className={styles.container}>
            <div className={styles.card}>
                <div className={styles.brandHeader}>
                    <div className={styles.brandMark}>Do</div>
                    <div>
                        <p className={styles.brandName}>DoKrunch LOS</p>
                        {displayName && <p className={styles.brandAgent}>{displayName}{companyName ? ` · ${companyName}` : ''}</p>}
                    </div>
                </div>

                {/* Icon */}
                <div className={styles.iconWrapper}>
                    {getStatusIcon(verificationStatus)}
                </div>

                {/* Title */}
                <h1 className={[styles.title, geist.className].join(' ')}>
                    {verificationStatus === 'pending' 
                        ? 'Verification In Progress'
                        : verificationStatus === 'rejected'
                        ? 'Verification Unsuccessful'
                        : 'Verification Complete'}
                </h1>

                {/* Message */}
                <div className={[styles.messageContainer, manrope.className].join(' ')}>
            {verificationStatus === 'pending' && (
                <>
                    <p className={styles.mainMessage}>
                        Your loan officer profile is currently under verification.
                    </p>
                    <p className={styles.detailMessage}>
                        You're already in the queue. If you need to correct details, use the update option below. This process typically takes 24-48 hours. You'll receive an email notification once the review is complete.
                    </p>
                    {verificationNote && (
                        <div className={styles.noteCard}>
                            <p className={styles.noteLabel}>Verification note</p>
                            <p className={styles.noteText}>{verificationNote}</p>
                        </div>
                    )}
                </>
            )}

                    {verificationStatus === 'rejected' && (
                        <>
                            <p className={styles.mainMessage}>
                                Your verification was not approved.
                            </p>
                            <p className={styles.detailMessage}>
                                {verificationNote || 'Your profile did not meet our verification requirements.'}
                            </p>
                            <p className={styles.contactMessage}>
                                If you have questions, please contact our support team at support@dokrunch.com
                            </p>
                        </>
                    )}

                    {verificationStatus === 'approved' && (
                        <>
                            <p className={styles.mainMessage}>
                                Your profile has been approved!
                            </p>
                            <p className={styles.detailMessage}>
                                Welcome to DoKrunch. You can now access all features of your loan officer dashboard.
                            </p>
                        </>
                    )}
                </div>

                {/* Email Display */}
                {displayEmail && (
                    <div className={styles.emailSection}>
                        <p className={styles.emailLabel}>Account Email:</p>
                        <p className={styles.emailValue}>{displayEmail}</p>
                    </div>
                )}

                {/* Verification Details */}
                {/* <div className={styles.detailsSection}>
                    <div className={styles.detailItem}>
                        <span className={styles.detailLabel}>Status:</span>
                        <span className={[styles.detailValue, styles[`status-${verificationStatus}`]].join(' ')}>
                            {verificationStatus.charAt(0).toUpperCase() + verificationStatus.slice(1)}
                        </span>
                    </div>
                </div> */}

                {/* Error Message */}
                {error && (
                    <div className={styles.errorBanner}>
                        <p>{error}</p>
                    </div>
                )}

                {/* Actions */}
                <div className={styles.actionsSection}>
                    {verificationStatus === 'pending' && (
                        <>
                            <button
                                onClick={handleRefreshStatus}
                                disabled={refreshing}
                                className={[styles.primaryButton, refreshing && styles.disabled].join(' ')}
                            >
                                Check Status
                            </button>
                            <button
                                onClick={() => setShowUpdateForm(prev => !prev)}
                                className={styles.secondaryButton}
                            >
                                {showUpdateForm ? 'Hide Update Form' : 'Update your details'}
                            </button>
                            <p className={styles.autoRefreshNote}>
                                Status updates automatically. Please check back later.
                            </p>
                        </>
                    )}

                    {verificationStatus === 'rejected' && (
                        <button
                            onClick={() => window.location.href = 'mailto:support@dokrunch.com'}
                            className={styles.primaryButton}
                        >
                            Contact Support
                        </button>
                    )}

                    {verificationStatus === 'approved' && (
                        <button
                            onClick={() => window.location.href = '/dashboard'}
                            className={styles.primaryButton}
                        >
                            Go to Dashboard
                        </button>
                    )}
                </div>

                {showUpdateForm && (
                    <div className={styles.updateFormWrapper}>
                        <div className={styles.updateFormHeader}>
                            <h3 className={[styles.updateTitle, geist.className].join(' ')}>Update your information</h3>
                            <p className={[styles.updateSubtitle, manrope.className].join(' ')}>
                                We pre-filled your previous submission. Email stays locked; update the rest and resubmit.
                            </p>
                        </div>
                        <RegisterForm
                            mode="update"
                            onClose={() => setShowUpdateForm(false)}
                        />
                    </div>
                )}

                {/* Info Box */}
                <div className={styles.infoBox}>
                    <p className={styles.infoTitle}>What to expect next?</p>
                    <ul className={styles.infoList}>
                        {verificationStatus === 'pending' && (
                            <>
                                <li>Our team will review your credentials</li>
                                <li>We'll verify your DRE and NMLS information</li>
                                <li>You'll receive an email with the outcome</li>
                                <li>Approval typically takes 24-48 hours</li>
                            </>
                        )}
                        {verificationStatus === 'rejected' && (
                            <>
                                <li>Review the reason provided above</li>
                                <li>Correct any issues with your credentials</li>
                                <li>Contact support for resubmission options</li>
                            </>
                        )}
                        {verificationStatus === 'approved' && (
                            <>
                                <li>Access your full dashboard</li>
                                <li>Generate referral links</li>
                                <li>Start managing loan applications</li>
                                <li>Share your referral code with borrowers</li>
                            </>
                        )}
                    </ul>
                </div>
            </div>
        </div>
    );
};

export default VerificationPending;
