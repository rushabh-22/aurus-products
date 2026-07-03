import styles from '@/styles/document-vault.module.css';
import Link from 'next/link';
import { inter } from '@/utils/fonts';

const VaultLayout = ({ children }) => {
    return (
        <>
            <div className={styles.l2Menu}>
                <Link href="#" className={`${styles.l2MenuItem} ${styles.l2MenuItemActive}`}>All Documents</Link>
                <Link href="#" className={styles.l2MenuItem}>Pending Verification</Link>
                <Link href="#" className={styles.l2MenuItem}>Verified</Link>
                <Link href="#" className={styles.l2MenuItem}>Rejected</Link>
                <Link href="#" className={styles.l2MenuItem}>Missing Documents</Link>
            </div>
            <div className={inter.className}>
                {children}
            </div>
        </>
    )
}

export default VaultLayout