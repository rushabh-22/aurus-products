import { useState, useMemo, useEffect } from 'react';
import Head from 'next/head';
import styles from '@/styles/agentOnboarding.module.css';
import { signInWithPopup, GoogleAuthProvider } from 'firebase/auth';
import { auth } from '@/utils/firebase';
import { useAuth } from '@/context/AuthContext';
import Login from '@/components/agent-onboarding/Login';
import ManualRegister from '@/components/agent-onboarding/ManualRegister';
import AdditionalRegister from '@/components/agent-onboarding/AdditionalRegister';
import RegisterForm from '@/components/agent-onboarding/RegisterForm';
import { geist, manrope } from '@/utils/fonts';
import FirebaseErrorHandler from '@/utils/firebaseErrorHandler';
import { toast } from 'react-toastify';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faXmark } from '@fortawesome/free-solid-svg-icons';
import { roleNames } from '@/utils/lib';

const AGENT_ONBOARDING_FAILED_KEY = 'agentOnboardingFailed';

const setAgentOnboardingFailed = () => {
    if (typeof window === 'undefined') return;
    try {
        window.sessionStorage.setItem(AGENT_ONBOARDING_FAILED_KEY, '1');
    } catch {}
};

const clearAgentOnboardingFailure = () => {
    if (typeof window === 'undefined') return;
    try {
        window.sessionStorage.removeItem(AGENT_ONBOARDING_FAILED_KEY);
    } catch {}
};

const AgentOnboardingFlow = ({ variant = 'page', onClose }) => {
    const [showManualForm, setShowManualForm] = useState('pending');
    const [registrationType, setRegistrationType] = useState('individual');
    const {
        user,
        socialLoginWithTokenForAgent,
        cancelLoanOfficerOnboarding,
        getLoanOfficerOnboardingFallbackRole,
    } = useAuth();
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const [closing, setClosing] = useState(false);

    const activeRole = user?.activeRole || user?.role?.[0] || null;
    const needsLoanOfficerProfile = activeRole === 'loan_officer' && !user?.loan_officer_profile;
    const isOrganization = registrationType === 'organization';
    const fallbackRole = needsLoanOfficerProfile ? getLoanOfficerOnboardingFallbackRole(user) : null;
    const canExitMissingProfileFlow = Boolean(needsLoanOfficerProfile && fallbackRole);

    useEffect(() => {
        if (needsLoanOfficerProfile && registrationType !== 'individual') {
            setRegistrationType('individual');
        }
    }, [needsLoanOfficerProfile, registrationType]);

    const headingText = useMemo(() => (
        needsLoanOfficerProfile
            ? (canExitMissingProfileFlow ? 'Finish Loan Officer Setup' : 'Complete Loan Officer Profile')
            : (isOrganization ? 'Company Registration' : 'Loan Agent Registration')
    ), [canExitMissingProfileFlow, isOrganization, needsLoanOfficerProfile]);

    const subheadingText = useMemo(() => (
        needsLoanOfficerProfile
            ? (
                canExitMissingProfileFlow
                    ? 'Complete this one-time setup to access the loan officer workspace, or return to your previous role.'
                    : 'Add the required details to activate your loan officer tools.'
            )
            : (
                isOrganization
                    ? 'Set up your organization admin access and manage your team.'
                    : 'Join DoKrunch LOS and start generating qualified leads.'
            )
    ), [canExitMissingProfileFlow, isOrganization, needsLoanOfficerProfile]);

    const pageTitle = useMemo(() => (
        needsLoanOfficerProfile
            ? 'Loan Officer Profile - DoKrunch LOS'
            : (isOrganization
                ? 'Company Registration - DoKrunch LOS'
                : 'Loan Agent Registration - DoKrunch LOS')
    ), [isOrganization, needsLoanOfficerProfile]);

    const handleGoogleSignIn = async () => {
        setLoading(true);
        setError(null);
        clearAgentOnboardingFailure();

        try {
            const provider = new GoogleAuthProvider();
            provider.setCustomParameters({
                prompt: 'select_account'
            });

            const result = await signInWithPopup(auth, provider);
            const idToken = await result.user.getIdToken(true);

            if (idToken) {
                const response = await socialLoginWithTokenForAgent(idToken, registrationType || 'individual', {
                    suppressRedirect: true,
                    suppressVerificationHold: true,
                });
                if (response?.status === 'verification-hold') {
                    const hasSeen = typeof window !== 'undefined' && localStorage.getItem('verificationNoticeStage') === 'repeat';
                    setError({
                        title: 'Verification in progress',
                        message: hasSeen
                            ? 'Your account is still being verified. We will email you once it is approved. Need help? support@aurus.ai.'
                            : 'Thanks for your patience—your account is being verified. We will email you once it is approved.',
                        retryable: false
                    });
                    return;
                }
                setShowManualForm('additional');
            }
        } catch (error) {
            setAgentOnboardingFailed();
            const parsedError = FirebaseErrorHandler.parseError(error);

            FirebaseErrorHandler.logError(error, 'google-signin');

            if (error.code === 'auth/popup-closed-by-user' ||
                error.code === 'auth/cancelled-popup-request') {
                return null;
            }

            setError({
                title: parsedError.title,
                message: parsedError.message,
                retryable: parsedError.retryable
            });

            if (typeof toast !== 'undefined') {
                toast.error(parsedError.message);
            }

            console.error('Error signing in with Google:', {
                code: error.code,
                message: error.message,
                parsedError
            });
        } finally {
            setLoading(false);
        }
    };

    const handleRetry = () => {
        setError(null);
        handleGoogleSignIn();
    };

    const handleDismissError = () => {
        setError(null);
    };

    const handleClose = async () => {
        if (closing) return;
        setClosing(true);
        try {
            if (canExitMissingProfileFlow) {
                const exited = await cancelLoanOfficerOnboarding();
                if (!exited && typeof onClose === 'function') {
                    await onClose();
                }
                return;
            }

            if (typeof onClose === 'function') {
                await onClose();
            }
        } finally {
            setClosing(false);
        }
    };

    const containerClass = variant === 'modal' ? styles.modalContainer : styles.agentContainer;

    return (
        <>
            {variant === 'page' && (
                <Head>
                    <title>{pageTitle}</title>
                </Head>
            )}
            <div className={containerClass}>
                <div>
                    <div className={styles.flowHeader}>
                        <div className="text-center">
                            <h1 className={["font-heading text-3xl font-bold text-gray-900", geist.className].join(' ')}>
                                {headingText}
                            </h1>
                            <p className={["mt-2 text-sm text-gray-600", manrope.className].join(' ')}>
                                {subheadingText}
                            </p>
                        </div>
                        {variant === 'modal' && (showManualForm !== 'additional' || registrationType === 'individual') && (
                            <button
                                type="button"
                                className={styles.modalClose}
                                onClick={handleClose}
                                aria-label="Close onboarding"
                                disabled={closing}
                            >
                                <FontAwesomeIcon icon={faXmark} />
                            </button>
                        )}
                    </div>
                    {canExitMissingProfileFlow && (
                        <div className={styles.roleTransitionCard}>
                            <div>
                                <p className={styles.roleTransitionEyebrow}>Role switch detected</p>
                                <h2 className={["font-heading text-lg font-semibold text-slate-900", geist.className].join(' ')}>
                                    {roleNames[fallbackRole] || fallbackRole} to {roleNames.loan_officer}
                                </h2>
                                <p className={["mt-2 text-sm text-slate-600", manrope.className].join(' ')}>
                                    Your admin account already exists. Finish the loan officer profile once, or close this screen and return to your previous workspace.
                                </p>
                            </div>
                            <button
                                type="button"
                                className={styles.roleTransitionButton}
                                onClick={handleClose}
                                disabled={closing}
                            >
                                {closing ? 'Returning...' : `Return to ${roleNames[fallbackRole] || fallbackRole}`}
                            </button>
                        </div>
                    )}
                    {!needsLoanOfficerProfile && (
                        <div className={styles.registrationTypeSelector}>
                            <label
                                className={[
                                    styles.registrationTypeOption,
                                    registrationType === 'individual' ? styles.registrationTypeOptionActive : ''
                                ].join(' ')}
                            >
                                <input
                                    type="radio"
                                    name="registrationType"
                                    value="individual"
                                    checked={registrationType === 'individual'}
                                    onChange={() => setRegistrationType('individual')}
                                />
                                Individual
                            </label>
                            <label
                                className={[
                                    styles.registrationTypeOption,
                                    registrationType === 'organization' ? styles.registrationTypeOptionActive : ''
                                ].join(' ')}
                            >
                                <input
                                    type="radio"
                                    name="registrationType"
                                    value="organization"
                                    checked={registrationType === 'organization'}
                                    onChange={() => setRegistrationType('organization')}
                                />
                                Organization
                            </label>
                        </div>
                    )}

                    {error && (
                        <div className={styles.errorBanner}>
                            <div className={styles.errorContent}>
                                <div className={styles.errorIcon}>
                                    <svg fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4v2m0 0v.001M12 19a7 7 0 100-14 7 7 0 000 14zm0-13a1 1 0 00-1 1v4a1 1 0 102 0V10a1 1 0 00-1-1z"></path>
                                    </svg>
                                </div>
                                <div className={styles.errorMessage}>
                                    <h3 className={styles.errorTitle}>{error.title}</h3>
                                    <p className={styles.errorDescription}>{error.message}</p>
                                </div>
                                <div className={styles.errorActions}>
                                    <button
                                        type="button"
                                        onClick={handleDismissError}
                                        className={styles.errorDismiss}
                                    >
                                        ✕
                                    </button>
                                </div>
                            </div>
                            {error.retryable && (
                                <button
                                    type="button"
                                    onClick={handleRetry}
                                    className={styles.retryButton}
                                >
                                    Retry
                                </button>
                            )}
                        </div>
                    )}

                    {needsLoanOfficerProfile ? (
                        <RegisterForm
                            registrationType="individual"
                            skipPlanStep
                            onClose={canExitMissingProfileFlow || variant === 'modal' ? handleClose : undefined}
                            onComplete={variant === 'modal' ? onClose : undefined}
                        />
                    ) : (
                        showManualForm === 'manual'
                            ? (
                                <ManualRegister
                                    handleGoogleSignIn={handleGoogleSignIn}
                                    loading={loading}
                                    registrationType={registrationType}
                                    onComplete={variant === 'modal' ? onClose : undefined}
                                />
                            ) : showManualForm === 'additional'
                                ? (
                                    <AdditionalRegister
                                        registrationType={registrationType}
                                        onComplete={variant === 'modal' ? onClose : undefined}
                                        onClose={variant === 'modal' ? onClose : undefined}
                                    />
                                )
                                : (
                                    <Login
                                        setShowManualForm={setShowManualForm}
                                        handleGoogleSignIn={handleGoogleSignIn}
                                        loading={loading}
                                    />
                                )
                    )}
                </div>
            </div>
        </>
    );
};

export default AgentOnboardingFlow;
