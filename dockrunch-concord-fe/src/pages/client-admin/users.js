import Layout from '@/components/layout/Layout';
import UserManagementSection from '@/components/admin/UserManagementSection';
import ClientAdminModuleLayout from '@/components/admin/ClientAdminModuleLayout';
import { useAuth } from '@/context/AuthContext';
import styles from '@/styles/clientAdmin.module.css';

const ClientAdminUsers = () => {
    const { user, loading } = useAuth();
    const isAdminUser = user?.role?.includes('client_admin') || user?.role?.includes('dokrunch_admin');

    return (
        <Layout title="Client Admin - Team Directory">
            <ClientAdminModuleLayout
                title="Team Directory"
                description="Manage account status, roles, and bulk user actions for your organization."
            >
                {loading ? (
                    <p className={styles.notice}>Loading client admin module...</p>
                ) : !isAdminUser ? (
                    <p className={styles.notice}>You do not have permission to manage users.</p>
                ) : (
                    <UserManagementSection
                        showHeader={false}
                        showCreateSection={false}
                        className={styles.userManagementScope}
                    />
                )}
            </ClientAdminModuleLayout>
        </Layout>
    );
};

export default ClientAdminUsers;
