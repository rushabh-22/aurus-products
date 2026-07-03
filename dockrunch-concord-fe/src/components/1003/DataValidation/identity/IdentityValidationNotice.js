import styles from '@/styles/identities1003.module.css';

const IdentityValidationNotice = ({ message }) => (
    <div className={styles.validationProgress}>
        <div className={styles.validationTitle}>Identifying document required</div>
        <div className={styles.validationList}>
            <div className={styles.validationItem}>
                <span className={styles.validationName}>{message}</span>
            </div>
        </div>
    </div>
);

export default IdentityValidationNotice;
