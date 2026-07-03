import Script from 'next/script';
import { useRouter } from 'next/router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'react-toastify';

import BillingCycleSelector from '@/components/billing/BillingCycleSelector';
import PlanSelectionGrid from '@/components/billing/PlanSelectionGrid';
import { useAuth } from '@/context/AuthContext';
import { PricingAPI } from '@/utils/API';
import { geist, manrope } from '@/utils/fonts';
import {
    getPlanDiscountByCycle,
    getPlanPriceByCycle,
    normalizeManagePlanConfig,
    normalizePlanFeatures,
    toMonthlyEquivalent,
    toNumber,
} from '@/utils/billingPlans';
import styles from '@/styles/agentOnboarding.module.css';

const SUBSCRIPTION_BILLING_ENDPOINTS = [
];
const PLAN_ENDPOINTS = [
    '/api/billing/plans/active/',
    '/pricing/plans/active/',
    '/pricing/api/plans/active/',
    '/api/plans/active/',
    '/plans/active/',
];
const STRIPE_CHECKOUT_ENDPOINTS = [
    '/api/billing/demo-checkout/',
    '/pricing/demo-checkout/',
    '/demo-checkout/',
];
const STRIPE_CONFIRM_ENDPOINTS = [
    '/api/billing/demo-checkout/confirm/',
    '/pricing/demo-checkout/confirm/',
    '/demo-checkout/confirm/',
];
const EMBEDDED_CHECKOUT_CONTAINER_ID = 'onboarding-plan-embedded-checkout';
const PRICING_PRODUCT_SLUG =
  String(process.env.NEXT_PUBLIC_PRODUCT_SLUG || 'loan').trim().toLowerCase() === 'concord'
    ? 'loan'
    : String(process.env.NEXT_PUBLIC_PRODUCT_SLUG || 'loan').trim().toLowerCase();
const AGENT_ONBOARDING_FAILED_KEY = 'agentOnboardingFailed';
const AGENT_ONBOARDING_CHECKOUT_STORAGE_KEY = 'aurusConcordPendingOnboardingCheckout';
const PAYMENT_PROVIDER_ERROR_MESSAGE = (
    'You might be having a network connection problem, the link might be expired, or '
    + 'the payment provider cannot be reached at the moment.'
);

const getCheckoutErrorMessage = (error, fallbackMessage) => {
    const detail = error?.response?.data?.detail;
    const status = error?.response?.status;
    const rawMessage = (typeof detail === 'string' && detail.trim()) || String(error?.message || '');

    if (rawMessage) {
        const normalized = rawMessage.toLowerCase();
        if (normalized.includes('cannot be reached') || normalized.includes('network connection')) {
            return PAYMENT_PROVIDER_ERROR_MESSAGE;
        }
        if (normalized.includes('expired') || status === 404) {
            return 'This checkout link is not valid or may have expired. Please restart the payment flow.';
        }
    }

    if (error?.code === 'ERR_NETWORK' || error?.code === 'ECONNABORTED') {
        return PAYMENT_PROVIDER_ERROR_MESSAGE;
    }

    return rawMessage || fallbackMessage || 'Payment could not be processed.';
};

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

const storePendingOnboardingCheckout = (payload) => {
    if (typeof window === 'undefined') return;
    try {
        window.localStorage.setItem(
            AGENT_ONBOARDING_CHECKOUT_STORAGE_KEY,
            JSON.stringify(payload)
        );
    } catch {}
};

const buildOnboardingCheckoutReturnPath = () => '/?checkout_context=onboarding';

const formatMoney = (value) => new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
}).format(Number(value || 0));

const normalizePlanGroupKey = (plan = {}) => (
    String(plan.plan_type || plan.name || '')
        .trim()
        .toLowerCase()
        .replace(/\s+/g, '-')
);

const formatDisplayPlanName = (value = '') => (
    String(value || '')
        .replace(/\b(monthly|annual|yearly)\b/gi, '')
        .replace(/\s+plan\b/gi, '')
        .replace(/\s+/g, ' ')
        .trim()
);

const fetchSubscriptionBilling = async () => {
    let lastError = null;
    const params = { _ts: Date.now(), product_slug: PRICING_PRODUCT_SLUG };

    for (const endpoint of SUBSCRIPTION_BILLING_ENDPOINTS) {
        try {
            const res = await PricingAPI.get(endpoint, {
                params,
            });
            if (res?.data && Array.isArray(res.data.plans)) {
                return res.data;
            }
        } catch (error) {
            lastError = error;
        }
    }

    for (const endpoint of PLAN_ENDPOINTS) {
        try {
            const res = await PricingAPI.get(endpoint, {
                params,
            });
            const plans = Array.isArray(res?.data)
                ? res.data
                : Array.isArray(res?.data?.results)
                    ? res.data.results
                    : null;
            if (Array.isArray(plans)) {
                return { plans };
            }
        } catch (error) {
            lastError = error;
        }
    }

    throw lastError || new Error('Unable to load pricing plans.');
};

const createDemoCheckoutSession = async (payload) => {
    let lastError = null;
    for (const endpoint of STRIPE_CHECKOUT_ENDPOINTS) {
        try {
            const res = await PricingAPI.post(endpoint, payload);
            if (res?.data?.provider === 'manual' && res?.data?.sessionId) {
                return res.data;
            }
            if (res?.data?.checkoutUrl) {
                return res.data;
            }
            if (res?.data?.clientSecret && res?.data?.publishableKey) {
                return res.data;
            }
            throw new Error('Stripe did not return checkout credentials.');
        } catch (error) {
            lastError = error;
            if (error?.response?.status !== 404) {
                throw error;
            }
        }
    }
    throw lastError || new Error('Unable to start checkout.');
};

const confirmDemoCheckoutSession = async (sessionId) => {
    let lastError = null;
    for (const endpoint of STRIPE_CONFIRM_ENDPOINTS) {
        try {
            const res = await PricingAPI.post(endpoint, { session_id: sessionId });
            return res.data;
        } catch (error) {
            lastError = error;
            if (error?.response?.status !== 404) {
                throw error;
            }
        }
    }
    throw lastError || new Error('Unable to confirm checkout.');
};

const OnboardingPlanStep = ({
    registrationType = 'individual',
    companyName = '',
    contactName = '',
    billingEmail = '',
    onBack,
    onComplete,
}) => {
    const router = useRouter();
    const { applyOnboardingPlan, logout, user } = useAuth();
    const embeddedCheckoutRef = useRef(null);
    const [loading, setLoading] = useState(true);
    const [plans, setPlans] = useState([]);
    const [managePlanConfig, setManagePlanConfig] = useState(() => normalizeManagePlanConfig({}));
    const [error, setError] = useState('');
    const [selectedPlanKey, setSelectedPlanKey] = useState('');
    const [billingCycle, setBillingCycle] = useState('monthly');
    const [stripeJsReady, setStripeJsReady] = useState(false);
    const [checkoutOpen, setCheckoutOpen] = useState(false);
    const [checkoutError, setCheckoutError] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [isFinalizing, setIsFinalizing] = useState(false);
    const [embeddedCheckoutMounted, setEmbeddedCheckoutMounted] = useState(false);

    useEffect(() => {
        let mounted = true;

        const loadPlans = async () => {
            setLoading(true);
            setError('');
            try {
                const bundle = await fetchSubscriptionBilling();
                if (!mounted) return;
                const loadedPlans = Array.isArray(bundle?.plans) ? bundle.plans : [];
                setPlans(loadedPlans);
                setManagePlanConfig(normalizeManagePlanConfig(bundle?.managePlan || bundle || {}));
            } catch (loadError) {
                if (!mounted) return;
                setError(loadError?.message || 'Unable to load pricing plans.');
            } finally {
                if (mounted) setLoading(false);
            }
        };

        loadPlans();
        return () => {
            mounted = false;
        };
    }, []);

    useEffect(() => {
        if (typeof window !== 'undefined' && typeof window.Stripe === 'function') {
            setStripeJsReady(true);
        }
    }, []);

    useEffect(() => () => {
        if (
            embeddedCheckoutRef.current
            && typeof embeddedCheckoutRef.current.destroy === 'function'
        ) {
            try {
                embeddedCheckoutRef.current.destroy();
            } catch (_error) {
                // Stripe handles repeated destroy calls internally.
            }
        }
    }, []);

    useEffect(() => {
        if (typeof document === 'undefined' || !checkoutOpen) return undefined;

        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';

        return () => {
            document.body.style.overflow = previousOverflow;
        };
    }, [checkoutOpen]);

    const destroyEmbeddedCheckout = () => {
        if (
            embeddedCheckoutRef.current
            && typeof embeddedCheckoutRef.current.destroy === 'function'
        ) {
            try {
                embeddedCheckoutRef.current.destroy();
            } catch (_error) {
                // Stripe handles repeated destroy calls internally.
            }
        }

        embeddedCheckoutRef.current = null;
        setEmbeddedCheckoutMounted(false);
    };

    const closeCheckoutModal = ({ force = false } = {}) => {
        if (isFinalizing && !force) return;
        destroyEmbeddedCheckout();
        setCheckoutOpen(false);
        setCheckoutError('');
        setIsSubmitting(false);
    };

    useEffect(() => {
        if (checkoutOpen && user?.subscription_context?.billing_status === 'pending_verification') {
            closeCheckoutModal({ force: true });
        }
    }, [checkoutOpen, user?.subscription_context?.billing_status]);

    const planOptions = useMemo(() => {
        const groupedPlans = new Map();
        const sortedPlans = [...plans].sort(
            (left, right) => (
                toNumber(left.monthly_price ?? left.base_price)
                - toNumber(right.monthly_price ?? right.base_price)
            )
        );

        sortedPlans.forEach((plan) => {
            const key = normalizePlanGroupKey(plan);
            if (!key) return;

            const existing = groupedPlans.get(key) || {
                key,
                monthlyPlan: null,
                yearlyPlan: null,
                fallbackPlan: null,
                sortValue: toNumber(plan.monthly_price ?? plan.base_price),
                isFeatured: false,
                displayName: formatDisplayPlanName(plan.name) || plan.name || 'Plan',
                description: plan.description || '',
            };

            existing.fallbackPlan = existing.fallbackPlan || plan;
            existing.sortValue = Math.min(existing.sortValue, toNumber(plan.monthly_price ?? plan.base_price));
            existing.isFeatured = existing.isFeatured || Boolean(plan.is_featured);
            if (!existing.description && plan.description) {
                existing.description = plan.description;
            }

            if (plan.billing_cycle === 'monthly' && !existing.monthlyPlan) {
                existing.monthlyPlan = plan;
            }
            if (plan.billing_cycle === 'yearly' && !existing.yearlyPlan) {
                existing.yearlyPlan = plan;
            }

            groupedPlans.set(key, existing);
        });

        return Array.from(groupedPlans.values())
            .sort((left, right) => left.sortValue - right.sortValue)
            .slice(0, 3)
            .map((group) => {
                const checkoutPlan = group.monthlyPlan || group.fallbackPlan || group.yearlyPlan;
                const displayPlan = checkoutPlan || group.yearlyPlan || group.fallbackPlan;
                const pricingSource = {
                    ...(checkoutPlan || {}),
                    basePrice: toNumber(
                        checkoutPlan?.monthly_price
                        ?? checkoutPlan?.base_price
                        ?? group.yearlyPlan?.monthly_price
                        ?? group.yearlyPlan?.base_price
                    ),
                    monthlyDiscountPercent: Number(checkoutPlan?.monthly_discount_percent ?? 0),
                    annualDiscountPercent: Number(
                        checkoutPlan?.yearly_discount_percent
                        ?? group.yearlyPlan?.yearly_discount_percent
                        ?? 0
                    ),
                };
                const shownPrice = billingCycle === 'annual' && group.yearlyPlan
                    ? toNumber(group.yearlyPlan.base_price)
                    : getPlanPriceByCycle(pricingSource, billingCycle, managePlanConfig);
                const annualDiscountPercent = getPlanDiscountByCycle(
                    pricingSource,
                    'annual',
                    managePlanConfig
                );
                const monthlyEquivalent = billingCycle === 'annual'
                    ? (
                        group.yearlyPlan
                            ? toNumber(group.yearlyPlan.monthly_price ?? (toNumber(group.yearlyPlan.base_price) / 12))
                            : toMonthlyEquivalent(shownPrice, 'annual')
                    )
                    : null;

                return {
                    id: group.key,
                    key: group.key,
                    name: group.displayName,
                    description: group.description,
                    isFeatured: group.isFeatured,
                    checkoutPlanId: checkoutPlan?.id || '',
                    checkoutReady: Boolean(checkoutPlan?.id),
                    price: shownPrice,
                    monthlyEquivalent,
                    annualDiscountPercent,
                    includedSeatsLabel: `Includes ${Number(displayPlan?.max_users || 0)} seats`,
                    features: normalizePlanFeatures(displayPlan).slice(0, 5),
                };
            });
    }, [billingCycle, managePlanConfig, plans]);

    useEffect(() => {
        if (planOptions.length === 0) {
            setSelectedPlanKey('');
            return;
        }

        setSelectedPlanKey((currentValue) => {
            if (planOptions.some((plan) => plan.key === currentValue)) {
                return currentValue;
            }
            return planOptions.find((plan) => plan.isFeatured)?.key || planOptions[0].key;
        });
    }, [planOptions]);

    const selectedPlanOption = useMemo(
        () => planOptions.find((plan) => plan.key === selectedPlanKey) || planOptions[0] || null,
        [planOptions, selectedPlanKey]
    );

    const canStartCheckout = Boolean(
        selectedPlanOption?.checkoutReady
        && !isSubmitting
        && !isFinalizing
    );

    const isOrganization = registrationType === 'organization';
    const resolvedCompanyName = (companyName || user?.company_name || user?.loan_officer_profile?.company_name || '').trim();
    const resolvedContactName = (contactName || `${user?.first_name || ''} ${user?.last_name || ''}`).trim();
    const resolvedBillingEmail = (billingEmail || user?.email || '').trim();

    const mountEmbeddedCheckout = async (checkoutSession) => {
        if (typeof window === 'undefined' || typeof window.Stripe !== 'function') {
            throw new Error('Stripe is still loading. Try again in a moment.');
        }

        const publishableKey = String(checkoutSession?.publishableKey || '').trim();
        const clientSecret = String(checkoutSession?.clientSecret || '').trim();
        const sessionId = String(checkoutSession?.sessionId || '').trim();

        if (!publishableKey || !clientSecret || !sessionId) {
            throw new Error('Stripe checkout is missing required credentials.');
        }

        destroyEmbeddedCheckout();

        const stripe = window.Stripe(publishableKey);
        if (!stripe || typeof stripe.initEmbeddedCheckout !== 'function') {
            throw new Error('Embedded Stripe checkout is unavailable in this browser.');
        }

        const embeddedCheckout = await stripe.initEmbeddedCheckout({
            fetchClientSecret: async () => clientSecret,
            onComplete: async () => {
                destroyEmbeddedCheckout();
                setIsFinalizing(true);
                setCheckoutError('');

                try {
                    await confirmDemoCheckoutSession(sessionId);
                    closeCheckoutModal({ force: true });
                    const applyResult = await applyOnboardingPlan({
                        planId: selectedPlanOption.checkoutPlanId,
                        billingCycle,
                        registrationType: isOrganization ? 'organization' : 'individual',
                        companyName: resolvedCompanyName,
                        contactName: resolvedContactName,
                        billingEmail: resolvedBillingEmail,
                    }, {
                        suppressRedirect: true,
                        forceVerificationHold: true,
                        suppressVerificationHold: true,
                    });

                    toast.success(
                        applyResult?.status === 'verification-hold'
                            ? 'Payment received. Verification is now in progress.'
                            : 'Payment received and plan applied successfully.'
                    );

                    if (typeof onComplete === 'function') {
                        await onComplete(applyResult);
                    }

                    if (applyResult?.status === 'verification-hold') {
                        await logout();
                        if (typeof window !== 'undefined') {
                            window.dispatchEvent(new CustomEvent('verification-notice', {
                                detail: {
                                    status: applyResult?.verification_status || 'pending',
                                    email: applyResult?.user?.email || resolvedBillingEmail,
                                    redirectTo: '/',
                                },
                            }));
                        }
                    }
                } catch (paymentError) {
                    await handlePaymentFlowError(
                        paymentError,
                        'Payment completed, but the plan could not be saved.'
                    );
                } finally {
                    setIsFinalizing(false);
                    setIsSubmitting(false);
                }
            },
        });

        embeddedCheckoutRef.current = embeddedCheckout;
        embeddedCheckout.mount(`#${EMBEDDED_CHECKOUT_CONTAINER_ID}`);
        setEmbeddedCheckoutMounted(true);
    };

    const handleStartPayment = async () => {
        if (!selectedPlanOption?.checkoutPlanId) {
            toast.error('Select a plan to continue.');
            return;
        }

        if (!resolvedContactName) {
            toast.error('Contact name is required before payment.');
            return;
        }

        if (!resolvedBillingEmail) {
            toast.error('Billing email is required before payment.');
            return;
        }

        if (isOrganization && !resolvedCompanyName) {
            toast.error('Company name is required before payment.');
            return;
        }

        setCheckoutOpen(true);
        setCheckoutError('');
        setIsSubmitting(true);
        clearAgentOnboardingFailure();

        try {
            const returnPath = buildOnboardingCheckoutReturnPath();
            const pendingCheckout = {
                planId: selectedPlanOption.checkoutPlanId,
                billingCycle,
                registrationType: isOrganization ? 'organization' : 'individual',
                companyName: resolvedCompanyName,
                contactName: resolvedContactName,
                billingEmail: resolvedBillingEmail,
                createdAt: Date.now(),
            };

            const checkoutSession = await createDemoCheckoutSession({
                plan_id: selectedPlanOption.checkoutPlanId,
                billing_cycle: billingCycle,
                buyer_type: isOrganization ? 'company' : 'individual_officer',
                ui_mode: 'embedded',
                contact_name: resolvedContactName,
                billing_email: resolvedBillingEmail,
                organization_name: resolvedCompanyName,
                origin: window.location.origin,
                success_path: returnPath,
                cancel_path: returnPath,
            });

            if (checkoutSession?.provider === 'manual' && checkoutSession?.sessionId) {
                setIsFinalizing(true);
                await confirmDemoCheckoutSession(checkoutSession.sessionId);
                closeCheckoutModal({ force: true });
                clearAgentOnboardingFailure();
                const applyResult = await applyOnboardingPlan({
                    planId: selectedPlanOption.checkoutPlanId,
                    billingCycle,
                    registrationType: isOrganization ? 'organization' : 'individual',
                    companyName: resolvedCompanyName,
                    contactName: resolvedContactName,
                    billingEmail: resolvedBillingEmail,
                }, {
                    suppressRedirect: true,
                    forceVerificationHold: true,
                    suppressVerificationHold: true,
                });

                toast.success(
                    applyResult?.status === 'verification-hold'
                        ? 'Payment received. Verification is now in progress.'
                        : 'Payment received and plan applied successfully.'
                );

                if (typeof onComplete === 'function') {
                    await onComplete(applyResult);
                }

                if (applyResult?.status === 'verification-hold') {
                    await logout();
                    if (typeof window !== 'undefined') {
                        window.dispatchEvent(new CustomEvent('verification-notice', {
                            detail: {
                                status: applyResult?.verification_status || 'pending',
                                email: applyResult?.user?.email || resolvedBillingEmail,
                                redirectTo: '/',
                            },
                        }));
                    }
                }
                setIsFinalizing(false);
                setIsSubmitting(false);
                return;
            }

            if (checkoutSession?.checkoutUrl) {
                storePendingOnboardingCheckout(pendingCheckout);
                window.location.assign(checkoutSession.checkoutUrl);
                return;
            }

            if (!stripeJsReady) {
                throw new Error('Stripe is still loading. Please try again.');
            }

            await mountEmbeddedCheckout(checkoutSession);
        } catch (checkoutStartError) {
            setAgentOnboardingFailed();
            destroyEmbeddedCheckout();
            setIsFinalizing(false);
            closeCheckoutModal({ force: true });
            await handlePaymentFlowError(
                checkoutStartError,
                'Unable to load the secure payment form.'
            );
        }
    };

    const redirectToLoginScreen = async (errorMessage, closePopup = true) => {
        setCheckoutError(errorMessage);
        setIsSubmitting(false);
        setIsFinalizing(false);
        if (closePopup) {
            closeCheckoutModal({ force: true });
        }
        try {
            await logout();
            return;
        } catch (_error) {
            if (typeof window !== 'undefined') {
                router.replace('/');
                return;
            }
        }
        if (typeof window !== 'undefined') {
            router.replace('/');
        }
    };

    const handlePaymentFlowError = async (error, fallbackMessage, opts = {}) => {
        const message = getCheckoutErrorMessage(error, fallbackMessage);
        await redirectToLoginScreen(message, opts.closePopup !== false);
    };

    return (
        <>
            <Script
                src="https://js.stripe.com/v3/"
                strategy="afterInteractive"
                onLoad={() => setStripeJsReady(true)}
                onError={() => {
                    setStripeJsReady(false);
                    setCheckoutError('Unable to load Stripe. Refresh and try again.');
                }}
            />
            <div className={[styles.form, styles.planStep, manrope.className].join(' ')}>
                <div className={styles.planStepHeader}>
                    <div>
                        <span className={styles.planStepEyebrow}>Payment Terms</span>
                        <h3 className={["font-heading text-lg font-semibold", geist.className].join(' ')}>
                            Select the plan and complete payment for this {isOrganization ? 'company' : 'individual'} account
                        </h3>
                        <p className={styles.planStepSubtitle}>
                            Payment is collected now, but billing starts from the date your profile is verified.
                        </p>
                    </div>
                    {resolvedCompanyName && (
                        <div className={styles.planStepMeta}>
                            <span>{resolvedCompanyName}</span>
                            {resolvedBillingEmail && <span>{resolvedBillingEmail}</span>}
                        </div>
                    )}
                </div>

                <div>
                    <BillingCycleSelector
                        value={billingCycle}
                        onChange={setBillingCycle}
                        managePlanConfig={managePlanConfig}
                        disabled={isSubmitting || isFinalizing}
                    />
                </div>

                {(managePlanConfig.headerTitle || managePlanConfig.headerSubtitle) && (
                    <div>
                        {managePlanConfig.headerTitle && (
                            <p className={styles.planStepSummaryLabel}>{managePlanConfig.headerTitle}</p>
                        )}
                        {managePlanConfig.headerSubtitle && (
                            <p className={styles.planStepSubtitle}>{managePlanConfig.headerSubtitle}</p>
                        )}
                    </div>
                )}

                {loading && (
                    <div className={styles.planStepEmpty}>Loading pricing plans...</div>
                )}

                {!loading && error && (
                    <div className={styles.planStepError}>{error}</div>
                )}

                {!loading && !error && planOptions.length === 0 && (
                    <div className={styles.planStepEmpty}>No active plans are available right now.</div>
                )}

                {!loading && !error && planOptions.length > 0 && (
                    <>
                        <div className={styles.planStepGrid}>
                            <PlanSelectionGrid
                                plans={planOptions.map((plan) => ({
                                    ...plan,
                                    priceUnit: billingCycle === 'annual' ? 'yr' : 'mo',
                                    priceHint: billingCycle === 'annual' ? 'Billed once per year' : 'Billed every month',
                                    discountPercent: billingCycle === 'annual' ? plan.annualDiscountPercent : 0,
                                    discountText: billingCycle === 'annual' && plan.annualDiscountPercent > 0
                                        ? `Annual discount applied: ${plan.annualDiscountPercent}% off`
                                        : '',
                                    monthlyEquivalentText: billingCycle === 'annual' && plan.monthlyEquivalent
                                        ? `${formatMoney(plan.monthlyEquivalent)} / mo billed annually`
                                        : '',
                                }))}
                                selectedPlanId={selectedPlanKey}
                                onSelect={setSelectedPlanKey}
                                ariaLabel="Onboarding plans"
                                getActionLabel={(_plan, { selected }) => (
                                    selected ? 'Currently selected' : 'Select this plan'
                                )}
                            />
                        </div>

                        <div className={styles.planStepSummary}>
                            <div>
                                <p className={styles.planStepSummaryLabel}>Selected plan</p>
                                <h4 className={styles.planStepSummaryTitle}>
                                    {selectedPlanOption
                                        ? `${selectedPlanOption.name} · ${formatMoney(selectedPlanOption.price)}`
                                        : 'Choose a plan'}
                                </h4>
                                {selectedPlanOption && (
                                    <p className={styles.planStepSummaryText}>
                                        {isOrganization
                                            ? `The ${selectedPlanOption.name} plan with ${billingCycle === 'annual' ? 'annual' : 'monthly'} billing will be assigned to ${resolvedCompanyName || 'this company'} after payment. Billing starts when the company profile is verified.`
                                            : `The ${selectedPlanOption.name} plan with ${billingCycle === 'annual' ? 'annual' : 'monthly'} billing will be assigned after payment. Billing starts when your profile is verified.`}
                                    </p>
                                )}
                            </div>

                            <div className={styles.planStepActions}>
                                {typeof onBack === 'function' && (
                                    <button
                                        type="button"
                                        className={styles.planStepBackButton}
                                        onClick={onBack}
                                        disabled={isSubmitting || isFinalizing}
                                    >
                                        Back to details
                                    </button>
                                )}
                                <button
                                    type="button"
                                    className={styles.planStepApplyButton}
                                    onClick={handleStartPayment}
                                    disabled={!canStartCheckout}
                                >
                                    {isSubmitting
                                        ? 'Loading payment...'
                                        : isFinalizing
                                            ? 'Finalizing payment...'
                                            : 'Continue to secure payment'}
                                </button>
                            </div>
                        </div>
                    </>
                )}
            </div>

            {checkoutOpen && (
                <div className={styles.checkoutModalBackdrop} onClick={closeCheckoutModal}>
                    <div
                        className={styles.checkoutModal}
                        onClick={(event) => event.stopPropagation()}
                    >
                        <button
                            type="button"
                            className={styles.checkoutModalClose}
                            onClick={closeCheckoutModal}
                            disabled={isFinalizing}
                        >
                            Close
                        </button>
                        <div className={styles.checkoutModalSidebar}>
                            <p className={styles.checkoutModalEyebrow}>Secure payment</p>
                            <h4 className={styles.checkoutModalTitle}>
                                {selectedPlanOption
                                    ? `${selectedPlanOption.name} · ${formatMoney(selectedPlanOption.price)}`
                                    : 'Selected plan'}
                            </h4>
                            <p className={styles.checkoutModalText}>
                                {selectedPlanOption
                                    ? `${billingCycle === 'annual' ? 'Annual' : 'Monthly'} billing`
                                    : 'Plan details will appear here.'}
                            </p>
                            <div className={styles.checkoutModalNotice}>
                                Billing starts only after verification is approved.
                            </div>
                            <div className={styles.checkoutModalMeta}>
                                <span>{resolvedContactName || 'Contact pending'}</span>
                                <span>{resolvedBillingEmail || 'Billing email pending'}</span>
                                {resolvedCompanyName && <span>{resolvedCompanyName}</span>}
                            </div>
                        </div>

                        <div className={styles.checkoutModalBody}>
                            {isFinalizing ? (
                                <div className={styles.checkoutFinalizingState}>
                                    <div className={styles.checkoutFinalizingCard}>
                                        <div className={styles.checkoutStatusSpinner} aria-hidden="true" />
                                        <h5 className={styles.checkoutModalBodyTitle}>Finalizing your payment</h5>
                                        <p className={styles.checkoutModalBodyText}>
                                            Payment was received. We are saving your plan selection and verification status now.
                                        </p>
                                    </div>
                                </div>
                            ) : (
                                <>
                                    <div className={styles.checkoutModalBodyHeader}>
                                        <h5 className={styles.checkoutModalBodyTitle}>Stripe embedded checkout</h5>
                                        <p className={styles.checkoutModalBodyText}>
                                            Use the secure card form below to complete payment for the selected plan.
                                        </p>
                                    </div>

                                    {checkoutError && (
                                        <div className={styles.planStepError}>{checkoutError}</div>
                                    )}

                                    {!embeddedCheckoutMounted && !checkoutError && (
                                        <div className={styles.checkoutLoadingPanel}>
                                            {isSubmitting
                                                ? 'Loading Stripe checkout...'
                                                : 'Preparing the secure payment form...'}
                                        </div>
                                    )}

                                    <div
                                        id={EMBEDDED_CHECKOUT_CONTAINER_ID}
                                        className={embeddedCheckoutMounted ? styles.checkoutEmbedContainer : styles.checkoutEmbedHidden}
                                    />
                                </>
                            )}
                        </div>
                    </div>
                </div>
            )}
        </>
    );
};

export default OnboardingPlanStep;
