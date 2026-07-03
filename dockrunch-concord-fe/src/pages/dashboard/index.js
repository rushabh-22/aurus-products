import { useState, useEffect, useMemo } from "react";
import Layout from "@/components/layout/Layout";
import DashboardLayout from "@/components/dashboard/DashboardLayout";
import styles from '@/styles/dashboard.module.css';
import TableLayout from "@/components/dashboard/TableLayout";
import DataPullModal from "@/components/dashboard/DataPullModal";
import { API, PricingAPI } from "@/utils/API";
import { useResults } from "@/context/ResultsContext";
import DashboardMetrics from "@/components/dashboard/DashboardMetric";
import { useAuth } from "@/context/AuthContext";
import  FixedMetricsBar  from "@/components/dashboard/FixedMetricsBar";
import { RefreshCcw } from 'lucide-react';
// import NotificationPanel from "@/components/shared/NotificationPanel";

const PRODUCT_CLIENT_SLUG =
    String(process.env.NEXT_PUBLIC_PRODUCT_SLUG || 'loan').trim().toLowerCase() === 'concord'
        ? 'loan'
        : String(process.env.NEXT_PUBLIC_PRODUCT_SLUG || 'loan').trim().toLowerCase();

const getWorkspaceId = (user) => (
    user?.workspace_id ||
    user?.workspace?.id ||
    user?.organization?.workspace_id ||
    user?.subscription_context?.workspace_id ||
    user?.active_workspace?.workspace?.id ||
    user?.active_workspace?.id ||
    user?.client_id ||
    ''
);

const getProductRoles = (member) => (
    (member?.product_assignments || [])
        .filter((assignment) => String(assignment?.product?.slug || '').toLowerCase() === PRODUCT_CLIENT_SLUG)
        .flatMap((assignment) => Array.isArray(assignment.roles) ? assignment.roles : [])
        .filter(Boolean)
);

const normalizeWorkspaceMember = (member) => {
    const memberUser = member?.user || {};
    return {
        id: memberUser.id,
        username: memberUser.username,
        email: memberUser.email,
        first_name: memberUser.first_name,
        last_name: memberUser.last_name,
        role: getProductRoles(member),
        is_active: Boolean(member?.is_active),
        created_at: member?.created_at,
    };
};


const Dashboard = ({ toggleTheme, colorScheme }) => {

    const [showCharts, setShowCharts] = useState(false);
    // const [searchTerm, setSearchTerm] = useState('');
    const [showModal, setShowModal] = useState(false);
    const [systemForModal, setSystemForModal] = useState('');
    const { loanDisplayData, setLoanDisplayData, fetchAll, results } = useResults();
    const { isChartsVisible, user } = useAuth();
    const isClientAdmin = user?.activeRole === 'client_admin' || user?.activeRole === 'dokrunch_admin';
    const canViewCredits = ['loan_officer', 'client_admin', 'dokrunch_admin'].includes(user?.activeRole);
    const workspaceId = useMemo(() => getWorkspaceId(user), [user]);
    const [orgUsers, setOrgUsers] = useState([]);
    const [orgUsersLoading, setOrgUsersLoading] = useState(false);
    const [orgUsersError, setOrgUsersError] = useState(null);
    const [creditMetrics, setCreditMetrics] = useState(null);
    const [creditMetricsLoading, setCreditMetricsLoading] = useState(false);
    const [creditMetricsError, setCreditMetricsError] = useState(null);

    const addNewLoans = async (system) => {
        const res = await API.get('/get-loans/');
        const newLoans = await res.data.filter(loan => loan.status === 'New' && loan.system === system);
        setLoanDisplayData(prev => {
            // Create a Set of existing loanIds for faster lookup
            const existingLoanIds = new Set(prev.map(loan => loan.loan_id));

            // Filter out any new loans that already exist in the array
            const uniqueNewLoans = newLoans.filter(loan => !existingLoanIds.has(loan.loan_id));

            // Only add the unique loans to the previous array
            return [...prev, ...uniqueNewLoans];
        });
    }

    // const handleModal = (system) => {
    //     setShowModal(true);
    //     setSystemForModal(system);
    // }

    useEffect(() => {
        if (!user) return;
        (async () => await fetchAll())();
    }, [user]);

    useEffect(() => {
        if (!isClientAdmin) return;
        if (!workspaceId) {
            setOrgUsers([]);
            setOrgUsersError('Workspace setup is missing for this account.');
            return;
        }
        let isMounted = true;

        const fetchUsers = async () => {
            setOrgUsersLoading(true);
            setOrgUsersError(null);
            try {
                const response = await PricingAPI.get(`/api/workspaces/${workspaceId}/members/`, {
                    params: {
                        product_slug: PRODUCT_CLIENT_SLUG,
                        _ts: Date.now(),
                    },
                });
                if (isMounted) {
                    const nextUsers = (response.data?.members || [])
                        .map(normalizeWorkspaceMember)
                        .filter((member) => member.id);
                    setOrgUsers(nextUsers);
                }
            } catch (error) {
                if (isMounted) {
                    setOrgUsersError('Unable to load organization members.');
                }
            } finally {
                if (isMounted) {
                    setOrgUsersLoading(false);
                }
            }
        };

        fetchUsers();

        return () => {
            isMounted = false;
        };
    }, [isClientAdmin, workspaceId]);

    useEffect(() => {
        if (!canViewCredits) return;
        let isMounted = true;

        const fetchCreditMetrics = async () => {
            setCreditMetricsLoading(true);
            setCreditMetricsError(null);
            try {
                const response = await PricingAPI.get('/client-metrics/');
                if (isMounted) {
                    setCreditMetrics(response.data || null);
                }
            } catch (error) {
                if (isMounted) {
                    setCreditMetricsError('Unable to load credit metrics.');
                }
            } finally {
                if (isMounted) {
                    setCreditMetricsLoading(false);
                }
            }
        };

        fetchCreditMetrics();

        return () => {
            isMounted = false;
        };
    }, [canViewCredits, user?.client_id]);

    const organizationName =
        user?.company_name ||
        user?.company?.name ||
        user?.organization?.name ||
        user?.loan_officer_profile?.company_name ||
        'Your Organization';

    const formatCount = (value) => (Number.isFinite(value) ? value.toLocaleString('en-US') : '—');
    const formatCredits = (value) => {
        if (value === null || value === undefined) return 'Unlimited';
        return formatCount(Number(value));
    };

    const creditsRemaining = creditMetrics?.credits_remaining;
    const creditsSpent = creditMetrics?.credits_spent;
    const pendingCreditCost = creditMetrics?.pending_credit_cost;
    const dashboardErrors = [orgUsersError, creditMetricsError].filter(Boolean);

    const documentStats = useMemo(() => {
        const documents = Array.isArray(results) ? results : [];
        const processedStatuses = new Set(['completed', 'post_processed', 'processed', 'validated', 'approved']);
        const pendingStatuses = new Set(['pending', 'processing']);
        const rejectedStatuses = new Set(['error', 'invalid']);

        const processed = documents.filter((doc) => {
            const status = (doc?.status || '').toString().toLowerCase();
            const validatedStatus = (doc?.validated_status || '').toString().toLowerCase();
            if (validatedStatus === 'rejected') return false;
            return processedStatuses.has(status) || validatedStatus === 'approved';
        }).length;

        const pending = documents.filter((doc) => {
            const status = (doc?.status || '').toString().toLowerCase();
            return pendingStatuses.has(status);
        }).length;

        const failed = documents.filter((doc) => {
            const status = (doc?.status || '').toString().toLowerCase();
            const validatedStatus = (doc?.validated_status || '').toString().toLowerCase();
            return rejectedStatuses.has(status) || validatedStatus === 'rejected';
        }).length;

        return {
            total: documents.length,
            processed,
            pending,
            failed,
        };
    }, [results]);

    const memberStats = useMemo(() => {
        const users = Array.isArray(orgUsers) ? orgUsers : [];
        const normalizeRoles = (roles) => {
            if (Array.isArray(roles)) return roles;
            if (roles) return [roles];
            return [];
        };

        const total = users.length;
        const loanOfficers = users.filter((member) => normalizeRoles(member.role).includes('loan_officer')).length;
        const clientAdmins = users.filter((member) => normalizeRoles(member.role).includes('client_admin')).length;
        return { total, loanOfficers, clientAdmins };
    }, [orgUsers]);

    const loanStats = useMemo(() => {
        const loans = Array.isArray(loanDisplayData) ? loanDisplayData : [];
        const closedStatuses = new Set([
            'completed',
            'closed',
            'archived',
            'cancelled',
            'canceled',
            'denied',
            'withdrawn',
        ]);

        const statusCounts = loans.reduce((acc, loan) => {
            const label = loan?.status || 'Unknown';
            acc[label] = (acc[label] || 0) + 1;
            return acc;
        }, {});

        const closed = loans.filter((loan) => {
            const status = (loan?.status || '').toString().toLowerCase();
            return closedStatuses.has(status);
        }).length;

        return {
            total: loans.length,
            closed,
            open: Math.max(loans.length - closed, 0),
            statusCounts,
        };
    }, [loanDisplayData]);

    const loansWithProgress = loanDisplayData.map(loan => ({
        ...loan,
        progress: Math.floor(Math.random() * 100)
    }));

    return (
        <Layout title={'Dashboard'} noHeader={true} >
            {!isClientAdmin && (
                isChartsVisible == false ?
                    <FixedMetricsBar loans={loanDisplayData} /> :
                    <div className={styles.topSection}>
                        <DashboardMetrics loans={loanDisplayData} />
                    </div>
            )}
            <DashboardLayout>
                <div id="overview" className={`${styles.contentSection} ${styles.active}`}>
                    {isClientAdmin && (
                        <div className={styles.companyOverview}>
                            <div className={styles.sectionHeader}>
                                <div>
                                    <h2 className={styles.sectionTitle}>Organization Overview</h2>
                                    <p className={styles.sectionSubtitle}>{organizationName}</p>
                                </div>
                                <div className={styles.orgStats}>
                                    <span className={styles.statItem}>
                                        Members: {orgUsersLoading ? '—' : formatCount(memberStats.total)}
                                    </span>
                                    <span className={styles.statItem}>
                                        Loan Officers: {orgUsersLoading ? '—' : formatCount(memberStats.loanOfficers)}
                                    </span>
                                    <span className={styles.statItem}>
                                        Admins: {orgUsersLoading ? '—' : formatCount(memberStats.clientAdmins)}
                                    </span>
                                    <span className={styles.statItem}>
                                        Credits Left: {creditMetricsLoading ? '—' : formatCredits(creditsRemaining)}
                                    </span>
                                </div>
                            </div>
                            <div className={styles.orgMetricsGrid}>
                                <div className={styles.orgMetricCard}>
                                    <span className={styles.orgMetricLabel}>Credits Remaining</span>
                                    <span className={styles.orgMetricValue}>
                                        {creditMetricsLoading ? '—' : formatCredits(creditsRemaining)}
                                    </span>
                                    <span className={styles.orgMetricMeta}>
                                        {creditMetricsLoading
                                            ? 'Loading credits'
                                            : creditsRemaining === null || creditsRemaining === undefined
                                                ? 'No credit cap configured'
                                                : `Spent ${formatCount(Number(creditsSpent) || 0)} | Pending ${formatCount(Number(pendingCreditCost) || 0)}`}
                                    </span>
                                </div>
                                <div className={styles.orgMetricCard}>
                                    <span className={styles.orgMetricLabel}>Documents Processed</span>
                                    <span className={styles.orgMetricValue}>{formatCount(documentStats.processed)}</span>
                                    <span className={styles.orgMetricMeta}>of {formatCount(documentStats.total)} total</span>
                                </div>
                                <div className={styles.orgMetricCard}>
                                    <span className={styles.orgMetricLabel}>Documents Pending</span>
                                    <span className={styles.orgMetricValue}>{formatCount(documentStats.pending)}</span>
                                    <span className={styles.orgMetricMeta}>Processing queue</span>
                                </div>
                                <div className={styles.orgMetricCard}>
                                    <span className={styles.orgMetricLabel}>Open Applications</span>
                                    <span className={styles.orgMetricValue}>{formatCount(loanStats.open)}</span>
                                    <span className={styles.orgMetricMeta}>of {formatCount(loanStats.total)} total</span>
                                </div>
                                <div className={styles.orgMetricCard}>
                                    <span className={styles.orgMetricLabel}>Closed Applications</span>
                                    <span className={styles.orgMetricValue}>{formatCount(loanStats.closed)}</span>
                                    <span className={styles.orgMetricMeta}>Completed and archived</span>
                                </div>
                                <div className={styles.orgMetricCard}>
                                    <span className={styles.orgMetricLabel}>Members</span>
                                    <span className={styles.orgMetricValue}>
                                        {orgUsersLoading ? '—' : formatCount(memberStats.total)}
                                    </span>
                                    <span className={styles.orgMetricMeta}>Active organization users</span>
                                </div>
                                <div className={styles.orgMetricCard}>
                                    <span className={styles.orgMetricLabel}>Loan Officers</span>
                                    <span className={styles.orgMetricValue}>
                                        {orgUsersLoading ? '—' : formatCount(memberStats.loanOfficers)}
                                    </span>
                                    <span className={styles.orgMetricMeta}>Licensed officers</span>
                                </div>
                            </div>
                            <div className={styles.orgStatusRow}>
                                {Object.entries(loanStats.statusCounts).map(([status, count]) => (
                                    <span key={status} className={styles.orgStatusPill}>
                                        {status}: {formatCount(count)}
                                    </span>
                                ))}
                            </div>
                            {dashboardErrors.length > 0 && (
                                <p className={styles.orgError}>{dashboardErrors.join(' ')}</p>
                            )}
                        </div>
                    )}
                    {/* <div className="mb-6">
                        <NotificationPanel title="Test Notifications" />
                    </div> */}
                    {showCharts && (
                        <div className={styles.chartsSection}>
                            <p>Charts would be displayed here.</p>
                        </div>
                    )}
                    {!isClientAdmin && (
                        <div className={styles.pipelineSection}>
                        <div className={styles.sectionHeader}>
                            <h2 className={styles.sectionTitle}>Loan Pipeline</h2>
                            <div className={styles.pipelineStats}>
                                <div className=" flex flex-row justify-center items-center gap-2 text-sm px-4 py-2 bg-primary text-white rounded-md cursor-pointer" ><span><RefreshCcw className=" text-sm w-5 h-5"/></span>External LOS Pull</div>   
                                <div className=" flex flex-row justify-center items-center gap-2 text-sm px-4 py-2 bg-primary text-white rounded-md cursor-pointer" ><span><RefreshCcw className=" text-sm w-5 h-5"/></span>Broker LOS Pull</div>  
                                {canViewCredits && (
                                    <span className={styles.statItem}>
                                        Credits Left: {creditMetricsLoading ? '—' : formatCredits(creditsRemaining)}
                                    </span>
                                )}
                                <span className={styles.statItem}>New: {loanDisplayData.filter(loan => loan.status === 'New').length}</span>
                                <span className={styles.statItem}>In Progress: {loanDisplayData.filter(loan => loan.status === 'In Progress').length}</span>
                                <span className={styles.statItem}>Completed: {loanDisplayData.filter(loan => loan.status === 'Completed').length}</span>
                            </div>
                        </div>
                        <TableLayout loans={loansWithProgress} toggleTheme={toggleTheme} colorScheme={colorScheme} />
                    </div>
                    )}
                </div>
                {showModal && (
                    <DataPullModal
                        dataSource={systemForModal}
                        onClose={() => setShowModal(false)}
                        onAdd={() => addNewLoans(systemForModal)}
                    />
                )}
            </DashboardLayout>
        </Layout>
    )
}

export default Dashboard;
