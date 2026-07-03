import Layout from '@/components/layout/Layout';
import UserManagementSection from '@/components/admin/UserManagementSection';
import ClientAdminModuleLayout from '@/components/admin/ClientAdminModuleLayout';
import { useAuth } from '@/context/AuthContext';
import styles from '@/styles/clientAdmin.module.css';

const ClientAdminInvite = () => {
    const { user, loading } = useAuth();
    const isAdminUser = user?.role?.includes('client_admin') || user?.role?.includes('dokrunch_admin');

    return (
        <Layout title="Client Admin - Add User">
            <ClientAdminModuleLayout
                title="Add Team Member"
                description="Create user accounts with the right role and access level from one place."
            >
                {loading ? (
                    <p className={styles.notice}>Loading client admin module...</p>
                ) : !isAdminUser ? (
                    <p className={styles.notice}>You do not have permission to create users.</p>
                ) : (
                    <UserManagementSection
                        showHeader={false}
                        showUsersSection={false}
                        className={styles.userManagementScope}
                    />
                )}
            </ClientAdminModuleLayout>
        </Layout>
    );
};

export default ClientAdminInvite;
