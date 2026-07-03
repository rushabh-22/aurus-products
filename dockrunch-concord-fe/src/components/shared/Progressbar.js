import styles from '@/styles/progress-bar.module.css';

const ProgressBar = ({ previews = [] }) => {

    const calculateProgress = () => {
        if (previews.length === 0) return 0;

        const completedCount = previews.filter(p => p.status?.toLowerCase() === 'complete').length;
        return Math.round((completedCount / previews.length) * 100);
    };

    const progress = calculateProgress();
    // const completedDocuments = previews.filter(p => p.status?.toLowerCase() === 'complete').length;


    if (previews.length === 0) return null;

    return (
        <div className={styles.container}>
            <div className={styles.progressBar}>
                <div
                    className={styles.progressFill}
                    style={{ width: `${progress}%` }}
                />
            </div>
            <span className={styles.progressText}>{`${progress}%`}</span>
        </div>
    );
};

export default ProgressBar;