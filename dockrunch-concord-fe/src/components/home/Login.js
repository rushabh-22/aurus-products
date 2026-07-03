import styles from '@/styles/home.module.css';
import { inter } from '@/utils/fonts';
import { useEffect, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { auth } from '@/utils/firebase';
import { signInWithPopup, GoogleAuthProvider } from 'firebase/auth';
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faEye, faEyeSlash, faShieldAlt, faGlobe, faLock } from "@fortawesome/free-solid-svg-icons";
import isEmail from 'validator/lib/isEmail';
import { library } from '@fortawesome/fontawesome-svg-core';
import { faGoogle, faLinkedin, faMicrosoft } from '@fortawesome/free-brands-svg-icons';
import { useRouter } from 'next/router';
import AgentInfo from './AgentInfo';
import AgentOnboardingFlow from '@/components/agent-onboarding/AgentOnboardingFlow';

library.add(faGoogle, faLinkedin, faMicrosoft);

const Login = ({ register, onAgentOnboardingToggle }) => {

    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [showPassword, setShowPassword] = useState(false);
    const [errorMessage, setErrorMessage] = useState(null);
    const [loading, setLoading] = useState(false);
    const [showAgentOnboarding, setShowAgentOnboarding] = useState(false);
    const { login, socialLoginWithToken, showAccessRequiredPopup, discardPendingSocialRegistration } = useAuth();
    const router = useRouter();
    const ref = router.query.ref || null;

    useEffect(() => {
        if (typeof onAgentOnboardingToggle === 'function') {
            onAgentOnboardingToggle(showAgentOnboarding);
        }

        return () => {
            if (typeof onAgentOnboardingToggle === 'function') {
                onAgentOnboardingToggle(false);
            }
        };
    }, [showAgentOnboarding, onAgentOnboardingToggle]);

    const handleEmailInput = (email) => {
        setEmail(email);
        setErrorMessage(null);
    }

    const handleGoogleSignIn = async () => {
        setLoading(true);
        try {
            const provider = new GoogleAuthProvider();
            provider.setCustomParameters({
                prompt: 'select_account'
            });
            const result = await signInWithPopup(auth, provider);
            const idToken = await result.user.getIdToken(true);
            if (idToken) {
                const response = await socialLoginWithToken(idToken, ref);
                if (response?.status === 'verification-hold') {
                    const hasSeen = typeof window !== 'undefined' && localStorage.getItem('verificationNoticeStage') === 'repeat';
                    setErrorMessage(
                        hasSeen
                            ? 'Your account is still being verified. We will email you once it is approved. Need help? support@aurus.ai.'
                            : 'Thanks for your patience—your account is being verified. We will email you once it is approved.'
                    );
                    return;
                }
            }
        } catch (error) {
            if (error.code === 'auth/popup-closed-by-user') {
                return null;
            }

            // Check if it's a 422 error from the backend
            if (error.response && error.response.status === 422) {
                showAccessRequiredPopup();
                return;
            }

            console.error('Error signing in with Google:', error);
            // Handle other errors here
        } finally {
            setLoading(false);
        }
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!isEmail(email)) {
            setErrorMessage("Invalid Email");
            return
        }
        setShowPassword(false);
        setLoading(true);
        try {
            const message = await login(email, password);
            if (message?.status === 'verification-hold') {
                const hasSeen = typeof window !== 'undefined' && localStorage.getItem('verificationNoticeStage') === 'repeat';
                setErrorMessage(
                    hasSeen
                        ? 'Your account is still being verified. We will email you once it is approved. Need help? support@aurus.ai.'
                        : 'Thanks for your patience—your account is being verified. We will email you once it is approved.'
                );
                return;
            }

            const statusCode = message?.status || message?.response?.status;
            if (statusCode && statusCode !== 200) {
                setErrorMessage(message?.response?.data?.error || 'Unable to sign in. Please try again.');
            }
        } catch (error) {
            console.error(error);
        } finally {
            setLoading(false);
        }
    }

    const handleCloseAgentOnboarding = async () => {
        await discardPendingSocialRegistration();
        setShowAgentOnboarding(false);
    };

    return (
        <section className={styles['login-section']}>
            <AgentInfo />
            <div className={[styles['login-form'], inter.className].join(' ')}>
                <h1>Welcome back</h1>
                <p className=' font-medium'>Sign in to access your DoKrunch dashboard</p>
                <form onSubmit={handleSubmit}>
                    <div className={styles['form-group']}>
                        <label htmlFor="email">Email address</label>
                        <input
                            type="email"
                            className={styles['form-control']}
                            id="email"
                            name="email"
                            placeholder="name@company.com"
                            required
                            onChange={(e) => handleEmailInput(e.target.value)}
                            disabled={loading}
                        />
                        {errorMessage && <div>{errorMessage}</div>}
                    </div>
                    <div className={styles['form-group']}>
                        <label htmlFor="password">Password</label>
                        <div className='w-full relative'>
                            <input
                                type={showPassword ? "text" : "password"}
                                className={styles['form-control']}
                                id="password"
                                placeholder="••••••••"
                                required
                                onChange={(e) => setPassword(e.target.value)}
                                disabled={loading}
                            />
                            <FontAwesomeIcon
                                onClick={() => setShowPassword(prev => !prev)}
                                icon={showPassword ? faEye : faEyeSlash}
                                className={styles.eye}
                            />
                        </div>
                    </div>
                    {errorMessage && (
                        <div className={styles['error-message']}>
                            {errorMessage}
                        </div>
                    )}
                    <div className={styles['form-check']}>
                        <div className={styles['remember-me']}>
                            <input
                                type="checkbox"
                                className={styles['form-check-input']}
                                id="remember"
                                defaultChecked
                                disabled={loading}
                            />
                            <label className={styles['form-check-label']} htmlFor="remember">Remember me</label>
                        </div>
                        <div className={styles['forgot-password']}>
                            <a href="#">Forgot password?</a>
                        </div>
                    </div>
                   <div className=' flex flex-row gap-2'>
                     <button type="submit" disabled={loading} className='inline-flex font-bold items-center justify-center gap-2 cursor-pointer px-5 py-2.5 text-[0.95rem] leading-[1.5] rounded-md transition-all duration-200 w-full text-[var(--newPBg)] bg-[var(--newSBg)] '>
                        {loading
                            ? (
                                <div className={styles['loading-indicator']}>
                                    Signing in...
                                    {/* <div className='spinner' style={{ width: '25px', height: '25px' }} /> */}
                                </div>
                            )
                            : 'Sign In'
                        }
                    </button>
                    <button onClick={register} disabled={loading} className=' inline-flex font-bold items-center justify-center gap-2 cursor-pointer px-5 py-2.5 text-[0.95rem] leading-[1.5] rounded-md transition-all duration-200 w-full text-white bg-[var(--newPBg)]'>
                        Create account
                    </button>
                   </div>
                    <div className=' m-4  flex flex-row justify-center gap-2 text-base items-center text-gray-500'>
                      <div className=' border-[1px] w-full' /> <span> or </span><div /><div className=' border-[1px] w-full' /> 
                    </div>
                    <div className={styles['social-buttons']}>
                        <button
                            // type="submit"
                            // className={styles['social-btn'] + ' ' + styles['google']}
                            onClick={handleGoogleSignIn}
                            disabled={loading}
                            className=' inline-flex font-bold bg-white border-[3px] text-danger border-danger items-center justify-center gap-2 cursor-pointer px-4 py-2 hover:bg-danger hover:text-white text-[1.10rem] leading-[1.5] rounded-md transition-all duration-400 w-full '
                        >
                            <FontAwesomeIcon icon={['fab', 'google']} />
                            Sign in with Google
                        </button>
                        {/* <button
                            type="button"
                            className={styles['social-btn'] + ' ' + styles['linkedin']}
                            // onClick={handleLinkedInSignIn} // Implement this handler
                            disabled={loading}
                        >
                            <FontAwesomeIcon icon={['fab', 'linkedin']} />
                            Sign in with LinkedIn
                        </button>
                        <button
                            type="button"
                            className={styles['social-btn'] + ' ' + styles['microsoft']}
                            // onClick={handleMicrosoftSignIn} // Implement this handler
                            disabled={loading}
                        >
                            <FontAwesomeIcon icon={['fab', 'microsoft']} />
                            Sign in with Microsoft
                        </button> */}
                    </div>
                </form>
                
                {/* <div className={styles['login-footer']}>
                    {!ref
                        ? (
                            <p>Don't have an account?
                                <a onClick={register}> Register using email</a>
                            </p>
                        ) : (
                            <p>Don't have an account?
                                <span> Contact your Loan Agent</span>
                            </p>
                        )
                    }
                </div> */}
                <div className={styles['login-footer']}>
                    <button onClick={() => setShowAgentOnboarding(true)} disabled={loading} className=' inline-flex font-bold items-center justify-center gap-2 cursor-pointer px-5 py-2.5 text-[0.95rem] leading-[1.5] rounded-md transition-all duration-200 w-full text-white bg-[var(--newPBg)]'>
                        Register as Loan Agent
                    </button>
                    {/* <p>Loan Agent? <a onClick={() => setShowAgentOnboarding(true)}>Register here!</a></p> */}
                </div>
                <div className={styles['security-badge']}>
                    <FontAwesomeIcon icon={faLock} />
                    <span>Secure, encrypted connection</span>
                </div>
            </div>
            {showAgentOnboarding && (
                <div
                    className={styles.agentModalBackdrop}
                    onClick={handleCloseAgentOnboarding}
                >
                    <div
                        className={styles.agentModal}
                        onClick={(event) => event.stopPropagation()}
                    >
                        <AgentOnboardingFlow
                            variant="modal"
                            onClose={handleCloseAgentOnboarding}
                        />
                    </div>
                </div>
            )}
        </section>
    )
}

export default Login
