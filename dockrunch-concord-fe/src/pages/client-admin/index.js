import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faArrowUpRightFromSquare } from '@fortawesome/free-solid-svg-icons';
import Layout from '@/components/layout/Layout';
import ClientAdminModuleLayout from '@/components/admin/ClientAdminModuleLayout';
import { useAuth } from '@/context/AuthContext';
import { PricingAPI } from '@/utils/API';
import { roleNames } from '@/utils/lib';
import styles from '@/styles/clientAdmin.module.css';

const getUserDisplayName = (item) => {
    const fullName = `${item.first_name || ''} ${item.last_name || ''}`.trim();
    return fullName || item.username || item.email || 'Unknown User';
};

const PRODUCT_CLIENT_SLUG =
  String(process.env.NEXT_PUBLIC_PRODUCT_SLUG || 'loan').trim().toLowerCase() === 'concord'
    ? 'loan'
    : String(process.env.NEXT_PUBLIC_PRODUCT_SLUG || 'loan').trim().toLowerCase();

const getWorkspaceId = (user) => (
    user?.workspace_id ||
    user?.workspace?.id ||
    user?.organization?.workspace_id ||
    user?.subscription_context?.workspace_id ||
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

const ClientAdminOverview = () => {
    const { user, loading: authLoading } = useAuth();
    const [users, setUsers] = useState([]);
    const [totalCount, setTotalCount] = useState(0);
    const [seatUsage, setSeatUsage] = useState({ limit: null, used: null, remaining: null });
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const [lastSyncedAt, setLastSyncedAt] = useState(null);

    const isAdminUser = user?.role?.includes('client_admin') || user?.role?.includes('dokrunch_admin');
    const workspaceId = useMemo(() => getWorkspaceId(user), [user]);

    const fetchSummary = useCallback(async () => {
        if (!isAdminUser) return;
        if (!workspaceId) {
            setUsers([]);
            setTotalCount(0);
            setSeatUsage({ limit: null, used: null, remaining: null });
            setError('Workspace setup is missing for this account.');
            return;
        }
        setLoading(true);
        setError(null);
        try {
            const [membersResponse, seatResponse] = await Promise.all([
                PricingAPI.get(`/api/workspaces/${workspaceId}/members/`, {
                    params: {
                        product_slug: PRODUCT_CLIENT_SLUG,
                        _ts: Date.now(),
                    },
                }),
                PricingAPI.get('/api/products/catalog/clients/', {
                    params: {
                        product_slug: PRODUCT_CLIENT_SLUG,
                        _ts: Date.now(),
                    },
                }).catch(() => null),
            ]);

            const nextUsers = (membersResponse.data?.members || [])
                .map(normalizeWorkspaceMember)
                .filter((item) => item.id)
                .sort((left, right) => String(right.created_at || '').localeCompare(String(left.created_at || '')));
            const seatData = seatResponse?.data || {};
            setUsers(nextUsers);
            setTotalCount(nextUsers.length);
            setSeatUsage({
                limit: seatData.seat_limit ?? null,
                used: seatData.seat_used ?? nextUsers.filter((item) => item.is_active).length,
                remaining: seatData.seat_remaining ?? null,
            });
            setLastSyncedAt(new Date());
        } catch (requestError) {
            setError('Unable to load user summary right now.');
        } finally {
            setLoading(false);
        }
    }, [isAdminUser, workspaceId]);

    useEffect(() => {
        fetchSummary();
    }, [fetchSummary]);

    const summary = useMemo(() => {
        const activeUsers = users.filter((item) => item.is_active).length;
        const clientAdmins = users.filter((item) => (item.role || []).includes('client_admin')).length;
        const loanOfficers = users.filter((item) => (item.role || []).includes('loan_officer')).length;

        return {
            activeUsers,
            clientAdmins,
            loanOfficers,
        };
    }, [users]);

    const recentUsers = users.slice(0, 6);
    const lastSyncedText = lastSyncedAt ? lastSyncedAt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : null;

    return (
        <Layout title="Client Admin">
            <ClientAdminModuleLayout
                title="Administration Overview"
                description="Manage access, monitor seat usage, and keep your client operations organized."
            >
                {authLoading ? (
                    <p className={styles.notice}>Loading client admin module...</p>
                ) : !isAdminUser ? (
                    <p className={styles.notice}>You do not have permission to access client administration.</p>
                ) : (
                    <>
                        <div className={styles.metricGrid}>
                            <article className={styles.metricCard}>
                                <p className={styles.metricLabel}>Total Users</p>
                                <p className={styles.metricValue}>{totalCount}</p>
                                <p className={styles.metricMeta}>All users in this organization</p>
                            </article>
                            <article className={styles.metricCard}>
                                <p className={styles.metricLabel}>Active Accounts</p>
                                <p className={styles.metricValue}>{summary.activeUsers}</p>
                                <p className={styles.metricMeta}>Currently enabled users</p>
                            </article>
                            <article className={styles.metricCard}>
                                <p className={styles.metricLabel}>Client Admins</p>
                                <p className={styles.metricValue}>{summary.clientAdmins}</p>
                                <p className={styles.metricMeta}>Admin-level members</p>
                            </article>
                            <article className={styles.metricCard}>
                                <p className={styles.metricLabel}>Loan Officers</p>
                                <p className={styles.metricValue}>{summary.loanOfficers}</p>
                                <p className={styles.metricMeta}>Originations team members</p>
                            </article>
                        </div>

                        <div className={styles.contentGrid}>
                            <article className={styles.contentCard}>
                                <div className={styles.contentCardHeader}>
                                    <div>
                                        <h3 className={styles.contentCardTitle}>Recently Added Users</h3>
                                        <p className={styles.contentCardSubtitle}>Latest onboarding activity</p>
                                    </div>
                                    <div className={styles.cardActions}>
                                        <button
                                            type="button"
                                            className={styles.refreshButton}
                                            onClick={fetchSummary}
                                            disabled={loading}
                                        >
                                            {loading ? 'Refreshing...' : 'Refresh'}
                                        </button>
                                        <Link href="/client-admin/users" className={styles.contentLink}>
                                            Open Directory
                                            <FontAwesomeIcon icon={faArrowUpRightFromSquare} />
                                        </Link>
                                    </div>
                                </div>

                                {loading && <p className={styles.notice}>Loading summary...</p>}
                                {!loading && error && <p className={styles.error}>{error}</p>}
                                {!loading && !error && recentUsers.length === 0 && (
                                    <p className={styles.empty}>No users found for this organization.</p>
                                )}
                                {!loading && !error && recentUsers.length > 0 && (
                                    <div className={styles.list}>
                                        {recentUsers.map((item) => {
                                            const firstRole = item.role?.[0] || 'unknown';
                                            return (
                                                <div key={item.id} className={styles.listRow}>
                                                    <div>
                                                        <p className={styles.listName}>{getUserDisplayName(item)}</p>
                                                        <p className={styles.listMeta}>
                                                            {item.email} · {roleNames[firstRole] || firstRole}
                                                        </p>
                                                    </div>
                                                    <span
                                                        className={[
                                                            styles.statusPill,
                                                            item.is_active ? styles.statusPillActive : styles.statusPillInactive,
                                                        ].join(' ')}
                                                    >
                                                        {item.is_active ? 'Active' : 'Inactive'}
                                                    </span>
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                                {lastSyncedText && !loading && (
                                    <p className={styles.metaText}>Last synced at {lastSyncedText}</p>
                                )}
                            </article>

                            <article className={styles.contentCard}>
                                <div>
                                    <h3 className={styles.contentCardTitle}>Quick Actions</h3>
                                    <p className={styles.contentCardSubtitle}>Common admin workflows</p>
                                </div>
                                <div className={styles.quickActions}>
                                    <Link href="/client-admin/invite" className={styles.quickAction}>
                                        <span>
                                            <p className={styles.quickActionText}>Create New User</p>
                                            <p className={styles.quickActionHint}>Add a user and assign role-based access</p>
                                        </span>
                                        <FontAwesomeIcon icon={faArrowUpRightFromSquare} />
                                    </Link>
                                    <Link href="/client-admin/users" className={styles.quickAction}>
                                        <span>
                                            <p className={styles.quickActionText}>Review Team Directory</p>
                                            <p className={styles.quickActionHint}>Update status, roles, and bulk permissions</p>
                                        </span>
                                        <FontAwesomeIcon icon={faArrowUpRightFromSquare} />
                                    </Link>
                                    <Link href="/preferences" className={styles.quickAction}>
                                        <span>
                                            <p className={styles.quickActionText}>Company Preferences</p>
                                            <p className={styles.quickActionHint}>Manage branding and profile details</p>
                                        </span>
                                        <FontAwesomeIcon icon={faArrowUpRightFromSquare} />
                                    </Link>
                                </div>
                                {seatUsage.limit !== null && (
                                    <p className={styles.notice}>
                                        Seat usage: {seatUsage.used ?? 0}/{seatUsage.limit} ({seatUsage.remaining ?? 0} remaining)
                                    </p>
                                )}
                            </article>
                        </div>
                    </>
                )}
            </ClientAdminModuleLayout>
        </Layout>
    );
};

export default ClientAdminOverview;
