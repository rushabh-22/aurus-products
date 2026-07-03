import { useState, useEffect, useRef } from 'react';
import styles from '@/styles/agentOnboarding.module.css';
import { geist, manrope } from '@/utils/fonts';
import { useAuth } from '@/context/AuthContext';
import { formatPhoneNumber } from '@/utils/lib';
import { toast } from 'react-toastify';
import { PricingAPI } from '@/utils/API';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCloudUploadAlt, faXmark } from '@fortawesome/free-solid-svg-icons';
import OnboardingPlanStep from './OnboardingPlanStep';

const ONBOARDING_PRODUCT_SLUG =
    String(process.env.NEXT_PUBLIC_PRODUCT_SLUG || 'loan').trim().toLowerCase() === 'concord'
        ? 'loan'
        : String(process.env.NEXT_PUBLIC_PRODUCT_SLUG || 'loan').trim().toLowerCase();

const RegisterForm = ({
    mode = 'create',
    registrationType = 'individual',
    onComplete,
    onClose,
    disableInternalScroll = false,
    skipPlanStep = false,
}) => {

    const { user, agentRegister, completeAgentProfile, updateAgentProfile, completeOrganizationProfile } = useAuth();
    const isOrganization = registrationType === 'organization';
    const [isPendingPrefill, setIsPendingPrefill] = useState(false);
    const [logoPreview, setLogoPreview] = useState(null);
    const [logoFile, setLogoFile] = useState(null);
    const [isLogoDragging, setIsLogoDragging] = useState(false);
    const logoInputRef = useRef(null);

    const [formData, setFormData] = useState({
        fullName: user ? `${user?.first_name} ${user?.last_name}` : '',
        email: user?.email ? user?.email : '',
        phone: user?.phone ? user?.phone : '',
        dreNumber: '',
        dreExpiry: '',
        nmlsId: '',
        businessAddress: '',
        companyName: '',
        password: '',
        confirmPassword: '',
        terms: false,
    });

    useEffect(() => {
        const storedPending = typeof window !== 'undefined' ? localStorage.getItem('pendingUser') : null;
        const pendingUser = storedPending ? JSON.parse(storedPending) : null;
        const profile = pendingUser?.loan_officer_profile || user?.loan_officer_profile;

        if (pendingUser) {
            setIsPendingPrefill(true);
        }

        const fullNameFromUser = user ? `${user?.first_name || ''} ${user?.last_name || ''}`.trim() : '';
        const fullNameFromPending = pendingUser ? `${pendingUser?.first_name || ''} ${pendingUser?.last_name || ''}`.trim() : '';

        setFormData(prevData => ({
            ...prevData,
            fullName: fullNameFromPending || fullNameFromUser || prevData.fullName,
            email: pendingUser?.email || user?.email || prevData.email,
            phone: pendingUser?.phone || user?.phone || prevData.phone,
            dreNumber: profile?.dre_number || prevData.dreNumber,
            dreExpiry: profile?.dre_expiry || prevData.dreExpiry,
            nmlsId: profile?.nmls_id || prevData.nmlsId,
            businessAddress: profile?.business_address || prevData.businessAddress,
            companyName: profile?.company_name || prevData.companyName,
        }));

        if (!logoPreview && user?.company_logo) {
            setLogoPreview(user.company_logo);
        }
    }, [user]);

    const [validation, setValidation] = useState({
        dre: { status: '', message: '' },
        nmls: { status: '', message: '' },
        password: { message: '' },
    });
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [showPlanStep, setShowPlanStep] = useState(false);
    const requiresPassword = mode !== 'update' && user === null;
    const passwordsMismatch = requiresPassword
        && Boolean(formData.password || formData.confirmPassword)
        && formData.password !== formData.confirmPassword;

    const handleInputChange = (e) => {
        const { name, value, type, checked } = e.target;

        if (name === 'phone') {
            // Format phone number as user types
            const formattedPhone = formatPhoneNumber(value);
            setFormData(prev => ({ ...prev, [name]: formattedPhone }));
        } else {
            setFormData(prev => ({ ...prev, [name]: type === 'checkbox' ? checked : value }));
        }
    };

    const setLogoFromFile = (file) => {
        if (!file) return;
        if (!file.type.startsWith('image/')) {
            toast.info('Please upload a valid image file for the logo.');
            return;
        }
        const reader = new FileReader();
        reader.onload = (e) => {
            setLogoPreview(e.target?.result || null);
            setLogoFile(file);
        };
        reader.readAsDataURL(file);
    };

    const handleLogoChange = (event) => {
        const file = event.target.files?.[0];
        setLogoFromFile(file);
    };

    const handleLogoDragOver = (e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
        setIsLogoDragging(true);
    };

    const handleLogoDragLeave = (e) => {
        e.preventDefault();
        setIsLogoDragging(false);
    };

    const handleLogoDrop = (e) => {
        e.preventDefault();
        setIsLogoDragging(false);
        const file = e.dataTransfer.files?.[0];
        setLogoFromFile(file);
        if (logoInputRef.current) {
            logoInputRef.current.value = '';
        }
    };

    const removeLogo = (e) => {
        e?.preventDefault();
        e?.stopPropagation();
        setLogoPreview(null);
        setLogoFile(null);
        if (logoInputRef.current) {
            logoInputRef.current.value = '';
        }
    };

    const uploadLogoIfNeeded = async () => {
        if (!logoFile) return null;
        const reader = new FileReader();
        const fileData = await new Promise((resolve, reject) => {
            reader.onload = (e) => resolve(e.target.result);
            reader.onerror = (e) => reject(e);
            reader.readAsDataURL(logoFile);
        });
        const res = await fetch('/api/upload-to-cloudinary', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ data: fileData }),
        });
        const data = await res.json();
        if (!res.ok || !data?.url) {
            throw new Error(data?.error || 'Logo upload failed');
        }
        return data.url;
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (validation.password.message && mode !== 'update') return;
        if (requiresPassword && !formData.password) {
            toast.error('Password is required.');
            return;
        }
        if (requiresPassword && passwordsMismatch) {
            toast.error('Passwords do not match.');
            return;
        }
        setIsSubmitting(true);
        if (typeof window !== 'undefined') {
            try {
                window.sessionStorage.removeItem('agentOnboardingFailed');
            } catch {}
        }
        try {
            const nameParts = formData.fullName.trim().split(/\s+/);
            const firstName = nameParts[0] || '';
            const lastName = nameParts.length > 1 ? nameParts.slice(1).join(' ') : '';
            const logoUrl = await uploadLogoIfNeeded();
            const shouldAdvanceToPlanStep = !skipPlanStep && mode !== 'update';
            if (mode === 'update') {
                if (logoUrl) {
                    await PricingAPI.post('/update-logo/', {
                        url: logoUrl,
                        company_name: formData.companyName,
                        product_slug: ONBOARDING_PRODUCT_SLUG,
                    });
                }
                await updateAgentProfile(formData);
            } else if (user) {
                if (isOrganization) {
                    await completeOrganizationProfile({
                        companyName: formData.companyName,
                        logoUrl,
                    }, shouldAdvanceToPlanStep ? {
                        suppressRedirect: true,
                        suppressVerificationHold: true,
                    } : undefined);
                } else {
                    if (logoUrl) {
                        await PricingAPI.post('/update-logo/', {
                            url: logoUrl,
                            company_name: formData.companyName,
                            product_slug: ONBOARDING_PRODUCT_SLUG,
                        });
                    }
                    await completeAgentProfile(
                        formData,
                        shouldAdvanceToPlanStep ? {
                            suppressRedirect: true,
                            suppressVerificationHold: true,
                        } : undefined
                    );
                }
            } else {
                await agentRegister({
                    first_name: firstName,
                    last_name: lastName,
                    email: formData.email,
                    role: isOrganization ? 'client_admin' : 'loan_officer',
                    registration_type: isOrganization ? 'organization' : 'individual',
                    phone: formData.phone,
                    dre_number: isOrganization ? undefined : formData.dreNumber,
                    dre_expiry: isOrganization ? undefined : formData.dreExpiry,
                    nmls_id: isOrganization ? undefined : formData.nmlsId,
                    business_address: isOrganization ? undefined : formData.businessAddress,
                    company_name: isOrganization ? formData.companyName : undefined,
                    company_logo: isOrganization ? (logoUrl || undefined) : undefined,
                    password: formData.password,
                }, shouldAdvanceToPlanStep ? {
                    registrationType: isOrganization ? 'organization' : 'individual',
                    suppressRedirect: true,
                    suppressVerificationHold: true,
                } : {
                    registrationType: isOrganization ? 'organization' : 'individual',
                });
            }
            if (shouldAdvanceToPlanStep) {
                setShowPlanStep(true);
                return;
            }
            if (typeof onComplete === 'function') {
                onComplete();
            }
            return;
        } catch (error) {
            if (typeof window !== 'undefined') {
                try {
                    window.sessionStorage.setItem('agentOnboardingFailed', '1');
                } catch {}
            }
            console.error('Registration error:', error);
            toast.error(`Registration failed: ${error.message}`);
            return;
        } finally {
            setIsSubmitting(false);
            return;
        }
    };

    const getValidationClass = (status) => {
        if (status === 'valid') return styles.successText;
        if (status === 'invalid') return styles.errorText;
        return styles.validatingText;
    };



    useEffect(() => {
        if (isOrganization) {
            setValidation(v => ({ ...v, nmls: { status: '', message: '' } }));
            return;
        }
        let validationTimeout = null;
        const handler = setTimeout(() => {
            if (formData.nmlsId.length >= 1) {
                setValidation(v => ({ ...v, nmls: { status: 'validating', message: 'Validating...' } }));
                validationTimeout = setTimeout(() => {
                    if (formData.nmlsId.match(/^\d{6,10}$/)) {
                        setValidation(v => ({ ...v, nmls: { status: 'valid', message: '✓ Valid NMLS ID' } }));
                    } else {
                        setValidation(v => ({ ...v, nmls: { status: 'invalid', message: '✗ Invalid NMLS format' } }));
                    }
                }, 1000);
            } else {
                setValidation(v => ({ ...v, nmls: { status: '', message: '' } }));
            }
        }, 500);
        return () => {
            clearTimeout(handler);
            if (validationTimeout) clearTimeout(validationTimeout);
        };
    }, [formData.nmlsId, isOrganization]);

    useEffect(() => {
        const validatePassword = () => {
            if (!formData.password) {
                setValidation(v => ({ ...v, password: { message: '' } }));
                return;
            }
            const hasLower = /[a-z]/.test(formData.password);
            const hasUpper = /[A-Z]/.test(formData.password);
            const hasNumber = /\d/.test(formData.password);
            const hasSpecial = /[!@#$%^&*(),.?":{}|<>]/.test(formData.password);
            const isLongEnough = formData.password.length >= 8;

            if (isLongEnough && hasLower && hasUpper && hasNumber && hasSpecial) {
                setValidation(v => ({ ...v, password: { message: '' } }));
            } else {
                let message = 'Password must contain: ';
                const missing = [];
                if (!isLongEnough) missing.push('8+ characters');
                if (!hasLower) missing.push('lowercase');
                if (!hasUpper) missing.push('uppercase');
                if (!hasNumber) missing.push('number');
                if (!hasSpecial) missing.push('special character');
                setValidation(v => ({ ...v, password: { message: message + missing.join(', ') } }));
            }
        };
        validatePassword();
    }, [formData.password]);

    if (showPlanStep) {
        return (
            <OnboardingPlanStep
                registrationType={registrationType}
                companyName={formData.companyName}
                contactName={formData.fullName}
                billingEmail={formData.email}
                onBack={() => setShowPlanStep(false)}
                onComplete={onComplete}
            />
        );
    }

    return (
        <form
            onSubmit={handleSubmit}
            className={[styles.form, manrope.className].join(' ')}
            style={disableInternalScroll ? { height: 'auto', overflow: 'visible' } : undefined}
        >
            {(user !== null || mode === 'update') && (
                <div className={[styles.formHeader, "mb-4"].join(' ')}>
                    {onClose && (
                        <button
                            type="button"
                            className={styles.formClose}
                            onClick={onClose}
                            aria-label="Close registration"
                        >
                            <FontAwesomeIcon icon={faXmark} />
                        </button>
                    )}
                    <div className="text-center">
                        <h3 className="font-heading text-lg font-semibold">
                            {mode === 'update' ? 'Update Your Registration' : 'Complete Your Registration'}
                        </h3>
                        <p className="text-sm text-gray-600">
                            {mode === 'update'
                                ? 'Adjust your details below. Email stays locked; other fields are editable.'
                                : 'We need some additional information to complete your loan agent profile.'}
                        </p>
                    </div>
                </div>
            )}
            <div>
                <h2 className={["font-heading text-lg font-semibold mb-4", geist.className].join(' ')}>
                    {isOrganization ? 'Primary Contact Information' : 'Personal Information'}
                </h2>
                <div className="space-y-4">
                    <div>
                        <label htmlFor="fullName" className="block text-sm font-medium mb-1">Full Legal Name *</label>
                        <input
                            type="text"
                            id="fullName"
                            name="fullName"
                            required
                            className="input-field w-full px-3 py-2 rounded-md"
                            placeholder="As per your license"
                            value={formData.fullName}
                            onChange={handleInputChange}
                        />
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                            <label htmlFor="email" className="block text-sm font-medium mb-1">Email Address *</label>
                            <input
                                type="email"
                                id="email"
                                name="email"
                                required
                                readOnly={user || isPendingPrefill || mode === 'update'}
                                disabled={mode === 'update'}
                                className="input-field w-full px-3 py-2 rounded-md"
                                placeholder="your@email.com"
                                value={formData.email}
                                onChange={handleInputChange}
                            />
                        </div>
                        <div>
                            <label htmlFor="phone" className="block text-sm font-medium mb-1">Phone Number *</label>
                            <input
                                type="tel"
                                id="phone"
                                name="phone"
                                className="input-field w-full px-3 py-2 rounded-md"
                                placeholder="(555) 123-4567"
                                required
                                value={formData.phone}
                                onChange={handleInputChange}
                            />
                        </div>
                    </div>
                </div>
            </div>
            <div>
                <h2 className="font-heading text-lg font-semibold mb-4">
                    {isOrganization ? 'Company Onboarding' : 'DRE Compliance Information'}
                </h2>
                {isOrganization && (
                    <p className="text-sm text-gray-600 mb-3">
                        Provide your organization details below.
                    </p>
                )}
                <div className="space-y-4">
                    {!isOrganization && (
                        <>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div>
                                    <label
                                        htmlFor="dreNumber"
                                        className="block text-sm font-medium mb-1"
                                    >
                                        DRE License Number
                                    </label>
                                    <input
                                        type="text"
                                        id="dreNumber"
                                        name="dreNumber"
                                        className="input-field w-full px-3 py-2 rounded-md"
                                        placeholder="12345678"
                                        value={formData.dreNumber}
                                        onChange={handleInputChange}
                                    />
                                    <div className={styles.validationMessage}>
                                        {validation.dre.status === 'validating'
                                            ? (
                                                <span className='flex items-center justify-start gap-2'>
                                                    <div className={styles.validationSpinner}></div>
                                                    {validation.dre.message}
                                                </span>
                                            ) : (
                                                <span className={getValidationClass(validation.dre.status)}>
                                                    {validation.dre.message}
                                                </span>
                                            )
                                        }
                                    </div>
                                </div>
                                <div>
                                    <label htmlFor="dreExpiry" className="block text-sm font-medium mb-1">
                                        DRE Expiry Date
                                    </label>
                                    <input
                                        type="date"
                                        id="dreExpiry"
                                        name="dreExpiry"
                                        className="input-field w-full px-3 py-2 rounded-md"
                                        value={formData.dreExpiry}
                                        onChange={handleInputChange}
                                    />
                                </div>
                            </div>
                            <div>
                                <label htmlFor="nmlsId" className="block text-sm font-medium mb-1">
                                    NMLS ID *
                                </label>
                                <input
                                    type="text"
                                    id="nmlsId"
                                    name="nmlsId"
                                    className="input-field w-full px-3 py-2 rounded-md"
                                    placeholder="Enter 6-digit NMLS ID"
                                    value={formData.nmlsId}
                                    onChange={handleInputChange}
                                    required
                                />
                                <div className={styles.validationMessage}>
                                    {validation.nmls.status === 'validating'
                                        ? (
                                            <span className='flex items-center justify-start gap-2'>
                                                <div className={styles.validationSpinner}></div>
                                                {validation.nmls.message}
                                            </span>
                                        ) : (
                                            <span className={getValidationClass(validation.nmls.status)}>
                                                {validation.nmls.message}
                                            </span>
                                        )
                                    }
                                </div>
                            </div>
                        </>
                    )}
                    {!isOrganization && (
                        <div>
                            <label htmlFor="businessAddress" className="block text-sm font-medium mb-1">Business Address *</label>
                            <textarea
                                id="businessAddress"
                                name="businessAddress"
                                required
                                rows="2"
                                className="input-field w-full px-3 py-2 rounded-md"
                                placeholder="Street address, City, State, ZIP"
                                value={formData.businessAddress}
                                onChange={handleInputChange}
                            />
                        </div>
                    )}
                    {isOrganization && (
                        <>
                            <div>
                                <label className="block text-sm font-medium mb-1">
                                    Organization Logo
                                </label>
                                <div
                                    className={[
                                        styles.logoUploadArea,
                                        isLogoDragging ? styles.dragging : ''
                                    ].join(' ')}
                                    onClick={() => logoInputRef.current?.click()}
                                    onDragOver={handleLogoDragOver}
                                    onDragLeave={handleLogoDragLeave}
                                    onDrop={handleLogoDrop}
                                    role="button"
                                    tabIndex={0}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter' || e.key === ' ') {
                                            e.preventDefault();
                                            logoInputRef.current?.click();
                                        }
                                    }}
                                >
                                    {logoPreview ? (
                                        <div className={styles.logoPreview}>
                                            <img
                                                src={logoPreview}
                                                alt="Company logo preview"
                                                className={styles.logoImage}
                                            />
                                            <button
                                                type="button"
                                                className={styles.logoRemove}
                                                onClick={removeLogo}
                                                aria-label="Remove logo"
                                            >
                                                <FontAwesomeIcon icon={faXmark} />
                                            </button>
                                        </div>
                                    ) : (
                                        <div className={styles.logoUploadContent}>
                                            <div className={styles.logoUploadIcon}>
                                                <FontAwesomeIcon icon={faCloudUploadAlt} />
                                            </div>
                                            <span>Drag and drop logo or click to upload (PNG/JPG)</span>
                                        </div>
                                    )}
                                </div>
                                <input
                                    type="file"
                                    ref={logoInputRef}
                                    className={styles.logoInput}
                                    onChange={handleLogoChange}
                                    accept="image/*"
                                />
                                <p className={styles.logoHint}>Optional. Max size 10MB.</p>
                            </div>
                            <div>
                                <label htmlFor="companyName" className="block text-sm font-medium mb-1">
                                    Organization Name *
                                </label>
                                <input
                                    type="text"
                                    id="companyName"
                                    name="companyName"
                                    required
                                    className="input-field w-full px-3 py-2 rounded-md"
                                    placeholder="Your organization legal name"
                                    value={formData.companyName}
                                    onChange={handleInputChange}
                                />
                            </div>
                        </>
                    )}
                </div>
            </div>
            {mode !== 'update' && user === null && (
                <div>
                    <h2 className="font-heading text-lg font-semibold mb-4">
                        Account Setup
                    </h2>
                    <div className="space-y-4">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div>
                                <label htmlFor="password" className="block text-sm font-medium mb-1">Password *</label>
                                <input
                                    type="password"
                                    id="password"
                                    name="password"
                                    required={requiresPassword}
                                    className="input-field w-full px-3 py-2 rounded-md"
                                    placeholder="Min. 8 characters"
                                    value={formData.password}
                                    onChange={handleInputChange}
                                />
                            </div>
                            <div>
                                <label htmlFor="confirmPassword" className="block text-sm font-medium mb-1">Confirm Password *</label>
                                <input
                                    type="password"
                                    id="confirmPassword"
                                    name="confirmPassword"
                                    required={requiresPassword}
                                    className="input-field w-full px-3 py-2 rounded-md"
                                    placeholder="Confirm password"
                                    value={formData.confirmPassword}
                                    onChange={handleInputChange}
                                />
                            </div>
                        </div>
                        <div className="text-xs text-red-500">
                            {validation.password.message ||
                                (passwordsMismatch && "Passwords do not match")}
                        </div>
                    </div>
                </div>
            )}
            <div className='flex items-start'>
                {mode !== 'update' && (
                    <>
                        <input
                            type="checkbox"
                            id="terms"
                            name="terms"
                            required={mode !== 'update'}
                            className="mt-1 h-4 w-4 text-blue-600 border-gray-300 rounded"
                            checked={formData.terms}
                            onChange={handleInputChange}
                        />
                        <label htmlFor="terms" className="ml-2 text-sm text-gray-600">
                            I agree to the <a href="#" className="text-blue-600 hover:underline">Terms of Service</a>
                            and <a href="#" className="text-blue-600 hover:underline">Privacy Policy</a>
                        </label>
                    </>
                )}
            </div>
            <div className="space-y-4">
                <button
                    type="submit"
                    id="submitBtn"
                    className="w-full py-3 px-4 rounded-md font-medium hover:bg-gray-800 transition-colors"
                    disabled={
                        isSubmitting ||
                        (
                            mode !== 'update' &&
                            (!formData.terms || validation.password.message || passwordsMismatch)
                        )
                    }
                >
                    {mode === 'update'
                        ? (isSubmitting ? 'Updating...' : 'Update your details')
                        : (user === null ? (isSubmitting ? 'Submitting...' : 'Create Account & Continue') : (isSubmitting ? 'Submitting...' : 'Save Details & Continue'))}
                </button>
            </div>
        </form>
    )
}

export default RegisterForm
