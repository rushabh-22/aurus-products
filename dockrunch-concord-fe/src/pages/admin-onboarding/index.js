import { useEffect } from 'react';
import { useRouter } from 'next/router';
import { useAuth } from '@/context/AuthContext';
import UserManagementSection from '@/components/admin/UserManagementSection';
import styles from '@/styles/adminOnboarding.module.css';
import { geist, manrope } from '@/utils/fonts';
import { formatPacificDateOrDateOnly } from '@/utils/dates';

const AdminOnboarding = () => {
    const { user, loading } = useAuth();
    const router = useRouter();

    useEffect(() => {
        if (loading) return;
        if (!user) {
            router.push('/');
            return;
        }
        const isAdminUser = user?.role?.includes('client_admin') || user?.role?.includes('dokrunch_admin');
        if (!isAdminUser) {
            router.push('/dashboard');
        }
    }, [loading, user, router]);

    if (loading || !user) {
        return <div className={styles.loading}>Loading...</div>;
    }

    const isAdminUser = user?.role?.includes('client_admin') || user?.role?.includes('dokrunch_admin');
    if (!isAdminUser) return null;

    const companyName = user.company_name || 'Your Organization';
    const companyLogo = user.company_logo || null;
    const clientId = user.client_id || 'Pending';
    const subscriptionContext = user.subscription_context || null;
    const billingCycleLabel = subscriptionContext?.billing_cycle === 'yearly'
        ? 'Annual'
        : subscriptionContext?.billing_cycle === 'monthly'
            ? 'Monthly'
            : subscriptionContext?.billing_cycle || 'Pending';
    const billingStartDate = subscriptionContext?.billing_start_date
        ? formatPacificDateOrDateOnly(subscriptionContext.billing_start_date, {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
        })
        : null;
    const isBillingPendingVerification = subscriptionContext?.billing_status === 'pending_verification';

    return (
        <div className={styles.adminOnboardingPage}>
            <div className={styles.adminOnboardingWrapper}>
                <header className={styles.adminOnboardingHeader}>
                    <h1 className={[styles.title, geist.className].join(' ')}>Admin Onboarding</h1>
                    <p className={[styles.subtitle, manrope.className].join(' ')}>
                        Finish company setup and add your loan officers.
                    </p>
                </header>

                <div className={styles.card}>
                    <div className={styles.cardHeader}>
                        <h2 className={styles.cardTitle}>Company Details</h2>
                        <button
                            type="button"
                            className={styles.linkButton}
                            onClick={() => router.push('/preferences')}
                        >
                            Edit
                        </button>
                    </div>
                    <div className={styles.companyDetails}>
                        {companyLogo ? (
                            <img
                                src={companyLogo}
                                alt="Company logo"
                                className={styles.companyLogo}
                            />
                        ) : (
                            <div className={styles.logoPlaceholder}>CO</div>
                        )}
                        <div>
                            <div className={styles.companyName}>{companyName}</div>
                            <div className={styles.companyMeta}>Client ID: {clientId}</div>
                        </div>
                    </div>
                </div>

                <div className={styles.card}>
                    <div className={styles.cardHeader}>
                        <h2 className={styles.cardTitle}>Selected Plan</h2>
                        <button
                            type="button"
                            className={styles.linkButton}
                            onClick={() => router.push('/subscription')}
                        >
                            Manage
                        </button>
                    </div>
                    {subscriptionContext ? (
                        <>
                            <p className={styles.cardHint}>
                                {isBillingPendingVerification
                                    ? `${subscriptionContext.plan_name} is selected and waiting for verification.`
                                    : `${subscriptionContext.plan_name} is active for this account.`}
                            </p>
                            <div className={styles.companyMeta}>
                                Billing: {billingCycleLabel}
                                {subscriptionContext.billing_cycle === 'yearly'
                                    ? ` · ${subscriptionContext.base_price} / yr (${subscriptionContext.monthly_equivalent_price} / mo equivalent)`
                                    : ` · ${subscriptionContext.base_price} / mo`}
                            </div>
                            <div className={styles.companyMeta}>
                                {isBillingPendingVerification
                                    ? 'Billing start: after profile verification'
                                    : `Billing start: ${billingStartDate || 'Pending'}`}
                            </div>
                        </>
                    ) : (
                        <p className={styles.cardHint}>
                            No plan is applied yet. Complete the onboarding payment terms step to activate company limits.
                        </p>
                    )}
                </div>

                <div className={styles.card}>
                    <div className={styles.cardHeader}>
                        <h2 className={styles.cardTitle}>Add Loan Officers</h2>
                        <button
                            type="button"
                            className={styles.linkButton}
                            onClick={() => router.push('/client-admin/users')}
                        >
                            Open User Management
                        </button>
                    </div>
                    <p className={styles.cardHint}>
                        Create loan officers now or manage them later from the User Management portal.
                    </p>
                    <div className={styles.userManagement}>
                        <UserManagementSection
                            showHeader={false}
                            showUsersSection={false}
                        />
                    </div>
                </div>
            </div>
        </div>
    );
};

export default AdminOnboarding;
