import styles from '@/styles/home.module.css';
import { inter } from '@/utils/fonts';
import { useState, useEffect } from 'react';
import { useAuth } from '@/context/AuthContext';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faAngleDown, faShieldAlt, faEye, faEyeSlash } from '@fortawesome/free-solid-svg-icons';
import isEmail from 'validator/lib/isEmail';
import { isStrongPassword } from 'validator';
import { motion, AnimatePresence } from "motion/react";
import { useRouter } from 'next/router';
import AgentInfo from './AgentInfo';
import { toast } from 'react-toastify';

const minRequirements = {
    minLength: 8,
    minLowercase: 1,
    minUppercase: 1,
    minNumbers: 1,
    minSymbols: 1,
    returnScore: true
};
const allowedPattern = /^[A-Za-z0-9!@#$%^&*()_+[\]{}|;:'",.<>?/`~\\-]+$/;
const defaultMsg = `Password contains invalid characters. \n
Your password must be at least 8 characters long and include one uppercase letter, one lowercase letter, one number, one special character (symbol) and no spaces.`;

const PasswordStrengthBar = ({ score }) => {
    const getStrengthLabel = (score) => {
        if (score >= 40) return { label: "Strong", colorClass: styles.strong };
        if (score >= 30) return { label: "Medium", colorClass: styles.medium };
        if (score >= 20) return { label: "Weak", colorClass: styles.weak };
        return { label: "Very Weak", colorClass: styles["very-weak"] };
    };

    const { label, colorClass } = getStrengthLabel(score);

    return (
        <div className={styles["password-strength-container"]}>
            <h3 className={styles["password-strength-label"]}>Password strength</h3>
            <div className={styles["password-strength-bar"]}>
                <div
                    className={`${styles["password-strength-progress"]} ${colorClass}`}
                    style={{ width: `${Math.min(100, (score / 60) * 100)}%` }}
                ></div>
            </div>
            <h4 className={styles["password-strength-text"]}>{label}</h4>
        </div>
    );
};

const Register = ({ login }) => {

    const [firstname, setFirstName] = useState("");
    const [lastname, setLastName] = useState("");
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [confirm, setConfirm] = useState("");
    const [showPassword, setShowPassword] = useState(false);
    const [errorMessage, setErrorMessage] = useState(null);
    const [loading, setLoading] = useState(false);
    const [role, setRole] = useState('loan_applicant'); // Default role set to 'loan_applicant'
    const [passScore, setPassScore] = useState({
        minLength: false,
        minLowercase: false,
        minUppercase: false,
        minNumbers: false,
        minSymbols: false,
        score: 0,
        meetsRequirements: false
    });
    const { register, showAccessRequiredPopup } = useAuth();
    const router = useRouter();
    const ref = router.query.ref || null;

    const handleEmailInput = (email) => {
        setEmail(email);
        setErrorMessage(null);
    }

    const handlePassword = (password) => {
        if (password && !allowedPattern.test(password)) {
            setErrorMessage(defaultMsg);
            return;
        }

        const strengthScore = isStrongPassword(password.trim(), minRequirements);
        // Check if the password meets the minimum requirements
        const meetsRequirements = isStrongPassword(password.trim(), { ...minRequirements, returnScore: false });
        setPassword(password.trim());
        setPassScore(prev => ({
            ...prev,
            score: strengthScore,
            minLength: password.length >= 8,
            minLowercase: /[a-z]/.test(password),
            minUppercase: /[A-Z]/.test(password),
            minNumbers: /\d/.test(password),
            minSymbols: /[!@#$%^&*()_+[\]{}|;:'",.<>?/`~\\-]/.test(password),
            meetsRequirements
        }));
    }

    useEffect(() => {
        if (errorMessage === "Passwords do not match" && password === confirm) {
            setErrorMessage(null);
        }
    }, [password, confirm]);

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!ref) {
            toast.info('Contact your loan agent to register!')
            return;
        }
        if (!isEmail(email)) {
            setErrorMessage("Invalid Email");
            return
        } else if (password !== confirm) {
            setErrorMessage("Passwords do not match");
            return
        } else if (!passScore.meetsRequirements) {
            setErrorMessage(defaultMsg);
            return;
        }
        setShowPassword(false);
        setLoading(true);
        try {
            await register(email, password, firstname, lastname, role, ref);
        } catch (error) {
            console.error(error);
            // Check if it's a 422 error from the backend
            if (error.response && error.response.status === 422) {
                showAccessRequiredPopup();
                return;
            }
            setErrorMessage(error.message);
        } finally {
            setLoading(false);
        }
    }

    return (
        <section className={styles['login-section']}>
            <AgentInfo />
            <div className={[styles['login-form'], inter.className].join(' ')}>
                <h1>Welcome</h1>
                <p>Register with DoKrunch as a Loan Applicant</p>
                <form onSubmit={handleSubmit}>
                    <div className='flex flex-row w-full justify-between gap-[12px]'>
                        <div className={styles['form-group']}>
                            <label htmlFor="firstname">First Name</label>
                            <input
                                type="text"
                                required
                                maxLength={50}
                                className={styles['form-control']}
                                id="firstname"
                                name="firstname"
                                placeholder="First Name"
                                onChange={(e) => setFirstName(e.target.value)}
                                disabled={loading}
                            />
                        </div>
                        <div className={styles['form-group']}>
                            <label htmlFor="lastname">Last Name</label>
                            <input
                                type="text"
                                required
                                maxLength={50}
                                className={styles['form-control']}
                                id="lastname"
                                name="lastname"
                                placeholder="Last Name"
                                onChange={(e) => setLastName(e.target.value)}
                                disabled={loading}
                            />
                        </div>
                    </div>
                    <div className={styles['form-group']}>
                        <label htmlFor="email">Email address</label>
                        <input
                            type="email"
                            required
                            className={styles['form-control']}
                            id="email"
                            name="email"
                            placeholder="name@company.com"
                            onChange={(e) => handleEmailInput(e.target.value)}
                            disabled={loading}
                        />
                    </div>
                    <div className={styles['form-group']}>
                        <label htmlFor="password1">Password</label>
                        <div className='w-full relative'>
                            <input
                                type={showPassword ? "text" : "password"}
                                className={styles['form-control']}
                                id="password1"
                                placeholder="••••••••"
                                required
                                onChange={(e) => handlePassword(e.target.value)}
                                disabled={loading}
                            />
                            <FontAwesomeIcon
                                onClick={() => setShowPassword(prev => !prev)}
                                icon={showPassword ? faEye : faEyeSlash}
                                className={styles.eye}
                            />
                        </div>
                    </div>
                    <div className={styles['form-group']}>
                        <label htmlFor="password2">Confirm Password</label>
                        <input
                            type={showPassword ? "text" : "password"}
                            className={styles['form-control']}
                            id="password2"
                            placeholder="••••••••"
                            required
                            onChange={(e) => setConfirm(e.target.value)}
                            disabled={loading}
                        />
                    </div>
                    <div className={styles['password-strength-container']}>
                        <PasswordStrengthBar score={passScore.score} />
                        <AnimatePresence>
                            {!passScore.meetsRequirements && (
                                <motion.div
                                    className={styles["password-requirements"]}
                                    initial={{ height: 'auto' }}
                                    exit={{ height: 0 }}
                                >
                                    <span>Password must contain the following: </span>
                                    <div className={styles["password-requirement-item"]}>
                                        <span>{passScore.minLength ? '✅' : '⬜'} Minimum 8 character</span>
                                    </div>
                                    <div className={styles["password-requirement-item"]}>
                                        <span>{passScore.minLowercase ? '✅' : '⬜'} At least one lowercase letter</span>
                                    </div>
                                    <div className={styles["password-requirement-item"]}>
                                        <span>{passScore.minUppercase ? '✅' : '⬜'} At least one uppercase letter</span>
                                    </div>
                                    <div className={styles["password-requirement-item"]}>
                                        <span>{passScore.minNumbers ? '✅' : '⬜'} At least one number</span>
                                    </div>
                                    <div className={styles["password-requirement-item"]}>
                                        <span>{passScore.minSymbols ? '✅' : '⬜'} At least one symbol</span>
                                    </div>
                                </motion.div>
                            )}
                        </AnimatePresence>
                    </div>
                    {/* <div className={styles['role-selector']}>
                        <label htmlFor="role">Select your role</label>
                        <div className={styles['custom-select']}>
                            <select
                                id="role"
                                name="role"
                                className={styles['select-control']}
                                onChange={(e) => setRole(e.target.value)}
                                disabled={loading}
                            >
                                <option value="">Choose your role</option>
                                <option value="loan_processor" disabled>Loan Processor</option>
                                <option value="dokrunch_admin" disabled>DoKrunch Admin</option>
                                <option value="loan_officer" disabled>Loan Officer</option>
                                <option value="loan_administrator" disabled>Loan Administrator</option>
                                <option value="loan_applicant" >Loan Applicant</option>
                                <option value="client_admin" disabled>Client Admin</option>
                            </select>
                            <FontAwesomeIcon icon={faAngleDown} />
                        </div>
                    </div> */}
                    {errorMessage && (
                        <div className={styles['error-message']}>
                            {errorMessage}
                        </div>
                    )}
                    <div className={styles['form-check']}>
                        <div className={styles['remember-me']}>
                            <input type="checkbox" className={styles['form-check-input']} id="remember" defaultChecked />
                            <label className={styles['form-check-label']} htmlFor="remember">Remember me</label>
                        </div>
                        <div className={styles['forgot-password']}>
                            <a href="#">Forgot password?</a>
                        </div>
                    </div>
                    <button type="submit" disabled={loading}>
                        {loading
                            ? (
                                <div className={styles['loading-indicator']}>
                                    Registering...
                                    <div className='spinner' style={{ width: '25px', height: '25px' }} />
                                </div>
                            )
                            : 'Register'
                        }
                    </button>
                </form>
                <div className={styles['security-badge']}>
                    <FontAwesomeIcon icon={faShieldAlt} />
                    <span>Secure, encrypted connection</span>
                </div>
                <div className={styles['login-footer']}>
                    <p> Already Signed up? <a onClick={login}>Sign In</a></p>
                </div>
            </div>
        </section>
    )
}

export default Register
