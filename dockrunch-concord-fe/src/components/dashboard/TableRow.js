import { useState, useEffect } from 'react';
import { useRouter } from 'next/router';
import { useResults } from '@/context/ResultsContext';
import useCurrencyFormat from '@/hooks/useCurrencyFormat';
import styles from '@/styles/dashboard.module.css';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { API } from '@/utils/API';
import {
    faDollarSign,
    faFileAlt,
    faUpload,
    faEnvelope,
    faTrash,
    faSquareArrowUpRight,
    faSnowflake
} from '@fortawesome/free-solid-svg-icons';
import { toast } from 'react-toastify';
import {
    addDaysToBusinessDate,
    formatBusinessDateInput,
    parseBusinessDate,
} from '@/utils/dates';

const TableRow = ({ loan,toggleTheme, colorScheme, setShowUploadModal, setShowPrimaryDocModal, setShowEmailModal, setShowScanPullModal, setShowDeleteModal }) => {

    const [loanData, setLoanData] = useState({ ...loan, interest: 4.2 });
    const { setSelectedLoan, metricsData, results, setLoanDisplayData } = useResults();
    const router = useRouter();
    const { formatCurrency, parseCurrency } = useCurrencyFormat();
    const [hoveredButton, setHoveredButton] = useState(null);
    const primaryBorrower = (loan?.all_borrowers || []).find(
        (borrower) => borrower?.role === 'primary_borrower'
    );
    const displayBorrowerName = (
        primaryBorrower?.borrower_info?.['borrower-info']?.fullName ||
        primaryBorrower?.name ||
        loan?.name ||
        ''
    ).trim();
    const loanFilesForRow = (results || []).filter(file => file.loan_application && file.loan_application.loan_id === loan.loan_id);
    const hasUploadedFiles = loanFilesForRow.length > 0 || Number(loan?.uploaded_files_count || 0) > 0;

    const handle1003Click = (loan) => {
        // console.log(`Showing 1003 for loan: ${loan.id}`);
        setSelectedLoan(loan);
        setShowPrimaryDocModal(true);
        // Implement your 1003 view logic here
    };

    const handleDocVualtClick = (loan) => {
        setSelectedLoan(loan);
        // console.log(loan);
        if (hasUploadedFiles) {
            router.push(`/document-vault/${loan.loan_id}`);
        } else {
            toast.info('Loan application has no files added yet.')
        }
        // 
    }

    const handleEmailClick = (loan) => {
        setSelectedLoan(loan);
        // console.log(loan);
        setShowEmailModal(true);
    };

    const handleUploadClick = (loan) => {
        setSelectedLoan(loan);
        setShowUploadModal(true);
    };

    const handleScanPullClick = (loan) => {
        setSelectedLoan(loan);
        setShowScanPullModal(true);
    }

    const handleFieldChange = (e) => {
        let value = e.target.value;
        if (e.target.name === 'interest') {
            let numericValue = value.replace(/[^0-9.]/g, '');

            // Handle multiple decimal points - keep only the first one
            const parts = numericValue.split('.');
            if (parts.length > 2) {
                numericValue = parts[0] + '.' + parts.slice(1).join('');
            }

            // Store as string to preserve decimal input (like "4.")
            value = numericValue;
        } else if (e.target.name === 'amount') {
            value = parseCurrency(value);
        }
        setLoanData((prevData) => ({
            ...prevData,
            [e.target.name]: value,
        }));
    };

    const getStatusDotClasses = (status) => {
        const base = 'inline-block rounded-full border w-3 h-3';

        switch (status) {
            case 'New':
                return `${base} border-emerald-400 bg-emerald-400`;
            case 'In Progress':
                return `${base} border-amber-400 bg-amber-400`;
            case 'Verified':
                return `${base} border-sky-400 bg-sky-400`;
            case 'Completed':
                return `${base} border-green-500 bg-green-500`;
            case 'Error':
                return `${base} border-red-500 bg-red-500`;
            case 'Rejected':
                return `${base} border-red-400 bg-red-400`;
            default:
                // For statuses like "Archived" or any unknown status, show only a white-bordered dot
                return `${base} border-white bg-transparent border-2 border-dotted`;
        }
    };

    const getSourceBadge = (source) => {
        switch (source) {
            case 'External LOS':
                return styles.encompass;
            case 'Broker POS':
                return styles.arive;
            default:
                return '';
        }
    }

    const hoverElement = (title, buttonId) => {
        return (
             <div className={`absolute bottom-[22px] right-6 bg-yellow-100 text-xs font-normal border-[1px] border-gray-400 text-black rounded-md rounded-br-none py-1 px-2 shadow-lg w-max transition  ${
    hoveredButton === buttonId ? "opacity-100" : "opacity-0 pointer-events-none"
  }`}>
                            {title}
                        </div>
        )
    }

    console.log(loanData);
    // Compute case readiness for this loan from the global `results` (all uploaded files)
    const caseReadiness = (() => {
        if (!loanFilesForRow || loanFilesForRow.length === 0) {
            // fallback to global metric if available
            const caseMetric = metricsData?.find((metric) => metric.title === 'Case Readiness');
            return caseMetric ? caseMetric.value : 0;
        }
        const approvedCount = loanFilesForRow.filter(f => f.validated_status === 'approved').length;
        return Math.round((approvedCount / loanFilesForRow.length) * 100);
    })();

    const EXPIRATION_WINDOW_DAYS = 60;
    const MS_PER_DAY = 24 * 60 * 60 * 1000;

    const getDiffDays = (startValue, endValue) => {
        const start = parseBusinessDate(startValue);
        const end = parseBusinessDate(endValue);
        if (!start || !end) return null;
        return Math.round((end - start) / MS_PER_DAY);
    };

    const formatDateInput = (value) => formatBusinessDateInput(value);

    const originationValue = loan.origination_date || loan.created_at;
    const expirationValue = loan.expiration_date || addDaysToBusinessDate(originationValue, EXPIRATION_WINDOW_DAYS);
    const originationInputValue = formatDateInput(originationValue);
    const expirationInputValue = formatDateInput(expirationValue);

    const [originationInput, setOriginationInput] = useState(originationInputValue);
    const [expirationInput, setExpirationInput] = useState(expirationInputValue);

    useEffect(() => {
        setOriginationInput(originationInputValue);
    }, [originationInputValue]);

    useEffect(() => {
        setExpirationInput(expirationInputValue);
    }, [expirationInputValue]);

    const updateLoanDates = async (payload) => {
        const res = await API.post('/update-loan-dates/', payload);
        const updatedLoan = res.data;
        setLoanDisplayData((prev) => prev.map((item) => (
            item.loan_id === updatedLoan.loan_id ? { ...item, ...updatedLoan } : item
        )));
        return updatedLoan;
    };

    const handleOriginationBlur = async () => {
        if (originationInput === originationInputValue) return;
        try {
            const computedExpiration = originationInput
                ? formatDateInput(addDaysToBusinessDate(originationInput, EXPIRATION_WINDOW_DAYS))
                : null;
            const updatedLoan = await updateLoanDates({
                loan_id: loan.loan_id,
                origination_date: originationInput || null,
                expiration_date: computedExpiration,
            });
            if (!updatedLoan) return;
            const nextOrigination = updatedLoan.origination_date || updatedLoan.created_at;
            const nextExpiration = updatedLoan.expiration_date || addDaysToBusinessDate(nextOrigination, EXPIRATION_WINDOW_DAYS);
            setOriginationInput(formatDateInput(nextOrigination));
            setExpirationInput(formatDateInput(nextExpiration));
        } catch (error) {
            console.error('Failed to update origination date:', error);
            setOriginationInput(originationInputValue);
            setExpirationInput(expirationInputValue);
        }
    };

    const handleExpirationBlur = async () => {
        if (expirationInput === expirationInputValue) return;
        try {
            const updatedLoan = await updateLoanDates({
                loan_id: loan.loan_id,
                expiration_date: expirationInput || null,
            });
            if (!updatedLoan) return;
            const nextOrigination = updatedLoan.origination_date || updatedLoan.created_at;
            const nextExpiration = updatedLoan.expiration_date || addDaysToBusinessDate(nextOrigination, EXPIRATION_WINDOW_DAYS);
            setOriginationInput(formatDateInput(nextOrigination));
            setExpirationInput(formatDateInput(nextExpiration));
        } catch (error) {
            console.error('Failed to update expiration date:', error);
            setOriginationInput(originationInputValue);
            setExpirationInput(expirationInputValue);
        }
    };

    const handleOriginationChange = (event) => {
        const nextValue = event.target.value;
        setOriginationInput(nextValue);
        const computed = nextValue ? formatDateInput(addDaysToBusinessDate(nextValue, EXPIRATION_WINDOW_DAYS)) : '';
        setExpirationInput(computed);
    };

    const handleExpirationChange = (event) => {
        const nextValue = event.target.value;
        setExpirationInput(nextValue);
    };

    const baseForDiff = originationInput || originationInputValue;
    const expirationDiffDays = getDiffDays(baseForDiff, expirationInput);
    const showExpirationWarning = expirationDiffDays !== null && expirationDiffDays > EXPIRATION_WINDOW_DAYS;
 

    return (
        <tr >
            <td
                className="
  flex items-center gap-4 whitespace-nowrap
  font-inter font-semibold
  text-primary
  mr-0 cursor-pointer
"
                onClick={() => handleDocVualtClick(loan)}
                title={`View Details for ${displayBorrowerName || loan.name}`}
            >
                  <span
                    className={getStatusDotClasses(loan.status)}
                    aria-label={loan.status}
                    title={loan.status}
                    style={{ marginLeft: "12px" }}
                />
                <div className=' flex flex-row justify-center items-center gap-2'>
                    {displayBorrowerName || loan.name}
                <FontAwesomeIcon icon={faSquareArrowUpRight} />
                </div>
            </td>
            <td className={styles.amount} >
                {/* <input
                    type="text"
                    value={formatCurrency(Number(loanData.amount))}
                    name='amount'
                    onChange={handleFieldChange}
                    className={styles.editableInput}
                    style={{ width: '140px' }}
                    placeholder="Amount"
                /> */}
                    {formatCurrency(Number(loanData.amount))}
            </td>
            <td className={styles.editableInput}>
                {/* <input
                    type="text"
                    value={loanData.interest ? `${loanData.interest}%` : ''}
                    name='interest'
                    onChange={handleFieldChange}
                    className={styles.editableInput}
                    style={{ width: '70px' }}
                    placeholder="Interest rate"
                /> */}
                {loanData.interest ? `${loanData.interest}%` : ''}
            </td>
             <td className={styles.editableInput}>
                {/* <input
                    type="text"
                    value={loanData.interest ? `${loanData.interest}%` : ''}
                    name='interest'
                    onChange={handleFieldChange}
                    className={styles.editableInput}
                    style={{ width: '70px' }}
                    placeholder="Interest rate"
                /> */}
                <input
                    type="date"
                    value={originationInput}
                    onChange={handleOriginationChange}
                    onBlur={handleOriginationBlur}
                    className={styles.editableInput}
                />
            </td>
             <td className={styles.editableInput}>
                {/* <input
                    type="text"
                    value={loanData.interest ? `${loanData.interest}%` : ''}
                    name='interest'
                    onChange={handleFieldChange}
                    className={styles.editableInput}
                    style={{ width: '70px' }}
                    placeholder="Interest rate"
                /> */}
                <div style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}>
                    <input
                        type="date"
                        value={expirationInput}
                        onChange={handleExpirationChange}
                        onBlur={handleExpirationBlur}
                        className={styles.editableInput}
                    />
                    {showExpirationWarning && (
                        <span
                            title="Expiration exceeds 60 days"
                            style={{
                                position: 'absolute',
                                top: '-7px',
                                right: '-7px',
                                background: '#fff7ed',
                                border: '1px solid #f59e0b',
                                borderRadius: '999px',
                                width: '20px',
                                height: '20px',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                color: '#b45309',
                                fontSize: '13px',
                                lineHeight: 1,
                                pointerEvents: 'none',
                                boxShadow: '0 1px 4px rgba(0, 0, 0, 0.2)'
                            }}
                        >
                        <FontAwesomeIcon icon={faDollarSign} />
                    </span>
                )}
                </div>
            </td>
            <td className=' flex flex-row justify-start items-start w-full text-start'>
                {/* <input
                    type="text"
                    value={loanData.address}
                    name='address'
                    onChange={handleFieldChange}
                    className={styles.editableInput}
                    placeholder="Property address"
                /> */}
                {loanData.address}
            </td>
            <td>
                <span className={`${styles.sourceBadge} ${getSourceBadge(loan.system)}`}>
                    {loan.system}
                </span>
            </td>
            {/* <td>
                <span className={styles.statusBadge}>
                    {loan.status}
                </span>
            </td> */}
            <td>
                <div className={styles.progressBar}>
                    <div className={styles.progressFill} style={{ width: `${caseReadiness}%` }}></div>
                </div>
                <span className={styles.progressText}>{caseReadiness}%</span>
            </td>
            <td>
                <div className={styles.actionButtons}>
                    <button className={styles.actionBtn} onClick={() => handle1003Click(loan)} 
                    onMouseEnter={() => setHoveredButton('view1003')}
                    onMouseLeave={() => setHoveredButton(null)}>
                        <FontAwesomeIcon icon={faFileAlt} />
                        {hoverElement("View 1003", 'view1003')}
                    </button>
                    <button className={styles.actionBtn} onClick={() => handleScanPullClick(loan)}
                    onMouseEnter={() => setHoveredButton('scan')}
                    onMouseLeave={() => setHoveredButton(null)}>
                        <svg xmlns="http://www.w3.org/2000/svg" version="1.1" viewBox="-5.0 -10.0 110.0 135.0" className={styles.scanIcon}>
                            <path
                                d="m12.5 62.492v16.668c0 9.2031 7.4609 16.664 16.664 16.664h41.668c9.2031 0 16.664-7.4609 16.664-16.664v-16.668h-8.332v16.668c0 4.6016-3.7305 8.332-8.332 8.332h-41.668c-4.6016 0-8.332-3.7305-8.332-8.332v-16.668zm83.332-16.664h-91.668v8.332h91.668zm-8.3359-8.3359v-16.664c0-9.207-7.4609-16.668-16.664-16.668h-41.668c-9.2031 0-16.664 7.4609-16.664 16.668v16.664h8.332v-16.664c0-4.6055 3.7305-8.3359 8.332-8.3359h41.668c4.6016 0 8.332 3.7305 8.332 8.3359v16.664z"
                                fillRule="evenodd"
                            />
                        </svg>
                        {hoverElement("Pull docs", 'scan')}
                    </button>
                    <button className={styles.actionBtn} onClick={() => handleUploadClick(loan)}
                    onMouseEnter={() => setHoveredButton('upload')}
                    onMouseLeave={() => setHoveredButton(null)}>
                        <FontAwesomeIcon icon={faUpload} />
                        {hoverElement("Upload", 'upload')}
                    </button>
                    <button className={styles.actionBtn} onClick={() => handleEmailClick(loan)}
                    onMouseEnter={() => setHoveredButton('email')}
                    onMouseLeave={() => setHoveredButton(null)}>
                        <FontAwesomeIcon icon={faEnvelope} />
                        {hoverElement("Send mail", 'email')}
                    </button>
                    <button className={styles.actionBtn}
                    //  onClick={() => handleEmailClick(loan)} 
                     onMouseEnter={() => setHoveredButton('freeze')}
                     onMouseLeave={() => setHoveredButton(null)}
                     >
                        <FontAwesomeIcon icon={faSnowflake} />
                        {hoverElement("Freeze loan", 'freeze')}
                    </button>
                    <button
                        className={styles.actionBtn}
                        onClick={() => {
                            setSelectedLoan(loan);
                            setShowDeleteModal(true);
                        }} 
                        onMouseEnter={() => setHoveredButton('delete')}
                        onMouseLeave={() => setHoveredButton(null)}
                    >
                        <FontAwesomeIcon icon={faTrash} />
                        {hoverElement("Archive loan", 'delete')}
                    </button>
                </div>
            </td>
        </tr>
    )
}

export default TableRow
