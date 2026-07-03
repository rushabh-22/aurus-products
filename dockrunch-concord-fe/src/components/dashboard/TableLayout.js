import { useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import styles from '@/styles/dashboard.module.css';
import { useResults } from '@/context/ResultsContext';
import UploadModal from './UploadModal';
import PrimaryDocumentModal from './primaryDocModal';
import EmailModal from './emailModal';
import ScanPullModal from './ScanPullModal';
import { inter } from '@/utils/fonts';
import { API } from '@/utils/API';
import ConfirmModal from '../shared/ConfirmModal';
import TableRow from './TableRow';
import { ChevronUp, ChevronDown } from 'lucide-react';
import { addDaysToBusinessDate, parseBusinessDate } from '@/utils/dates';

const TableLayout = ({ loans , toggleTheme, colorScheme }) => {

    const { selectedLoan, setSelectedLoan, metricsData, results } = useResults();
    const [showUploadModal, setShowUploadModal] = useState(false);
    const [showScanPullModal, setShowScanPullModal] = useState(false);
    const [showEmailModal, setShowEmailModal] = useState(false);
    const [showPrimaryDocModal, setShowPrimaryDocModal] = useState(false);
    const [showDeleteModal, setShowDeleteModal] = useState(false);
    const [sortConfig, setSortConfig] = useState({ column: null, direction: 'asc' });
    const router = useRouter();

    

// const [displayData, setDisplayData] = useState(null);
// console.log('Selected Loan in TableLayout:', displayData);
// useEffect(() => {
//   if (!selectedLoan?.all_borrowers) {
//     setDisplayData(selectedLoan);
//     return;
//   }

//   const primaryBorrower = selectedLoan.all_borrowers.find(
//     b => b.role === 'primary_borrower'
//   );

//   if (!primaryBorrower?.borrower_info) {
//     setDisplayData(selectedLoan);
//     return;
//   }

//   const updatedBorrowers = selectedLoan.all_borrowers.map(borrower =>
//     borrower.role === 'primary_borrower'
//       ? {
//           ...borrower,
//           borrower_info: { ...primaryBorrower.borrower_info }
//         }
//       : borrower
//   );

//   setDisplayData({
//     ...selectedLoan,
//     all_borrowers: updatedBorrowers
//   });
// }, [selectedLoan]);


    const getOriginationDate = (loan) => parseBusinessDate(loan.origination_date || loan.created_at);
    const getExpirationDate = (loan) => {
        if (loan.expiration_date) {
            return parseBusinessDate(loan.expiration_date);
        }
        return addDaysToBusinessDate(loan.origination_date || loan.created_at, 60);
    };

    const getSortableValue = (loan, column) => {
        switch (column) {
            case 'name':
                return loan.name ?? '';

            case 'amount':
                return Number(loan.amount) || 0;

            case 'interest':
                // interest is NOT on loan directly → normalize it
                return Number(loan.interest ?? 4.2);

            case 'address':
                return loan.address ?? '';

            case 'system':
                return loan.system ?? '';

            case 'caseReadiness':
                return getCaseReadiness(loan);

            case 'origination': {
                const date = getOriginationDate(loan);
                return date ? date.getTime() : 0;
            }

            case 'expiration': {
                const date = getExpirationDate(loan);
                return date ? date.getTime() : 0;
            }

            default:
                return '';
        }
    };

    const handleClosePrimaryDocModal = () => {
        setShowPrimaryDocModal(false);
        setSelectedLoan(null);
    }

    const handleDeleteLoanApplication = async (loan) => {
        try {
            if (!loan) {
                return;
            }
            await API.delete('/archive-loan/', { params: { loan_id: loan.loan_id } });
            router.reload();
        } catch (error) {
            console.error('Error deleting loan application:', error);
        } finally {
            setShowDeleteModal(false);
            setSelectedLoan(null);

        }
    };

    const handleSort = (column) => {
        setSortConfig(prev => ({
            column,
            direction: prev.column === column && prev.direction === 'asc' ? 'desc' : 'asc'
        }));
    };

    const getCaseReadiness = (loan) => {
        const loanFilesForRow = (results || []).filter(file => file.loan_application && file.loan_application.loan_id === loan.loan_id);
        if (!loanFilesForRow || loanFilesForRow.length === 0) {
            const caseMetric = metricsData?.find((metric) => metric.title === 'Case Readiness');
            return caseMetric ? caseMetric.value : 0;
        }
        const approvedCount = loanFilesForRow.filter(f => f.validated_status === 'approved').length;
        return Math.round((approvedCount / loanFilesForRow.length) * 100);
    };

    // const sortedLoans = [...loans].sort((a, b) => {
    //     if (!sortConfig.column) return 0;

    //     let aValue = a[sortConfig.column];
    //     let bValue = b[sortConfig.column];

    //     // Handle caseReadiness special case
    //     if (sortConfig.column === 'caseReadiness') {
    //         aValue = getCaseReadiness(a);
    //         bValue = getCaseReadiness(b);
    //     }

    //     // Handle null/undefined values
    //     if (aValue === null || aValue === undefined) aValue = '';
    //     if (bValue === null || bValue === undefined) bValue = '';

    //     // Numeric comparison
    //     if (typeof aValue === 'number' && typeof bValue === 'number') {
    //         return sortConfig.direction === 'asc' ? aValue - bValue : bValue - aValue;
    //     }

    //     // String comparison
    //     const aStr = String(aValue).toLowerCase();
    //     const bStr = String(bValue).toLowerCase();
    //     if (sortConfig.direction === 'asc') {
    //         return aStr.localeCompare(bStr);
    //     } else {
    //         return bStr.localeCompare(aStr);
    //     }
    // });
    const sortedLoans = loans
    .map((loan, index) => ({
        loan,
        index, // original position
    }))
    .sort((a, b) => {
        if (!sortConfig.column) {
            return a.index - b.index; // preserve original order
        }

        const aValue = getSortableValue(a.loan, sortConfig.column);
        const bValue = getSortableValue(b.loan, sortConfig.column);

        // 1️⃣ Numeric comparison
        if (typeof aValue === 'number' && typeof bValue === 'number') {
            if (aValue !== bValue) {
                return sortConfig.direction === 'asc'
                    ? aValue - bValue
                    : bValue - aValue;
            }
        } else {
            // 2️⃣ String comparison
            const aStr = String(aValue).toLowerCase();
            const bStr = String(bValue).toLowerCase();

            if (aStr !== bStr) {
                return sortConfig.direction === 'asc'
                    ? aStr.localeCompare(bStr)
                    : bStr.localeCompare(aStr);
            }
        }

        // 3️⃣ STABILITY GUARANTEE (tie-breaker)
        return a.index - b.index;
    })
    .map(item => item.loan);


    const SortHeader = ({ label, column }) => {
        const isActive = sortConfig.column === column;
        return (
            <th 
                style={{ minWidth: column === 'name' ? '150px' : column === 'amount' ? '50px' : column === 'interest' ? '60px' : column === 'address' ? '200px' : column === 'system' ? '100px' : '90px', cursor: 'pointer', userSelect: 'none' }}
                onClick={() => handleSort(column)}
                className={styles.sortablePipelineHeader}
            >
                <div className={styles.sortHeaderContent}>
                    {label}
                    {isActive ? (
                        sortConfig.direction === 'asc' ? 
                        <ChevronUp size={14} className={styles.sortIcon} /> : 
                        <ChevronDown size={14} className={styles.sortIcon} />
                    ) : (
                        <ChevronUp size={14} className={styles.sortIconMuted} />
                    )}
                </div>
            </th>
        );
    };

    return (
        <div className={[styles.pipelineTableContainer, inter.className].join(' ')}>
            <table className={styles.pipelineTable}>
                <thead>
                    <tr>
                        <SortHeader label="Borrower" column="name" />
                        <SortHeader label="Amount" column="amount" />
                        <SortHeader label="Rate (%)" column="interest" />
                        <SortHeader label="Origination" column="origination" />
                        <SortHeader label="Expiration" column="expiration" />
                        <SortHeader label="Property" column="address" />
                        <SortHeader label="Source" column="system" />
                        <SortHeader label="Progress" column="caseReadiness" />
                        <th style={{ minWidth: '200px', textAlign: 'center' }}>Actions</th>
                    </tr>
                </thead>
                <tbody>
                    {sortedLoans.map((loan, idx) => (
                        <TableRow
                           key={loan.loan_id} 
                            loan={loan}
                            toggleTheme={toggleTheme}
                            colorScheme={colorScheme}
                            setShowUploadModal={setShowUploadModal}
                            setShowPrimaryDocModal={setShowPrimaryDocModal}
                            setShowEmailModal={setShowEmailModal}
                            setShowScanPullModal={setShowScanPullModal}
                            setShowDeleteModal={setShowDeleteModal}
                        />
                    ))}
                </tbody>
            </table>
            {showUploadModal && selectedLoan && (
                <UploadModal
                    loan={selectedLoan}
                    onClose={() => setShowUploadModal(false)}
                />
            )}
            {showPrimaryDocModal && selectedLoan && (
                <PrimaryDocumentModal
                    loan={selectedLoan}
                    onClose={() => handleClosePrimaryDocModal()}
                />
            )}
            {showScanPullModal && (
                <ScanPullModal
                    loan={selectedLoan}
                    onClose={() => setShowScanPullModal(false)}
                />
            )}
            {showEmailModal && selectedLoan && (
                <EmailModal
                    loan={selectedLoan}
                    onClose={() => setShowEmailModal(false)}
                />
            )}
            {showDeleteModal && (
                <ConfirmModal
                    data={
                        {
                            title: 'Delete Loan Application',
                            message: 'Are you sure you want to delete this loan application?',
                        }
                    }
                    onConfirm={() => handleDeleteLoanApplication(selectedLoan)}
                    onCancel={() => setShowDeleteModal(false)}
                />
            )}
        </div>
    )
}

export default TableLayout
