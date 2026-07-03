import Link from 'next/link';
import { useRouter } from 'next/router';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
    faChartBar,
    faUserPlus,
    faUsers,
} from '@fortawesome/free-solid-svg-icons';
import { useAuth } from '@/context/AuthContext';
import { roleNames } from '@/utils/lib';
import styles from '@/styles/clientAdmin.module.css';

const navItems = [
    {
        href: '/client-admin',
        label: 'Overview',
        hint: 'Team activity and seat usage',
        icon: faChartBar,
    },
    {
        href: '/client-admin/invite',
        label: 'Add User',
        hint: 'Create and provision new accounts',
        icon: faUserPlus,
    },
    {
        href: '/client-admin/users',
        label: 'Manage Team',
        hint: 'Roles, status controls, bulk actions',
        icon: faUsers,
    },
];

const ClientAdminModuleLayout = ({ title, description, children }) => {
    const { pathname } = useRouter();
    const { user } = useAuth();
    const activeRole = user?.activeRole || user?.role?.[0] || 'unknown';
    const activeRoleLabel = roleNames[activeRole] || activeRole;
    const clientId = user?.client_id || 'Pending';
    const isActivePath = (href) => (
        href === '/client-admin'
            ? pathname === href
            : pathname === href || pathname.startsWith(`${href}/`)
    );

    const linkClassName = (href) => {
        const isCurrent = isActivePath(href);
        return [
            styles.moduleNavLink,
            isCurrent ? styles.moduleNavLinkActive : '',
        ].filter(Boolean).join(' ');
    };

    return (
        <div className={styles.modulePage}>
            <header className={styles.moduleHero}>
                <div>
                    <p className={styles.heroEyebrow}>Client Admin</p>
                    <h1 className={styles.heroTitle}>{title}</h1>
                    <p className={styles.heroDescription}>{description}</p>
                </div>
                <div className={styles.heroMeta}>
                    <p className={styles.heroMetaLabel}>Active Role</p>
                    <p className={styles.heroMetaValue}>{activeRoleLabel}</p>
                    <p className={styles.heroMetaLabel}>Client ID</p>
                    <p className={styles.heroMetaValue}>{clientId}</p>
                </div>
            </header>

            <div className={styles.moduleShell}>
                <aside className={styles.moduleSidebar}>
                    <nav className={styles.moduleNav} aria-label="Client admin sections">
                        {navItems.map((item) => (
                            <Link
                                key={item.href}
                                href={item.href}
                                className={linkClassName(item.href)}
                                aria-current={isActivePath(item.href) ? 'page' : undefined}
                            >
                                <FontAwesomeIcon icon={item.icon} className={styles.moduleNavIcon} />
                                <span>
                                    <p className={styles.moduleNavLabel}>{item.label}</p>
                                    <p className={styles.moduleNavHint}>{item.hint}</p>
                                </span>
                            </Link>
                        ))}
                    </nav>
                    <div className={styles.sidebarTip}>
                        Keep at least two active admins assigned before changing admin roles.
                    </div>
                </aside>

                <section className={styles.moduleContent}>{children}</section>
            </div>
        </div>
    );
};

export default ClientAdminModuleLayout;
