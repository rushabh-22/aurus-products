import { useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import Head from 'next/head';
import VerificationPending from '@/components/verification/VerificationPending';
import styles from '@/styles/verificationPending.module.css';

const VerificationPendingPage = () => {
    const router = useRouter();
    const [userData, setUserData] = useState(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        try {
            const pendingUserData = localStorage.getItem('pendingUser');
            if (pendingUserData) {
                const user = JSON.parse(pendingUserData);
                // Check if already approved - redirect to dashboard
                if (user?.loan_officer_profile?.verification_status === 'approved') {
                    localStorage.removeItem('pendingUser');
                    router.push('/dashboard');
                    return;
                }
                setUserData(user);
            }
        } catch (error) {
            console.error('Error loading user data:', error);
        } finally {
            setLoading(false);
        }
    }, [router]);

    // Must be called before conditional rendering (outside the if statement)
    const loanOfficerProfile = userData?.loan_officer_profile;
    const verificationStatus = loanOfficerProfile?.verification_status || 'pending';

    useEffect(() => {
        if (verificationStatus === 'approved') {
            localStorage.removeItem('pendingUser');
            router.push('/dashboard');
        }
    }, [verificationStatus, router]);

    if (loading) {
        return (
            <>
                <Head>
                    <title>Verification In Progress - DoKrunch LOS</title>
                </Head>
                <div className={styles.professionalLoadingContainer}>
                    <div className={styles.loadingCard}>
                        <div className={styles.loadingBrand}>
                            <div className={styles.brandIcon}>DoKrunch</div>
                        </div>
                        <div className={styles.loadingSpinnerWrapper}>
                            <div className={styles.loadingSpinner}>
                                <svg fill="none" viewBox="0 0 24 24" className={styles.spinnerSvg}>
                                    <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" opacity="0.25"></circle>
                                    <path fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                                </svg>
                            </div>
                        </div>
                        <div className={styles.loadingTextSection}>
                            <h2 className={styles.loadingTitle}>Verifying Your Profile</h2>
                            <p className={styles.loadingSubtitle}>Please wait while we load your verification details...</p>
                        </div>
                        <div className={styles.loadingProgressBar}>
                            <div className={styles.progressFill}></div>
                        </div>
                        <div className={styles.loadingDots}>
                            <span className={styles.dot}></span>
                            <span className={styles.dot}></span>
                            <span className={styles.dot}></span>
                        </div>
                    </div>
                </div>
            </>
        );
    }

    return (
        <>
            <Head>
                <title>
                    {verificationStatus === 'pending' ? 'Verification In Progress' : 
                     verificationStatus === 'rejected' ? 'Verification Unsuccessful' :
                     'Verification Complete'} - DoKrunch LOS
                </title>
            </Head>
            <VerificationPending
                email={userData?.email}
                status={verificationStatus}
                note={loanOfficerProfile?.verification_note}
            />
        </>
    );
};

export default VerificationPendingPage;
