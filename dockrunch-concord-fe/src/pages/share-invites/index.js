import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/router';
import Head from 'next/head';
import QRCode from 'qrcode';
import Layout from "@/components/layout/Layout";
import styles from '@/styles/agentOnboarding.module.css';
import { useAuth } from '@/context/AuthContext';
import { toast } from 'react-toastify';
import { getUserDisplayName } from '@/utils/userDisplay';

const AgentWelcome = () => {

    const router = useRouter();
    const qrCanvasRef = useRef(null);
    const { user } = useAuth();
    const [trackingUrl, setTrackingUrl] = useState('');
    const [showCustomMessageModal, setShowCustomMessageModal] = useState(false);
    const [customMessage, setCustomMessage] = useState('');
    const [copyButtonText, setCopyButtonText] = useState('📋 Copy');
    const agentName = getUserDisplayName(user, 'your loan officer');

    const buildTrackingUrl = (profile) => {
        const referralCode = profile?.referral_code || (() => {
            try {
                const origin = typeof window !== 'undefined' ? window.location.origin : undefined;
                return new URL(profile?.referral_url || '', origin).searchParams.get('ref') || '';
            } catch {
                return '';
            }
        })();
        if (!referralCode) return '';
        const origin = typeof window !== 'undefined' ? window.location.origin : '';
        return `${origin}/?ref=${encodeURIComponent(referralCode)}`;
    };

    useEffect(() => {
        // Check if user and loan_officer_profile exist
        if (!user || !user.loan_officer_profile) return;

        const url = buildTrackingUrl(user.loan_officer_profile);
        setTrackingUrl(url);

        // Set custom message template
        setCustomMessage(`Hi! I'm ${agentName} and I'm here to help with your mortgage application. I've made the process simple and secure for you. Please use this link to get started: ${url}`);

        // Generate QR Code
        if (qrCanvasRef.current && url) {
            generateQRCode(url);
        }
    }, [agentName, user]);

    const generateQRCode = (url) => {
        if (qrCanvasRef.current) {
            QRCode.toCanvas(qrCanvasRef.current, url, {
                width: 200,
                margin: 2,
                color: {
                    dark: '#1f2937',
                    light: '#ffffff'
                }
            }, (error) => {
                if (error) console.error('QR Code generation error:', error);
            });
        }
    };

    const handleCopyUrl = () => {
        if (!trackingUrl) return;
        navigator.clipboard.writeText(trackingUrl).then(() => {
            setCopyButtonText('✅ Copied!');
            setTimeout(() => setCopyButtonText('📋 Copy'), 2000);
        });
    };

    const handleEmailShare = () => {
        const subject = 'Start Your Mortgage Application';
        const body = `Hi! I'm ${agentName} and I'm here to help with your mortgage application. Please use this secure link to get started: ${trackingUrl}`;
        window.open(`mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`);
    };

    const handleSmsShare = () => {
        const message = `Hi! I'm ${agentName}, your loan officer. Start your mortgage application here: ${trackingUrl}`;
        window.open(`sms:?body=${encodeURIComponent(message)}`);
    };

    const handleWhatsAppShare = () => {
        const message = `Hi! I'm ${agentName}, your loan officer. Start your mortgage application here: ${trackingUrl}`;
        window.open(`https://wa.me/?text=${encodeURIComponent(message)}`);
    };

    const handleNativeShare = () => {
        if (navigator.share) {
            navigator.share({
                title: 'Mortgage Application Link',
                text: `Start your mortgage application with ${agentName}`,
                url: trackingUrl
            });
        } else {
            handleCopyUrl();
        }
    };

    const handleCustomMessage = () => {
        const subject = 'Your Mortgage Application';
        window.open(`mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(customMessage)}`);
        setShowCustomMessageModal(false);
    };

    const handleDownloadText = () => {
        const content = `Loan Officer: ${agentName}\nTracking URL: ${trackingUrl}\n\nShare this link with potential clients to start their mortgage application.`;
        const blob = new Blob([content], { type: 'text/plain' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'loan-officer-tracking-url.txt';
        a.click();
        URL.revokeObjectURL(url);
    };

    const handleSocialMediaPost = () => {
        const text = `Looking for a mortgage? I'm here to help! Start your application: ${trackingUrl}`;
        const linkedinUrl = `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(trackingUrl)}`;
        window.open(linkedinUrl, '_blank');
    };

    const handleDownloadQr = () => {
        const canvas = qrCanvasRef.current;
        if (canvas) {
            const link = document.createElement('a');
            link.download = `${agentName.replace(/\s+/g, '-')}-qr-code.png`;
            link.href = canvas.toDataURL();
            link.click();
        }
    };

    const handlePrintQr = () => {
        const canvas = qrCanvasRef.current;
        if (canvas) {
            const printWindow = window.open('', '_blank');
            printWindow.document.write(`
                <html>
                    <head><title>QR Code - ${agentName}</title></head>
                    <body style="text-align: center; font-family: Inter, system-ui, Arial, Helvetica, sans-serif;">
                        <h2>${agentName}</h2>
                        <p>Scan to start your mortgage application</p>
                        <img src="${canvas.toDataURL()}" style="border: 2px solid #ccc; padding: 20px;">
                        <p style="font-size: 12px; color: #666;">${trackingUrl}</p>
                    </body>
                </html>
            `);
            printWindow.document.close();
            printWindow.print();
        }
    };

    const handleGoToDashboard = () => {
        router.push('/dashboard');
    };

    return (

        <Layout title={'Share Invites'}>
            <div className={styles.shareInvitesContainer}>
                <div className={styles.maxWidthContainer}>
                    {/* Header */}
                    <div className={styles.headerSection}>
                        <div className={styles.successBadge}>
                            <svg style={{ width: '1rem', height: '1rem', marginRight: '0.5rem' }} fill="currentColor" viewBox="0 0 20 20">
                                <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd"></path>
                            </svg>
                            Registration Successful!
                        </div>
                        <h1 className={styles.mainTitle}>Your Personal Tracking URL</h1>
                        <p className={styles.subtitle}>Share this link with potential clients to track referrals and generate leads</p>
                    </div>

                    <div className={styles.gridContainer}>
                        {/* Main URL Section */}
                        <div className={styles.mainContentArea}>
                            <div className={styles.shareCard}>
                                <h2 className={styles.cardTitle}>Your Tracking URL</h2>

                                <div className={styles.urlInputSection}>
                                    <div className={styles.urlInputWrapper}>
                                        <input
                                            type="text"
                                            readOnly
                                            value={trackingUrl || 'Tracking URL is being prepared...'}
                                            className={styles.urlInput}
                                        />
                                        <button
                                            type="button"
                                            onClick={handleCopyUrl}
                                            disabled={!trackingUrl}
                                            className={`${styles.copyButton} ${copyButtonText.includes('✅') ? styles.copyButtonSuccess : ''}`}
                                        >
                                            {copyButtonText}
                                        </button>
                                    </div>
                                </div>

                                <div className={styles.hintText}>
                                    💡 This URL automatically tracks all applicants who click it and attributes them to your account
                                </div>

                                {/* Quick Share Options */}
                                <div className={styles.quickShareGrid}>
                                    <button onClick={handleEmailShare} className={`${styles.shareButton} ${styles.emailButton}`}>
                                        📧 Email
                                    </button>
                                    <button onClick={handleSmsShare} className={`${styles.shareButton} ${styles.smsButton}`}>
                                        📱 SMS
                                    </button>
                                    <button onClick={handleWhatsAppShare} className={`${styles.shareButton} ${styles.whatsappButton}`}>
                                        💬 WhatsApp
                                    </button>
                                    <button onClick={handleNativeShare} className={`${styles.shareButton} ${styles.nativeShareButton}`}>
                                        🔗 Share
                                    </button>
                                </div>
                            </div>

                            {/* Advanced Sharing Options */}
                            <div className={styles.shareCard}>
                                <h3 className={styles.cardTitle}>Advanced Sharing Options</h3>

                                <div className={styles.advancedOptionsGrid}>
                                    <button
                                        onClick={() => setShowCustomMessageModal(true)}
                                        className={styles.advancedButton}
                                    >
                                        <div className={styles.advancedButtonTitle}>✏️ Custom Message</div>
                                        <div className={styles.advancedButtonDesc}>Create personalized message</div>
                                    </button>

                                    <button
                                        onClick={handleDownloadText}
                                        className={styles.advancedButton}
                                    >
                                        <div className={styles.advancedButtonTitle}>📄 Download Text</div>
                                        <div className={styles.advancedButtonDesc}>Save as .txt file</div>
                                    </button>

                                    <button
                                        onClick={() => toast.success('Business card generator would be implemented here')}
                                        className={styles.advancedButton}
                                    >
                                        <div className={styles.advancedButtonTitle}>🎴 Business Card</div>
                                        <div className={styles.advancedButtonDesc}>Create digital business card</div>
                                    </button>

                                    <button
                                        onClick={handleSocialMediaPost}
                                        className={styles.advancedButton}
                                    >
                                        <div className={styles.advancedButtonTitle}>📱 Social Media</div>
                                        <div className={styles.advancedButtonDesc}>LinkedIn, Facebook, Twitter</div>
                                    </button>
                                </div>
                            </div>
                        </div>

                        {/* Sidebar */}
                        <div className={styles.sidebarArea}>
                            {/* QR Code Section */}
                            <div className={styles.shareCard}>
                                <h3 className={styles.cardTitle} style={{ textAlign: 'center' }}>QR Code</h3>

                                <div className={styles.qrContainer}>
                                    <canvas ref={qrCanvasRef} width="200" height="200"></canvas>
                                </div>

                                <div className={styles.qrButtonsWrapper}>
                                    <button
                                        onClick={handleDownloadQr}
                                        className={styles.primaryButton}
                                    >
                                        📥 Download QR Code
                                    </button>
                                    <button
                                        onClick={handlePrintQr}
                                        className={styles.accentButton}
                                    >
                                        🖨️ Print QR Code
                                    </button>
                                </div>

                                <div className={styles.qrHint}>
                                    Perfect for business cards, flyers, or office displays
                                </div>
                            </div>

                            {/* Agent Info */}
                            <div className={styles.shareCard}>
                                <h3 className={styles.cardTitle}>Agent Information</h3>
                                <div className={styles.agentInfoSection}>
                                    <div className={styles.agentName}>
                                        {agentName}
                                    </div>
                                    {user?.email && (
                                        <div className={styles.agentDetail}>📧 {user.email}</div>
                                    )}
                                    {user?.loan_officer_profile?.dre_number && (
                                        <div className={styles.agentDetail}>🏛️ {user.loan_officer_profile.dre_number}</div>
                                    )}
                                    {user?.loan_officer_profile?.company_name && (
                                        <div className={styles.agentDetail}>🏢 {user.loan_officer_profile.company_name}</div>
                                    )}
                                </div>

                                <div className={styles.dashboardSection}>
                                    <button
                                        onClick={handleGoToDashboard}
                                        className={styles.successButton}
                                    >
                                        🏠 Go to Dashboard
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Custom Message Modal */}
                {showCustomMessageModal && (
                    <div className={styles.modal}>
                        <div className={styles.modalContent}>
                            <h3 className={styles.modalTitle}>Create Custom Message</h3>

                            <div className={styles.modalForm}>
                                <div>
                                    <label className={styles.label}>Message Template:</label>
                                    <textarea
                                        rows="4"
                                        className={styles.textarea}
                                        value={customMessage}
                                        onChange={(e) => setCustomMessage(e.target.value)}
                                        placeholder="Hi! I'm your loan officer and I'm here to help with your mortgage application..."
                                    />
                                </div>

                                <div className={styles.modalButtons}>
                                    <button
                                        onClick={() => setShowCustomMessageModal(false)}
                                        className={styles.cancelButton}
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        onClick={handleCustomMessage}
                                        className={styles.confirmButton}
                                    >
                                        Use Message
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </Layout>
    );
};

export default AgentWelcome;
