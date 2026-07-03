import Image from 'next/image';
import { useEffect, useMemo, useState } from 'react';
import styles from '@/styles/popupModal.module.css';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCog } from '@fortawesome/free-solid-svg-icons';
import dockrunLogo from '@/assets/dockrun_light.jpeg';

const ProcessingPopup = ({ previews }) => {
    const messages = useMemo(() => [
        'Analyzing documents.',
        'Extracting key details.',
        'Validating information.',
        'Connecting the dots.',
        'Making sense of the paperwork.',
        'Reading between the lines.',
        'Turning paperwork into insight.',
        'From documents to decisions.',
        'Less paperwork. More clarity.',
        'Finding what matters.',
        'Documents in. Intelligence out.',
        'Processing with precision.',
        'Structured. Verified. Ready.',
        'Order from chaos.',
        'Accuracy in progress.'
    ], []);

    const [messageIndex, setMessageIndex] = useState(0);
    const MESSAGE_INTERVAL_MS = 3600;

    useEffect(() => {
        const id = setInterval(() => {
            setMessageIndex((idx) => (idx + 1) % messages.length);
        }, MESSAGE_INTERVAL_MS);
        return () => clearInterval(id);
    }, [messages.length]);

    const calculateProgress = () => {

        // If there are previews, calculate progress based on completed previews
        if (previews.length > 0) {
            const completedCount = previews.filter(p => p.status?.toLowerCase() === 'complete').length;
            return Math.round((completedCount / previews.length) * 100);
        }

        // Fallback (shouldn't reach here based on the conditions above)
        return 0;
    };

    const progress = calculateProgress();

    return (
        <div className={styles.processingBackdrop}>
            <div className={styles.processingModal}>
                <FontAwesomeIcon icon={faCog} spin />
                <h3>Processing Your Documents</h3>
                <p>Please wait while we analyze your uploaded documents and extract relevant information...</p>
                <p key={messageIndex} className={styles.processingMessage}>
                    {messages[messageIndex]}
                </p>
                <div className={styles.processingProgress}>
                    <div className={styles.progressBar}>
                        <div className={styles.progressFill} style={{ width: `${progress}%` }} />
                    </div>
                    <span>Processing Documents ({previews.filter(p => p.status?.toLowerCase() === 'complete').length} of {previews.length})</span>
                </div>
                <div className={styles.processingBrand}>
                    <div className={styles.processingBrandGlow} />
                    <Image
                        src={dockrunLogo}
                        alt="DoKrunch"
                        width={56}
                        height={56}
                        className={styles.processingBrandLogo}
                        priority
                    />
                </div>
            </div>
        </div>
    )
}

export default ProcessingPopup
