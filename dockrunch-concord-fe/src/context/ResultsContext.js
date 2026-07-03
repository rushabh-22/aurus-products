import { createContext, useContext, useState, useEffect } from 'react';
import { API } from '@/utils/API';
import { useAuth } from './AuthContext';
import { toast } from 'react-toastify';

const ResultContext = createContext();

export function ResultProvider({ children }) {

    const [result, setResult] = useState(null);
    const [results, setResults] = useState([]);
    const [viewMode, setViewMode] = useState('list');
    const { user, logout } = useAuth();
    const [loanDisplayData, setLoanDisplayData] = useState([]);
    const [loading, setLoading] = useState(false);
    const [selectedLoan, setSelectedLoan] = useState(null);
    const [loanFiles, setLoanFiles] = useState([]);

    const fetchAll = async () => {
        // console.log('Fetching all loans and documents');
        if (!user) return; // Ensure user is authenticated before fetching data
        try {
            const res = await API.get('/get-loans/');
            const fewNewLoans = res.data.filter(loan => loan.status === 'New').slice(0, 5);
            const restOfLoans = res.data.filter(loan => loan.status !== 'New');
            if (loanDisplayData.length === 0) {
                setLoanDisplayData([...fewNewLoans, ...restOfLoans]);
            } else {
                setLoanDisplayData(res.data);
            }
            const res1 = await API.get('/list-docs/');
            setResults(res1.data);
        } catch (error) {
            console.log(error);
        }
    };

    const fetchData = async (loan_id, isReprocessing = false) => {
        // console.log('Fetching data for loan ID:', loan_id, isReprocessing ? '(Reprocessing)' : '');
        if (selectedLoan && selectedLoan.loan_id === loan_id && !isReprocessing) { // Check if loan data is already in context
            // get loan data from context if available
            setLoanFiles(results.filter(file => file.loan_application.loan_id === selectedLoan.loan_id));
        } else { // Fetch loan data and files from API if not found in context
            try {
                setLoading(true);
                // console.log('Fetching loan data from API for loan ID:', loan_id);
                const response = await API.get('/get-loan/', { params: { loan_id } });
                setSelectedLoan(response.data.loan);
                setLoanFiles(response.data.uploaded_files)
                setLoading(false);
            } catch (err) {
                console.log(err);
                toast.error("Failed to load loan information. Please try again later.");
                await logout();
                // window.location.href = '/login';
            }
        }
    };

    const calculateCaseReadiness = (loanFiles) => {
        if (!loanFiles || loanFiles.length === 0) {
            return 0;
        }
        const approvedCount = loanFiles.filter(file => file.validated_status === 'approved').length;
        const totalFiles = loanFiles.length;
        return Math.round((approvedCount / totalFiles) * 100);
    }

    const buildMetricsData = (caseReadiness) => ([
        {
            title: 'LTV',
            value: 72,
            max: 100,
            color: '#2563eb'
        },
        {
            title: 'DTI',
            value: 36,
            max: 100,
            color: '#10b981'
        },
        {
            title: 'Credit Score',
            value: 712,
            max: 850,
            color: '#f59e0b'
        },
        {
            title: 'Case Readiness',
            value: caseReadiness,
            max: 100,
            color: caseReadiness === 100 ? '#10b981' : '#e30b25'
        }
    ]);

    const [metricsData, setMetricsData] = useState(buildMetricsData(calculateCaseReadiness(loanFiles)));

    useEffect(() => {
        const caseReadiness = calculateCaseReadiness(loanFiles);
        setMetricsData(buildMetricsData(caseReadiness));
    }, [loanFiles]);

    // useEffect(() => {
    //     // add other role based permission checks here
    //     if (!user) return;
    //     (async () => await fetchAll())();
    // }, [user]);

    const statusOptions = [
        { value: 'All Statuses', label: 'All Statuses' },
        { value: 'New', label: 'New' },
        { value: 'In Progress', label: 'In Progress' },
        { value: 'Verified', label: 'Verified' },
        { value: 'Completed', label: 'Completed' },
        { value: 'Error', label: 'Error' },
        { value: 'Missing Docs', label: 'Missing Docs' }
    ]

    const priortyOptions = [
        { value: 'All Priorities', label: 'All Priorities' },
        { value: 'High', label: 'High' },
        { value: 'Medium', label: 'Medium' },
        { value: 'Low', label: 'Low' }
    ]

    const timeOptions = [
        { value: 'All Time', label: 'All Time' },
        { value: 'Last 24 Hours', label: 'Last 24 Hours' },
        { value: 'Last 7 Days', label: 'Last 7 Days' },
        { value: 'Last 30 Days', label: 'Last 30 Days' },
        { value: 'Last 90 Days', label: 'Last 90 Days' }
    ]

    const values = {
        statusOptions,
        priortyOptions,
        timeOptions,
        result, setResult,
        viewMode, setViewMode,
        metricsData,
        loanDisplayData, setLoanDisplayData,
        loading, setLoading,
        selectedLoan, setSelectedLoan,
        loanFiles, setLoanFiles,
        results, setResults,
        fetchAll, fetchData
    }

    return (
        <ResultContext.Provider value={values}>
            {children}
        </ResultContext.Provider>
    )
}

export function useResults() {
    return useContext(ResultContext)
}
