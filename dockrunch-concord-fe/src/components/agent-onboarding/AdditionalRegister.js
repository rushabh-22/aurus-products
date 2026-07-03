import RegisterForm from "./RegisterForm";
import styles from '@/styles/agentOnboarding.module.css';
const AdditionalRegister = ({ registrationType, onComplete, onClose }) => {

    const isOrganization = registrationType === 'organization';

    return (
        <div className={styles.successModal}>
            <div
                className={[
                    styles.successModalCard,
                    isOrganization ? styles.successModalCardNoScroll : ''
                ].join(' ')}
            >
                <RegisterForm
                    registrationType={registrationType}
                    onComplete={onComplete}
                    onClose={isOrganization ? onClose : undefined}
                    disableInternalScroll={isOrganization}
                />
            </div>
        </div>
    )
}

export default AdditionalRegister
