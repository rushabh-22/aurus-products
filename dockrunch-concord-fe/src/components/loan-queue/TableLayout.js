import styles from '@/styles/loan-queue.module.css';
import { inter } from '@/utils/fonts';
import useGetRelativeTime from "@/hooks/useGetRelativeTime";
import { useResults } from '@/context/ResultsContext';
import { useRouter } from 'next/router';
import { useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faArrowDownWideShort, faArrowUpWideShort, faSort } from '@fortawesome/free-solid-svg-icons';

const TableLayout = ({ loans }) => {

    const { setSelectedLoan } = useResults();
    const getRelativeTime = useGetRelativeTime();
    const router = useRouter();
    const [sortConfig, setSortConfig] = useState({ key: null, direction: 'ascending' });

    const priorityStyleNames = {
        'High': styles.highPriority,
        'Medium': styles.mediumPriority,
        'Low': styles.lowPriority
    }

    // Should match status choices from loan_application model in backend.
    const statusStyleNames = {
        New: 'statusNew',
        'In Progress': 'statusInProgress',
        Verified: 'statusCompleted',
        Completed: 'statusCompleted',
        Error: 'statusRejected',
        'Missing Docs': 'statusRejected',
    }

    const getButtonText = (status) => {
        switch (status) {
            case 'New':
                return 'Start';
            case 'In Progress':
                return 'Continue';
            case 'Verified':
                return 'Reconcile';
            case 'Completed':
                return 'View';
            case 'Error':
                return 'Review';
            case 'Missing Docs':
                return 'Review';
            default:
                return 'Review';
        }
    }

    const handleActionClick = (status, loanID) => {
        // console.log(`Action clicked for loan ${loanID} with status ${status}`);
        setSelectedLoan(loans.find(loan => loan.id === loanID));
        router.push(`/document-vault/${loanID}`)
    }

    const handleSort = (key) => {
        let direction = 'ascending';
        if (sortConfig.key === key && sortConfig.direction === 'ascending') {
            direction = 'descending';
        }
        setSortConfig({ key, direction });
    };

    const sortedLoans = [...loans].sort((a, b) => {
        if (!sortConfig.key) return 0;

        let aValue = a[sortConfig.key];
        let bValue = b[sortConfig.key];

        // Handle special cases
        if (sortConfig.key === 'created_at') {
            aValue = new Date(aValue).getTime();
            bValue = new Date(bValue).getTime();
        } else if (sortConfig.key === 'priority') {
            // Custom priority sorting: Low < Medium < High
            const priorityOrder = { 'Low': 0, 'Medium': 1, 'High': 2 };
            aValue = priorityOrder[aValue] || 0;
            bValue = priorityOrder[bValue] || 0;
        } else if (sortConfig.key === 'status') {
            // Custom status sorting: New > In Progress > Missing Docs > Verified > Completed
            const statusOrder = {
                'New': 0,
                'In Progress': 1,
                'Missing Docs': 2,
                'Verified': 3,
                'Completed': 4,
                'Error': 5
            };
            aValue = statusOrder[aValue] || 0;
            bValue = statusOrder[bValue] || 0;
        }

        if (aValue < bValue) {
            return sortConfig.direction === 'ascending' ? -1 : 1;
        }
        if (aValue > bValue) {
            return sortConfig.direction === 'ascending' ? 1 : -1;
        }
        return 0;
    });

    const getSortIcon = (columnKey) => {
        if (sortConfig.key !== columnKey) return <FontAwesomeIcon icon={faSort} className={styles.sortIcon} />;
        return sortConfig.direction === 'ascending'
            ? <FontAwesomeIcon icon={faArrowUpWideShort} className={styles.sortIconActive} />
            : <FontAwesomeIcon icon={faArrowDownWideShort} className={styles.sortIconActive} />;
    };

    return (
        <div className={styles.tableContainer}>
            <table className={inter.className}>
                <thead>
                    <tr>
                        <th
                            onClick={() => handleSort('loan_id')}
                            className={`${styles.sortableHeader} ${sortConfig.key === 'loan_id' ? styles.activeSortHeader : ''}`}
                        >
                            <span>{getSortIcon('loan_id')}Loan ID</span>
                        </th>
                        <th
                            onClick={() => handleSort('name')}
                            className={`${styles.sortableHeader} ${sortConfig.key === 'name' ? styles.activeSortHeader : ''}`}
                        >
                            <span>{getSortIcon('name')}Borrower Name</span>
                        </th>
                        <th
                            onClick={() => handleSort('created_at')}
                            className={`${styles.sortableHeader} ${sortConfig.key === 'created_at' ? styles.activeSortHeader : ''}`}
                        >
                            <span>{getSortIcon('created_at')}Received Date</span>
                        </th>
                        <th
                            onClick={() => handleSort('priority')}
                            className={`${styles.sortableHeader} ${sortConfig.key === 'priority' ? styles.activeSortHeader : ''}`}
                        >
                            <span>{getSortIcon('priority')}Priority</span>
                        </th>
                        <th
                            onClick={() => handleSort('uploaded_files_count')}
                            className={`${styles.sortableHeader} ${sortConfig.key === 'uploaded_files_count' ? styles.activeSortHeader : ''}`}
                        >
                            <span>{getSortIcon('uploaded_files_count')}Documents</span>
                        </th>
                        <th
                            onClick={() => handleSort('status')}
                            className={`${styles.sortableHeader} ${sortConfig.key === 'status' ? styles.activeSortHeader : ''}`}
                        >
                            <span>{getSortIcon('status')}Status</span>
                        </th>
                        <th><span>Actions</span></th>
                    </tr>
                </thead>
                <tbody>
                    {sortedLoans.map((loan, idx) => (
                        <tr key={idx} className={styles.row}>
                            <td>{loan.loan_id}</td>
                            <td>{loan.name}</td>
                            <td>{getRelativeTime(loan.created_at)}</td>
                            <td>
                                <span className={priorityStyleNames[loan.priority]}>
                                    {loan.priority}
                                </span>
                            </td>
                            <td className={loan.uploaded_files_count < 8 ? styles.warningDocCount : styles.normalDocCount}>
                                <span>
                                    {loan.uploaded_files_count}/8
                                </span>
                            </td>
                            <td>
                                <span className={['status', statusStyleNames[loan.status]].join(' ')}>{loan.status}</span>
                            </td>
                            <td>
                                <button
                                    className='actionButton w-[100px] justify-center'
                                    onClick={() => handleActionClick(loan.status, loan.loan_id)}
                                    style={{ padding: '0.5rem' }}
                                >
                                    {getButtonText(loan.status)}
                                </button>
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    )
}

export default TableLayout