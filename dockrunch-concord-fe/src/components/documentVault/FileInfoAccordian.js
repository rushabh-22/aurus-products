import { useState } from 'react';
import styles from '@/styles/process-history.module.css';
import useGetRelativeTime from '@/hooks/useGetRelativeTime';
import useRenderResults from '@/hooks/useRenderResults';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
    faFileAlt, faDownload, faHistory,
    faRefresh, faCalendar, faChevronDown,
    faChevronUp
} from '@fortawesome/free-solid-svg-icons';

const getStatusClass = (status) => {
    // Get status class based on status string
    switch (status.toLowerCase()) {
        case 'success':
            return 'statusCompleted';
        case 'completed':
            return 'statusCompleted';
        case 'uploading':
            return 'statusInProgress';
        case 'processing':
            return 'statusInProgress';
        case 'pending':
            return 'statusInProgress';
        case 'error':
            return 'statusRejected';
        default:
            return 'statusNew';
    }
};

const FileInfoAccordian = ({ results, processing, handleReprocessing, confirmDelete }) => {

    const [expandedLogId, setExpandedLogId] = useState(null);
    const { handleDownload } = useRenderResults();
    

    const toggleLogDetails = (logId) => {
        setExpandedLogId(expandedLogId === logId ? null : logId);
    };

    const getRelativeTime = useGetRelativeTime();

    return (
        <div className={styles.infoAccordionContainer}>
            {/* File Info Section */}
            <div className={styles.accordionSection}>
                <div className={styles.accordionHeader}>
                    <div className={styles.accordionTitle}>
                        <FontAwesomeIcon icon={faFileAlt} className={styles.accordionIcon} />
                        <h3>File Information</h3>
                    </div>
                </div>
                <div className={styles.accordionBody}>
                    <div className={styles.fileInfoContent}>
                        <div className={styles.fileInfoItem}>
                            <div className={styles.fileInfoLabel}>File Name:</div>
                            <div className={styles.fileInfoValue}>{results?.name}</div>
                        </div>
                        <div className={styles.fileInfoItem}>
                            <div className={styles.fileInfoLabel}>Uploaded:</div>
                            <div className={styles.fileInfoValue}>{getRelativeTime(results?.uploaded_at)}</div>
                        </div>
                        <div className={styles.fileInfoItem}>
                            <div className={styles.fileInfoLabel}>Last Updated:</div>
                            <div className={styles.fileInfoValue}>{getRelativeTime(results?.updated)}</div>
                        </div>
                        <div className={styles.fileInfoItem}>
                            <div className={styles.fileInfoLabel}>Status:</div>
                            <div className={styles.fileInfoValue}>
                                <span className={['status', getStatusClass(results.status)].join(' ')}>
                                    {results.status[0].toUpperCase() + results.status.slice(1)}
                                </span>
                            </div>
                        </div>
                        <div className={styles.fileInfoActions}>
                            <button
                                onClick={() => handleDownload(results.file, results.name)}
                                className={'actionButton'}
                                aria-label={`Download ${results?.name}`}
                            >
                                <FontAwesomeIcon icon={faDownload} />
                                Download File
                            </button>
                            {!processing && (
                                <>
                                    <button
                                        onClick={() => handleReprocessing(results)}
                                        className={'actionButton'}
                                    >
                                        <FontAwesomeIcon icon={faRefresh} />
                                        Process Again
                                    </button>
                                    <button
                                        onClick={confirmDelete}
                                        className={styles.deleteButton}
                                        aria-label={`Delete ${results?.name}`}
                                    >
                                        Delete File
                                        <FontAwesomeIcon icon={faFileAlt} />
                                    </button>
                                </>
                            )}
                        </div>
                    </div>
                </div>
            </div>
            {/* Processing History Section with Accordion for logs */}
            <div className={styles.accordionSection}>
                <div className={styles.accordionHeader}>
                    <div className={styles.accordionTitle}>
                        <FontAwesomeIcon icon={faHistory} className={styles.accordionIcon} />
                        <h3>Processing History</h3>
                        <div className={styles.processingCount}>
                            {results?.extraction_logs.length} {results?.extraction_logs && results.extraction_logs.length === 1 ? 'processing attempt' : 'processing attempts'}
                        </div>
                    </div>
                </div>
                <div className={styles.accordionBody}>
                    <div className={styles.logsListContainer}>
                        {results?.extraction_logs.length > 0 ? (
                            results.extraction_logs.map((log, index) => (
                                <div key={index} className={styles.logAccordionItem}>
                                    <div
                                        className={styles.logSummary}
                                        onClick={() => toggleLogDetails(log.id)}
                                    >
                                        <div className={styles.logSummaryLeft}>
                                            <FontAwesomeIcon
                                                icon={expandedLogId === log.id ? faChevronUp : faChevronDown}
                                                className={styles.logToggleIcon}
                                            />
                                            <div className={styles.logDate}>
                                                <FontAwesomeIcon icon={faCalendar} />
                                                {getRelativeTime(log.timestamp)}
                                            </div>
                                        </div>
                                        <div className={`${styles.logStatus} ${getStatusClass(log.status)}`}>
                                            {log.status}
                                        </div>
                                    </div>

                                    {expandedLogId === log.id && (
                                        <div className={styles.logDetails}>
                                            <div className={styles.logDetailsItem}>
                                                <strong>Model:</strong> {log.model || 'Null'}
                                            </div>
                                            {/* {log.processing_time && (
                                                    <div className={styles.logDetailsItem}>
                                                        <strong>Processing Time:</strong> {log.processing_time}s
                                                    </div>
                                                )} */}
                                            {log.message && (
                                                <div className={styles.logDetailsItem}>
                                                    <strong>Message:</strong> {log.message}
                                                </div>
                                            )}
                                            {/* {log.details && (
                                                    <div className={styles.logDetailsItem}>
                                                        <strong>Details:</strong>
                                                        <pre className={styles.logDetailsPre}>
                                                            {typeof log.details === 'object'
                                                                ? JSON.stringify(log.details, null, 2)
                                                                : log.details}
                                                        </pre>
                                                    </div>
                                                )} */}
                                        </div>
                                    )}
                                </div>
                            ))
                        ) : (
                            <div className={styles.noLogsMessage}>
                                No processing history available
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}

export default FileInfoAccordian