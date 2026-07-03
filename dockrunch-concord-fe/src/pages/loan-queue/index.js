import { useState } from "react";
import Layout from "@/components/layout/Layout";
import { useResults } from "@/context/ResultsContext";
import { inter } from "@/utils/fonts";
import TableLayout from "@/components/loan-queue/TableLayout";
import Select from 'react-select';
import styles from '@/styles/loan-queue.module.css';
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faSearch, faSync } from "@fortawesome/free-solid-svg-icons";

const LoanQueue = () => {

    const {
        loanDisplayData,
        statusOptions,
        priortyOptions,
        timeOptions,
        fetchAll
    } = useResults();

    const [filters, setFilters] = useState({
        status: statusOptions[0],
        priority: priortyOptions[0],
        time: timeOptions[0],
        search: '',
    });

    const getTimeFilterValue = (timeValue) => {
        switch (timeValue) {
            case 'Last 24 Hours':
                return 24 * 60 * 60 * 1000; // 24 hours in milliseconds
            case 'Last 7 Days':
                return 7 * 24 * 60 * 60 * 1000; // 7 days in milliseconds
            case 'Last 30 Days':
                return 30 * 24 * 60 * 60 * 1000; // 30 days in milliseconds
            case 'Last 90 Days':
                return 90 * 24 * 60 * 60 * 1000; // 90 days in milliseconds
            default:
                return 0; // 'All Time' or any other case
        }
    }

    const filteredLoans = loanDisplayData.filter(loan => {
        // Apply filters based on status, priority, and time
        const matchesStatus = filters.status.value === 'All Statuses' || loan.status === filters.status.value;
        const matchesPriority = filters.priority.value === 'All Priorities' || loan.priority === filters.priority.value;
        const matchesTime = filters.time.value === 'All Time' || new Date(loan.created_at) >= new Date(Date.now() - getTimeFilterValue(filters.time.value));
        // Search across multiple fields (loan_id and name)
        const searchTerm = filters.search.toLowerCase().trim();
        const matchSearch = searchTerm === '' ||
            loan.loan_id.toLowerCase().includes(searchTerm) ||
            (loan.name && loan.name.toLowerCase().includes(searchTerm));

        return matchesStatus && matchesPriority && matchesTime && matchSearch;
    });

    // TODO: Create states and add filters functions. Pass final filtered list to Table. Add single sorting function.

    return (
        <Layout title={'Loan Queue'}>
            <div className={['flex flex-col w-full z-0', inter.className].join(' ')}>
                <div className={styles.header}>
                    <div className="flex items-center gap-4">
                        <Select
                            options={statusOptions}
                            defaultValue={statusOptions[0]}
                            onChange={(e) => setFilters(prev => ({ ...prev, status: e }))}
                            className={styles.select1}
                            isSearchable={false}
                        />
                        <Select
                            options={priortyOptions}
                            defaultValue={priortyOptions[0]}
                            onChange={(e) => setFilters(prev => ({ ...prev, priority: e }))}
                            className={styles.select1}
                            isSearchable={false}
                        />
                        <Select
                            options={timeOptions}
                            defaultValue={timeOptions[0]}
                            onChange={(e) => setFilters(prev => ({ ...prev, time: e }))}
                            className={styles.select1}
                            isSearchable={false}
                        />
                        <button className="actionButton" onClick={() => fetchAll()}>
                            <FontAwesomeIcon icon={faSync} />
                            Refresh
                        </button>
                    </div>
                    <div className={styles.searchInput}>
                        <FontAwesomeIcon icon={faSearch} />
                        <input
                            type="text"
                            onChange={(e) => setFilters(prev => ({ ...prev, search: e.target.value }))}
                            placeholder="Search by Loan ID or Borrower Name"
                        />
                    </div>
                </div>
                <div className={'content'}>
                    <div>
                        <TableLayout loans={filteredLoans} />
                    </div>
                </div>
            </div>
        </Layout>
    )
}

export default LoanQueue