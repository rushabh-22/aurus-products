import React from 'react';
import styles from '@/styles/document-vault.module.css';
import { useResults } from '@/context/ResultsContext';

const FixedMetricsBar = ({ selectedLoan }) => {
    const { metricsData } = useResults();
    if (!selectedLoan) {
        return null;
    }

    return (
        <div className={styles.fixedMetricsBar}>
            {/* Loan-specific metrics */}
            <div className={`${styles.metricItem} ${styles.loanMetric}`}>
                <span className={styles.metricLabel}>Loan</span>
                <span className={styles.metricValue}>#{selectedLoan.loan_id}</span>
            </div>
            <div className={styles.metricSeparator}></div>
            <div className={`${styles.metricItem} ${styles.loanMetric}`}>
                <span className={styles.metricLabel}>Amount</span>
                <span className={styles.metricValue}>{selectedLoan.amount_formatted}</span>
            </div>
            <div className={styles.metricSeparator}></div>
            <div className={`${styles.metricItem} ${styles.loanMetric}`}>
                <span className={styles.metricLabel}>Status</span>
                <span className={styles.metricValue}>{selectedLoan.status}</span>
            </div>
            <div className={styles.metricSeparator}></div>

            <div className={styles.metricSpacer}></div>

            {/* Existing metrics from the old component */}
            {metricsData.map((metric, index) => (
                <React.Fragment key={metric.title}>
                    <div className={styles.metricItem}>
                        <span className={styles.metricLabel}>{metric.title}</span>
                        <span className={styles.metricValue}>{metric.value}{metric.max === 100 ? '%' : ''}</span>
                    </div>
                    {index < metricsData.length - 1 && <div className={styles.metricSeparator}></div>}
                </React.Fragment>
            ))}
        </div>
    );
};

export default FixedMetricsBar; 