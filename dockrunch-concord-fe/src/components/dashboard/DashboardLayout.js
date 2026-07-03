import { useRouter } from 'next/router';
import Link from 'next/link';
import styles from '@/styles/dashboard.module.css';
import { inter } from '@/utils/fonts';

const DashboardLayout = ({ children }) => {

    const router = useRouter();

    const isActive = (path) => {
        return router.pathname === path ? 'active' : "";
    };

    return (
        <div className={styles.container}>
            <div className={['tabs', inter.className].join(' ')}>
                <Link href="/dashboard" className={isActive("/dashboard")}>
                    Overview
                </Link>
                <Link href="/dashboard/tasks" className={isActive("/dashboard/tasks")}>
                    Tasks
                </Link>
                <Link href="/dashboard/reports" className={isActive("/dashboard/reports")}>
                    Reports
                </Link>
                <Link href="/dashboard/analytics" className={isActive("/dashboard/analytics")}>
                   Analytics
                </Link>
            </div>
            <div className={'content'}>
                {children}
            </div>
        </div>
    )
}

export default DashboardLayout