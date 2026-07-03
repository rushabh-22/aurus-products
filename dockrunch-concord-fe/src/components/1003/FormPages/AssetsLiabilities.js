import { useState, useEffect } from 'react';
import { useForm } from '@/context/1003FormContext';
import useDebouncedFormUpdate from '@/hooks/useDebouncedFormUpdate';
import styles from '@/styles/1003.module.css';
import NextBackButtons from '../NextBackButtons';
import useCurrencyFormat from '@/hooks/useCurrencyFormat';
import {
    ArrowDown,
    ArrowUp,
    ArrowUpDown,
    CheckCircle2,
    Info,
    Plus,
    Trash2
} from 'lucide-react';
import DatePicker from 'react-datepicker';
import SaveButton from '../SaveButton';
import {
    formatDateOnlyForStorage,
    parseBusinessDate,
    parseDateOnlyForPicker,
} from '@/utils/dates';

const AccountTypeDropdown = ({ name, value, handleInputChange, isAsset = true, style = {} }) => {
    const accountTypes = isAsset ? [
        'Checking',
        'Savings',
        'Money Market',
        'Certificate of Deposit',
        'Mutual Fund',
        'Stocks',
        'Stock Options',
        'Bonds',
        'Retirement (e.g., 401k, IRA)',
        'Bridge Loan Proceeds',
        'Individual Development Account',
        'Trust Account',
        'Cash Value of Life Insurance'
    ] : [
        'Revolving (e.g., credit cards)',
        'Installment (e.g., car, student, personal loans)',
        'Open 30-Day (balance paid monthly)',
        'Lease (not real estate)',
        'Other'
    ];

    return (
        <select
            id={name}
            name={name}
            value={value}
            onChange={handleInputChange}
            style={{ width: '100%', ...style }}
        >
            <option value="">Select Type</option>
            {accountTypes.map(type => (
                <option key={type} value={type}>{type}</option>
            ))}
        </select>
    );
};

const AssetCreditTypeDropdown = ({ name, value, handleInputChange, style = {} }) => {
    const assetTypes = [
        'Asset: Proceeds from Real Estate Property to be sold on or before closing',
        'Asset: Proceeds from Sale of Non-Real Estate Asset',
        'Asset: Secured Borrowed Funds',
        'Asset: Unsecured Borrowed Funds',
        'Asset: Other',
        'Credit: Earnest Money',
        'Credit: Employer Assistance',
        'Credit: Lot Equity',
        'Credit: Relocation Funds',
        'Credit: Rent Credit',
        'Credit: Sweat Equity',
        'Credit: Trade Equity',
        'Credit: Other'
    ];

    return (
        <select
            id={name}
            name={name}
            value={value}
            onChange={handleInputChange}
            style={{ width: '100%', ...style }}
        >
            <option value="">Select Asset or Credit Type</option>
            {assetTypes.map(type => (
                <option key={type} value={type}>{type}</option>
            ))}
        </select>
    );
};

const OtherLiabilityTypeDropdown = ({ name, value, handleInputChange, style = {} }) => {
    const liabilityTypes = [
        'Alimony',
        'Child Support',
        'Separate Maintenance',
        'Job Related Expenses',
        'Other'
    ];

    return (
        <select
            id={name}
            name={name}
            value={value}
            onChange={handleInputChange}
            style={{ width: '100%', ...style }}
        >
            <option value="">Select Type</option>
            {liabilityTypes.map(type => (
                <option key={type} value={type}>{type}</option>
            ))}
        </select>
    );
};

const currencyFields = [
    // ...Array.from({ length: 50 }, (_, i) => `bankAccount-${i}-value`),
    'otherAsset1Value',
    'otherAsset2Value',
    'otherAsset3Value',
    'otherAsset4Value',
    'liability1Balance',
    'liability2Balance',
    'liability3Balance',
    'liability4Balance',
    'liability5Balance',
    'liability1MonthlyPayment',
    'liability2MonthlyPayment',
    'liability3MonthlyPayment',
    'liability4MonthlyPayment',
    'liability5MonthlyPayment',
    'otherLiability1Payment',
    'otherLiability2Payment',
    'otherLiability3Payment'
];

const AssetsLiabilities = () => {

    const { formData, updateFormData, markPageCompleted, moveToNextPage } = useForm();
    const debouncedUpdate = useDebouncedFormUpdate(updateFormData);
    const pageID = 'assets-liabilities';
    const { formatCurrency, parseCurrency } = useCurrencyFormat();

    // Local state for form fields
    const [localData, setLocalData] = useState(formData[pageID] || {
        // Bank Accounts section - now as array
        bankAccounts: [
            {
                name: '',
                type: '',
                institution: '',
                number: '',
                value: 0
            }
        ],

        // Other Assets section
        otherAssets: true,
        otherAsset1Type: '',
        otherAsset1Value: 0,
        otherAsset2Type: '',
        otherAsset2Value: 0,
        otherAsset3Type: '',
        otherAsset3Value: 0,
        otherAsset4Type: '',
        otherAsset4Value: 0,

        // Liabilities section
        liabilities: true,
        liability1Type: '',
        liability1Company: '',
        liability1Account: '',
        liability1Balance: 0,
        liability1ToBePaidOff: false,
        liability1MonthlyPayment: 0,
        liability2Type: '',
        liability2Company: '',
        liability2Account: '',
        liability2Balance: 0,
        liability2ToBePaidOff: false,
        liability2MonthlyPayment: 0,
        liability3Type: '',
        liability3Company: '',
        liability3Account: '',
        liability3Balance: 0,
        liability3ToBePaidOff: false,
        liability3MonthlyPayment: 0,
        liability4Type: '',
        liability4Company: '',
        liability4Account: '',
        liability4Balance: 0,
        liability4ToBePaidOff: false,
        liability4MonthlyPayment: 0,
        liability5Type: '',
        liability5Company: '',
        liability5Account: '',
        liability5Balance: 0,
        liability5ToBePaidOff: false,
        liability5MonthlyPayment: 0,

        // Other Liabilities section
        otherLiabilities: true,
        otherLiability1Type: '',
        otherLiability1Payment: 0,
        otherLiability2Type: '',
        otherLiability2Payment: 0,
        otherLiability3Type: '',
        otherLiability3Payment: 0,
    });

    const [numBankAccounts, setNumBankAccounts] = useState(localData.bankAccounts?.length || 1);
    const [numOtherAssets, setNumOtherAssets] = useState(1);
    const [numLiabilities, setNumLiabilities] = useState(1);
    const [numOtherLiabilities, setNumOtherLiabilities] = useState(1);

    // Add sorting state
    const [bankAccountsSort, setBankAccountsSort] = useState([]);
    const [otherAssetsSort, setOtherAssetsSort] = useState({ field: null, direction: 'asc' });
    const [otherLiabilitiesSort, setOtherLiabilitiesSort] = useState({ field: null, direction: 'asc' });

    // Sync local state when context data changes
    useEffect(() => {
        if (formData[pageID]) {
            setLocalData(formData[pageID]);
        }
    }, [formData[pageID]]);

    const updateBankAccountsData = (newBankAccounts) => {
        // console.log('Updating bank accounts data:', newBankAccounts);
        setNumBankAccounts(newBankAccounts.length);
        const newData = { ...localData, bankAccounts: newBankAccounts };
        setLocalData(newData);
        debouncedUpdate(pageID, newData);
    };

    // 3. Update handleInputChange to handle bank account array updates
    const handleInputChange = (e) => {
        const { name, type } = e.target;
        const value = type === 'checkbox'
            ? e.target.checked
            : (currencyFields.includes(name) || /^bankAccount-\d+-value$/.test(name))
                ? parseCurrency(e.target.value)
                : e.target.value;

        // Check if this is a bank account field
        if (name.startsWith('bankAccount-')) {
            const [, accountIndex, fieldName] = name.split('-');
            const index = parseInt(accountIndex);

            const newBankAccounts = [...(localData.bankAccounts || [])];

            // Ensure the array has enough elements
            while (newBankAccounts.length <= index) {
                newBankAccounts.push({
                    name: '',
                    type: '',
                    institution: '',
                    number: '',
                    value: 0
                });
            }

            newBankAccounts[index] = {
                ...newBankAccounts[index],
                [fieldName]: value
            };

            updateBankAccountsData(newBankAccounts);
        } else {
            updateFormDataWithInput(name, value);
        }
    };

    // Common function to update form data
    const updateFormDataWithInput = (name, value) => {
        // Update local state immediately for smooth UI
        const newData = { ...localData, [name]: value };
        setLocalData(newData);
        // Debounce context update
        debouncedUpdate(pageID, newData);
    };

    const handleRemoveBankAccount = (index) => {
        const newBankAccounts = [...(localData.bankAccounts || [])];

        if (newBankAccounts.length > 1) {
            newBankAccounts.splice(index, 1); // Remove the account at the specified index
            setNumBankAccounts(newBankAccounts.length); // Set to actual remaining count
        } else {
            // Reset the last account if it's the only one
            newBankAccounts[0] = {
                type: '',
                institution: '',
                number: '',
                value: 0
            };
            setNumBankAccounts(1); // Keep it at 1 since we're just resetting
        }

        const newData = { ...localData, bankAccounts: newBankAccounts };
        setLocalData(newData);
        debouncedUpdate(pageID, newData);
    }

    // Handle checkbox for other assets
    const handleOtherAssets = (e) => {
        const isChecked = !e.target.checked;
        const resetFields = {};

        if (!isChecked) {
            for (let i = 1; i <= 4; i++) {
                resetFields[`otherAsset${i}Type`] = '';
                resetFields[`otherAsset${i}Value`] = 0;
            }
            setNumOtherAssets(1);
        }

        const newData = {
            ...localData,
            otherAssets: isChecked,
            ...resetFields
        };
        setLocalData(newData);
        debouncedUpdate(pageID, newData);
    };

    const handleRemoveOtherAsset = () => {
        const lastIndex = numOtherAssets;
        const resetFields = {
            [`otherAsset${lastIndex}Type`]: '',
            [`otherAsset${lastIndex}Value`]: 0,
        };
        const newData = { ...localData, ...resetFields };
        setLocalData(newData);
        debouncedUpdate(pageID, newData);
        setNumOtherAssets(prev => Math.max(prev - 1, 1));
    }

    // Handle checkbox for liabilities
    const handleLiabilities = (e) => {
        const isChecked = !e.target.checked;
        const resetFields = {};

        if (!isChecked) {
            for (let i = 1; i <= 5; i++) {
                resetFields[`liability${i}Type`] = '';
                resetFields[`liability${i}Company`] = '';
                resetFields[`liability${i}Account`] = '';
                resetFields[`liability${i}Balance`] = 0;
                resetFields[`liability${i}ToBePaidOff`] = false;
                resetFields[`liability${i}MonthlyPayment`] = 0;
            }
            setNumLiabilities(1);
        }

        const newData = {
            ...localData,
            liabilities: isChecked,
            ...resetFields
        };
        setLocalData(newData);
        debouncedUpdate(pageID, newData);
    };

    const handleLiabilitiesRemove = () => {
        const lastIndex = numLiabilities;
        const resetFields = {
            [`liability${lastIndex}Type`]: '',
            [`liability${lastIndex}Company`]: '',
            [`liability${lastIndex}Account`]: '',
            [`liability${lastIndex}Balance`]: 0,
            [`liability${lastIndex}ToBePaidOff`]: false,
            [`liability${lastIndex}MonthlyPayment`]: 0,
        };
        const newData = { ...localData, ...resetFields };
        setLocalData(newData);
        debouncedUpdate(pageID, newData);
        setNumLiabilities(prev => Math.max(prev - 1, 1));
    }

    // Handle checkbox for other liabilities
    const handleOtherLiabilities = (e) => {
        const isChecked = !e.target.checked;
        const resetFields = {};

        if (!isChecked) {
            for (let i = 1; i <= 3; i++) {
                resetFields[`otherLiability${i}Type`] = '';
                resetFields[`otherLiability${i}Payment`] = 0;
            }
            setNumOtherLiabilities(1);
        }

        const newData = {
            ...localData,
            otherLiabilities: isChecked,
            ...resetFields
        };
        setLocalData(newData);
        debouncedUpdate(pageID, newData);
    };

    const handleOtherLiabilitiesRemove = () => {
        const lastIndex = numOtherLiabilities;
        const resetFields = {
            [`otherLiability${lastIndex}Type`]: '',
            [`otherLiability${lastIndex}Payment`]: 0,
        };
        const newData = { ...localData, ...resetFields };
        setLocalData(newData);
        debouncedUpdate(pageID, newData);
        setNumOtherLiabilities(prev => Math.max(prev - 1, 1));
    }

    // Handle date picker changes
    const handleDateChange = (date, fieldName) => {
        const value = formatDateOnlyForStorage(date);

        // Check if this is a bank account date field
        if (fieldName.startsWith('bankAccount-')) {
            const parts = fieldName.split('-');
            const index = parseInt(parts[1]);
            const dateType = parts[2]; // 'start' or 'end'

            // Update the specific bank account's date field
            const updatedBankAccounts = [...(localData.bankAccounts || [])];

            // Ensure we have an account object at this index
            if (!updatedBankAccounts[index]) {
                updatedBankAccounts[index] = {
                    name: '',
                    type: '',
                    institution: '',
                    number: '',
                    value: 0,
                    start: '',
                    end: ''
                };
            }

            updatedBankAccounts[index][dateType] = value;

            // Update the local data
            updateFormDataWithInput('bankAccounts', updatedBankAccounts);
        } else {
            // Handle regular date fields (like dob)
            updateFormDataWithInput(fieldName, value);
        }
    };

    // Calculate totals - only considering latest statements for each account
    const calculateBankAccountsTotal = () => {
        const bankAccounts = localData.bankAccounts || [];

        // Group accounts by a unique identifier (account number + institution)
        const accountGroups = bankAccounts.reduce((groups, account) => {
            // Create a unique key combining account number and institution
            const key = `${account.number || 'unknown'}-${account.institution || 'unknown'}`;

            if (!groups[key]) {
                groups[key] = [];
            }
            groups[key].push(account);
            return groups;
        }, {});

        // Get the latest account from each group
        const latestAccounts = Object.values(accountGroups).map(accounts => {
            // Sort by end date (most recent first), fallback to start date if end date is missing
            return accounts.sort((a, b) => {
                const dateA = parseBusinessDate(a.end || a.start || '1900-01-01');
                const dateB = parseBusinessDate(b.end || b.start || '1900-01-01');
                return dateB - dateA; // Descending order (most recent first)
            })[0]; // Take the first (most recent) account
        });

        // Calculate total from latest accounts only
        return latestAccounts.reduce((total, account) => {
            return total + Number(account.value || 0);
        }, 0);
    };

    // Add helper function to check if an account is the latest for its group
    const isLatestAccount = (currentAccount, currentIndex) => {
        const bankAccounts = localData.bankAccounts || [];

        // Create the same grouping logic as in calculateBankAccountsTotal
        const key = `${currentAccount.number || 'unknown'}-${currentAccount.institution || 'unknown'}`;

        // Find all accounts with the same key
        const sameAccounts = bankAccounts
            .map((account, index) => ({ account, index }))
            .filter(({ account }) => {
                const accountKey = `${account.number || 'unknown'}-${account.institution || 'unknown'}`;
                return accountKey === key;
            });

        // Sort by date to find the latest
        const sortedAccounts = sameAccounts.sort((a, b) => {
            const dateA = parseBusinessDate(a.account.end || a.account.start || '1900-01-01');
            const dateB = parseBusinessDate(b.account.end || b.account.start || '1900-01-01');
            return dateB - dateA; // Descending order (most recent first)
        });

        // Check if current account is the latest (first in sorted array)
        return sortedAccounts.length > 0 && sortedAccounts[0].index === currentIndex;
    };

    const calculateOtherAssetsTotal = () => {
        let total = 0;
        for (let i = 1; i <= 4; i++) {
            total += Number(localData[`otherAsset${i}Value`] || 0);
        }
        return total;
    };

    const calculateOtherLiabilitiesTotal = () => {
        let total = 0;
        for (let i = 1; i <= 3; i++) {
            total += Number(localData[`otherLiability${i}Payment`] || 0);
        }
        return total;
    };
    // const calculateOtherLiabilitiesTotal = () => {
    //     let total = 0;
    //     for (let i = 1; i <= 3; i++) {
    //         total += Number(localData[`otherLiability${i}Payment`] || 0);
    //     }
    //     return total;
    // };

    const getLatestAccountsSet = (accounts) => {
        const groups = new Map();

        accounts.forEach((account, index) => {
            const key = `${account.number || 'unknown'}-${account.institution || 'unknown'}`;
            if (!groups.has(key)) {
                groups.set(key, []);
            }
            groups.get(key).push({ account, index });
        });

        const latestSet = new Set();
        groups.forEach((rows) => {
            rows.sort((a, b) => {
                const dateA = parseBusinessDate(a.account.end || a.account.start || '1900-01-01');
                const dateB = parseBusinessDate(b.account.end || b.account.start || '1900-01-01');
                return dateB - dateA;
            });
            if (rows[0]?.account) {
                latestSet.add(rows[0].account);
            }
        });

        return latestSet;
    };

    const getComparableValue = (account, field) => {
        const raw = account[field];
        if (field === 'value') return Number(raw) || 0;
        if (field === 'start' || field === 'end') return parseBusinessDate(raw || '1900-01-01')?.getTime() || 0;
        return String(raw || '').toLowerCase();
    };

    // Add sorting functions
    const sortBankAccounts = (field) => {
        const nextSorts = (() => {
            const existing = bankAccountsSort.find(s => s.field === field);
            let updated = bankAccountsSort.filter(s => s.field !== field);

            if (existing) {
                updated = [{ field, direction: existing.direction === 'asc' ? 'desc' : 'asc' }, ...updated];
            } else {
                updated = [{ field, direction: 'asc' }, ...updated];
            }

            return updated.slice(0, 2);
        })();

        setBankAccountsSort(nextSorts);

        const sourceAccounts = [...(localData.bankAccounts || [])];
        const latestSet = getLatestAccountsSet(sourceAccounts);

        const sortedAccounts = sourceAccounts.sort((a, b) => {
            // Always keep latest statements above older statements.
            const aLatestRank = latestSet.has(a) ? 0 : 1;
            const bLatestRank = latestSet.has(b) ? 0 : 1;
            if (aLatestRank !== bLatestRank) return aLatestRank - bLatestRank;

            for (const sortConfig of nextSorts) {
                const { field: sortField, direction } = sortConfig;
                const aValue = getComparableValue(a, sortField);
                const bValue = getComparableValue(b, sortField);
                if (aValue === bValue) continue;
                if (direction === 'asc') return aValue > bValue ? 1 : -1;
                return aValue < bValue ? 1 : -1;
            }

            return 0;
        });

        updateBankAccountsData(sortedAccounts);
    };

    const sortOtherAssets = (field) => {
        const direction = otherAssetsSort.field === field && otherAssetsSort.direction === 'asc' ? 'desc' : 'asc';
        setOtherAssetsSort({ field, direction });

        // Create array from other assets data
        const assetsArray = [];
        for (let i = 1; i <= numOtherAssets; i++) {
            assetsArray.push({
                index: i,
                type: localData[`otherAsset${i}Type`] || '',
                value: Number(localData[`otherAsset${i}Value`]) || 0
            });
        }

        // Sort the array
        const sortedAssets = assetsArray.sort((a, b) => {
            let aValue = a[field] || '';
            let bValue = b[field] || '';

            if (field === 'value') {
                aValue = Number(aValue) || 0;
                bValue = Number(bValue) || 0;
            } else {
                aValue = String(aValue).toLowerCase();
                bValue = String(bValue).toLowerCase();
            }

            if (direction === 'asc') {
                return aValue > bValue ? 1 : aValue < bValue ? -1 : 0;
            } else {
                return aValue < bValue ? 1 : aValue > bValue ? -1 : 0;
            }
        });

        // Update the form data based on sorted order
        const newData = { ...localData };
        sortedAssets.forEach((asset, newIndex) => {
            const newI = newIndex + 1;
            newData[`otherAsset${newI}Type`] = asset.type;
            newData[`otherAsset${newI}Value`] = asset.value;
        });

        setLocalData(newData);
        debouncedUpdate(pageID, newData);
    };

    const sortOtherLiabilities = (field) => {
        const direction = otherLiabilitiesSort.field === field && otherLiabilitiesSort.direction === 'asc' ? 'desc' : 'asc';
        setOtherLiabilitiesSort({ field, direction });

        // Create array from other liabilities data
        const liabilitiesArray = [];
        for (let i = 1; i <= numOtherLiabilities; i++) {
            liabilitiesArray.push({
                index: i,
                type: localData[`otherLiability${i}Type`] || '',
                payment: Number(localData[`otherLiability${i}Payment`]) || 0
            });
        }

        // Sort the array
        const sortedLiabilities = liabilitiesArray.sort((a, b) => {
            let aValue = a[field] || '';
            let bValue = b[field] || '';

            if (field === 'payment') {
                aValue = Number(aValue) || 0;
                bValue = Number(bValue) || 0;
            } else {
                aValue = String(aValue).toLowerCase();
                bValue = String(bValue).toLowerCase();
            }

            if (direction === 'asc') {
                return aValue > bValue ? 1 : aValue < bValue ? -1 : 0;
            } else {
                return aValue < bValue ? 1 : aValue > bValue ? -1 : 0;
            }
        });

        // Update the form data based on sorted order
        const newData = { ...localData };
        sortedLiabilities.forEach((liability, newIndex) => {
            const newI = newIndex + 1;
            newData[`otherLiability${newI}Type`] = liability.type;
            newData[`otherLiability${newI}Payment`] = liability.payment;
        });

        setLocalData(newData);
        debouncedUpdate(pageID, newData);
    };

    // Sort indicator component
    const SortIndicator = ({ field, currentSort }) => {
        if (Array.isArray(currentSort)) {
            const sortIndex = currentSort.findIndex(s => s.field === field);
            if (sortIndex === -1) {
                return (
                    <span className="inline-flex items-center rounded-md border border-gray-300 bg-white px-1.5 py-0.5 text-gray-500 shadow-sm">
                        <ArrowUpDown className="h-3.5 w-3.5" />
                    </span>
                );
            }
            const sortConfig = currentSort[sortIndex];
            return (
                <span className="inline-flex items-center rounded-md border border-emerald-300 bg-emerald-50 px-1.5 py-0.5 text-emerald-700 font-semibold shadow-sm">
                    {sortConfig.direction === 'asc'
                        ? <ArrowUp className="h-3.5 w-3.5" />
                        : <ArrowDown className="h-3.5 w-3.5" />}
                    <span className="ml-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-emerald-600 px-1 text-[10px] leading-none text-white">
                        #{sortIndex + 1}
                    </span>
                </span>
            );
        }

        if (currentSort.field !== field) {
            return (
                <span className="inline-flex items-center rounded-md border border-gray-300 bg-white px-1.5 py-0.5 text-gray-500 shadow-sm">
                    <ArrowUpDown className="h-3.5 w-3.5" />
                </span>
            );
        }
        return (
            <span className="inline-flex items-center rounded-md border border-emerald-300 bg-emerald-50 px-1.5 py-0.5 text-emerald-700 shadow-sm">
                {currentSort.direction === 'asc'
                    ? <ArrowUp className="h-3.5 w-3.5" />
                    : <ArrowDown className="h-3.5 w-3.5" />}
            </span>
        );
    };

    const SortableHeaderLabel = ({ label, field, currentSort }) => (
        <div className="flex w-full items-start justify-between gap-2">
            <span className=" whitespace-nowrap break-words leading-snug">{label}</span>
            <SortIndicator field={field} currentSort={currentSort} />
        </div>
    );

    return (
        <div className={styles.formPage}>
            <div className={[styles.formTitle, 'relative'].join(' ')}>
                <h2>Assets and Liabilities</h2>
                <div className=' flex flex-row gap-2'>
                    <SaveButton />
                    <button className='actionButton ' onClick={() => { markPageCompleted(pageID); moveToNextPage() }}>
                    Mark as Complete
                </button>
                </div>
            </div>
            <p>
                This section asks about things you own that are worth money and that you want considered to qualify for this loan.
                It then asks about your liabilities (or debts) that you pay each month, such as credit cards, alimony, or other expenses.
            </p>

            {/* Bank Accounts Section - Table View with Sorting */}
            <div className={styles.formTitle}>
                <h3>Assets - Bank Accounts, Retirement, and Other Accounts You Have
                    <Info
                        title="Include all accounts below. Under Account Type, choose from the types listed above."
                        className="inline-block h-4 w-4 text-emerald-500 ml-2 align-text-top"
                    />

                </h3>
            </div>

            <div className="mb-3 flex flex-wrap items-center gap-3 text-sm text-gray-700">
                {/* <span className="inline-flex items-center gap-2 rounded-md border border-emerald-300 bg-emerald-50 px-2.5 py-1">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    Latest statement row
                </span>
                <span className="inline-flex items-center gap-2 rounded-md border border-gray-300 bg-white px-2.5 py-1">
                    <Info className="h-4 w-4 text-sky-600" />
                    Latest rows are always pinned at the top and still sorted.
                </span> */}
                {/* <span className="inline-flex items-center gap-2 rounded-md border border-indigo-300 bg-indigo-50 px-2.5 py-1">
                    <ArrowUpDown className="h-4 w-4 text-indigo-600" />
                    Sort badges show priority: #1 primary, #2 secondary.
                </span> */}
            </div>

            <div className="overflow-x-auto mb-5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)]">
                <table className={styles.assetsTable} style={{
                    width: '100%',
                    borderCollapse: 'collapse',
                    minWidth: '1200px',
                    tableLayout: 'auto',
                    backgroundColor: 'inherit',
                }}>
                    <thead>
                        <tr style={{ backgroundColor: 'inherit' }}>
                            <th
                                style={{
                                    padding: '12px 10px',
                                    textAlign: 'left',
                                    borderBottom: '2px solid #ddd',
                                    backgroundColor: 'inherit',
                                    width: '180px', // Fixed width
                                    cursor: 'pointer',
                                    userSelect: 'none',
                                    fontSize: '15px',
                                    fontWeight: '600',
                                }}
                                onClick={() => sortBankAccounts('name')}
                            >
                                <SortableHeaderLabel
                                    label="Account Holder Name"
                                    field="name"
                                    currentSort={bankAccountsSort}
                                />
                            </th>
                            <th
                                style={{
                                    padding: '12px 10px',
                                    textAlign: 'left',
                                    borderBottom: '2px solid #ddd',
                                    width: '160px', // Fixed width
                                    cursor: 'pointer',
                                    userSelect: 'none',
                                    fontSize: '15px',
                                    fontWeight: '600'
                                }}
                                onClick={() => sortBankAccounts('type')}
                            >
                                <SortableHeaderLabel
                                    label="Account Type"
                                    field="type"
                                    currentSort={bankAccountsSort}
                                />
                            </th>
                            <th
                                style={{
                                    padding: '12px 10px',
                                    textAlign: 'left',
                                    borderBottom: '2px solid #ddd',
                                    width: '200px', // Fixed width
                                    cursor: 'pointer',
                                    userSelect: 'none',
                                    fontSize: '15px',
                                    fontWeight: '600'
                                }}
                                onClick={() => sortBankAccounts('institution')}
                            >
                                <SortableHeaderLabel
                                    label="Financial Institution"
                                    field="institution"
                                    currentSort={bankAccountsSort}
                                />
                            </th>
                            <th
                                style={{
                                    padding: '12px 10px',
                                    textAlign: 'left',
                                    borderBottom: '2px solid #ddd',
                                    width: '140px', // Fixed width
                                    cursor: 'pointer',
                                    userSelect: 'none',
                                    fontSize: '15px',
                                    fontWeight: '600'
                                }}
                                onClick={() => sortBankAccounts('number')}
                            >
                                <SortableHeaderLabel
                                    label="Account Number"
                                    field="number"
                                    currentSort={bankAccountsSort}
                                />
                            </th>
                            <th
                                style={{
                                    padding: '12px 10px',
                                    textAlign: 'left',
                                    borderBottom: '2px solid #ddd',
                                    width: '150px', // Fixed width
                                    cursor: 'pointer',
                                    userSelect: 'none',
                                    fontSize: '15px',
                                    fontWeight: '600'
                                }}
                                onClick={() => sortBankAccounts('value')}
                            >
                                <SortableHeaderLabel
                                    label="Cash or Market Value"
                                    field="value"
                                    currentSort={bankAccountsSort}
                                />
                            </th>
                            <th
                                style={{
                                    padding: '12px 10px',
                                    textAlign: 'left',
                                    borderBottom: '2px solid #ddd',
                                    width: '130px', // Fixed width
                                    cursor: 'pointer',
                                    userSelect: 'none',
                                    fontSize: '15px',
                                    fontWeight: '600'
                                }}
                                onClick={() => sortBankAccounts('start')}
                            >
                                <SortableHeaderLabel
                                    label="Start Date"
                                    field="start"
                                    currentSort={bankAccountsSort}
                                />
                            </th>
                            <th
                                style={{
                                    padding: '12px 10px',
                                    textAlign: 'left',
                                    borderBottom: '2px solid #ddd',
                                    width: '130px', // Fixed width
                                    cursor: 'pointer',
                                    userSelect: 'none',
                                    fontSize: '15px',
                                    fontWeight: '600',

                                }}
                                onClick={() => sortBankAccounts('end')}
                            >
                                <SortableHeaderLabel
                                    label="End Date"
                                    field="end"
                                    currentSort={bankAccountsSort}
                                />
                            </th>
                            <th style={{
                                padding: '12px 8px',
                                textAlign: 'center',
                                borderBottom: '2px solid #ddd',
                                width: '80px', // Fixed width
                                fontSize: '15px',
                                fontWeight: '600'
                            }}>
                                Actions
                            </th>
                        </tr>
                    </thead>
                    <tbody>
                        {Array.from({ length: numBankAccounts }).map((_, index) => {
                            const account = localData.bankAccounts?.[index] || {
                                name: '',
                                type: '',
                                institution: '',
                                number: '',
                                value: 0,
                                start: '',
                                end: ''
                            };

                            const isLatest = isLatestAccount(account, index);
// #f5f5f5
                            return (
                                <tr
                                    key={index}
                                    style={isLatest ? {
                                        backgroundColor: 'inherit',
                                        borderLeft: '4px solid #4CAF50', // Change to left border only
                                        borderTop: '1px solid #4CAF50',
                                        borderBottom: '1px solid #4CAF50',
                                        borderRight: '1px solid #4CAF50'
                                    } : {
                                        borderBottom: '1px solid #eee'
                                    }}
                                >
                                    <td style={{
                                        padding: '12px 8px',
                                        verticalAlign: 'middle',
                                        borderRight: '1px solid #f0f0f0',
                                        position: 'relative'
                                    }}>
                                        {isLatest && (
                                            <span className="absolute top-1.5 right-1.5 inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                                                {/* <CheckCircle2 className="h-3 w-3" /> */}
                                                Latest
                                            </span>
                                        )}
                                        <input
                                            type="text"
                                            name={`bankAccount-${index}-name`}
                                            placeholder="Account Holder Name"
                                            value={account.name}
                                            onChange={handleInputChange}
                                            readOnly
                                            style={{
                                                width: '100%',
                                                padding: '8px',
                                                border: '1px solid #ddd',
                                                borderRadius: '4px',
                                                fontSize: '15px',
                                                backgroundColor: 'inherit'
                                            }}
                                        />
                                    </td>
                                    <td style={{
                                        padding: '12px 8px',
                                        verticalAlign: 'middle',
                                        borderRight: '1px solid #f0f0f0',
                                        position: 'relative'
                                    }}>
                                        {/* {isLatest && (
                                            <span style={{
                                                position: 'absolute',
                                                top: '2px',
                                                left: '2px',
                                                color: '#4CAF50',
                                                fontWeight: 'bold',
                                                fontSize: '12px'
                                            }}>**</span>
                                        )} */}
                                        <AccountTypeDropdown
                                            name={`bankAccount-${index}-type`}
                                            value={account.type}
                                            handleInputChange={handleInputChange}
                                            isAsset={true}
                                            style={{
                                                padding: '8px',
                                                border: '1px solid #ddd',
                                                borderRadius: '4px',
                                                fontSize: '15px'
                                            }}
                                        />
                                    </td>
                                    <td style={{
                                        padding: '12px 8px',
                                        verticalAlign: 'middle',
                                        borderRight: '1px solid #f0f0f0',
                                        position: 'relative'
                                    }}>
                                        {/* {isLatest && (
                                            <span style={{
                                                position: 'absolute',
                                                top: '2px',
                                                left: '2px',
                                                color: '#4CAF50',
                                                fontWeight: 'bold',
                                                fontSize: '12px'
                                            }}>**</span>
                                        )} */}
                                        <input
                                            type="text"
                                            name={`bankAccount-${index}-institution`}
                                            placeholder="Financial Institution"
                                            value={account.institution}
                                            onChange={handleInputChange}
                                            style={{
                                                width: '100%',
                                                padding: '8px',
                                                border: '1px solid #ddd',
                                                borderRadius: '4px',
                                                fontSize: '15px'
                                            }}
                                        />
                                    </td>
                                    <td style={{
                                        padding: '12px 8px',
                                        verticalAlign: 'middle',
                                        borderRight: '1px solid #f0f0f0',
                                        position: 'relative'
                                    }}>
                                        {/* {isLatest && (
                                            <span style={{
                                                position: 'absolute',
                                                top: '2px',
                                                left: '2px',
                                                color: '#4CAF50',
                                                fontWeight: 'bold',
                                                fontSize: '12px'
                                            }}>**</span>
                                        )} */}
                                        <input
                                            type="text"
                                            name={`bankAccount-${index}-number`}
                                            placeholder="Account Number"
                                            value={account.number}
                                            onChange={handleInputChange}
                                            style={{
                                                width: '100%',
                                                padding: '8px',
                                                border: '1px solid #ddd',
                                                borderRadius: '4px',
                                                fontSize: '15px'
                                            }}
                                        />
                                    </td>
                                    <td style={{
                                        padding: '12px 8px',
                                        verticalAlign: 'middle',
                                        borderRight: '1px solid #f0f0f0',
                                        position: 'relative'
                                    }}>
                                        {/* {isLatest && (
                                            <span style={{
                                                position: 'absolute',
                                                top: '2px',
                                                left: '2px',
                                                color: '#4CAF50',
                                                fontWeight: 'bold',
                                                fontSize: '12px'
                                            }}>**</span>
                                        )} */}
                                        <input
                                            type="text"
                                            name={`bankAccount-${index}-value`}
                                            placeholder="$0.00"
                                            value={formatCurrency(account.value)}
                                            onChange={handleInputChange}
                                            style={{
                                                width: '100%',
                                                padding: '8px',
                                                border: '1px solid #ddd',
                                                borderRadius: '4px',
                                                fontSize: '15px'
                                            }}
                                        />
                                    </td>
                                    <td style={{
                                        padding: '12px 8px',
                                        verticalAlign: 'middle',
                                        borderRight: '1px solid #f0f0f0',
                                        position: 'relative'
                                    }}>
                                        {/* {isLatest && (
                                            <span style={{
                                                position: 'absolute',
                                                top: '2px',
                                                left: '2px',
                                                color: '#4CAF50',
                                                fontWeight: 'bold',
                                                fontSize: '12px'
                                            }}>**</span>
                                        )} */}
                                        <DatePicker
                                            selected={parseDateOnlyForPicker(account.start)}
                                            onChange={(date) => handleDateChange(date, `bankAccount-${index}-start`)}
                                            dateFormat="MM/dd/yyyy"
                                            placeholderText="mm/dd/yyyy"
                                            id={`bankAccount-${index}-start`}
                                            name={`bankAccount-${index}-start`}
                                            showYearDropdown
                                            showMonthDropdown
                                            dropdownMode="select"
                                            yearDropdownItemNumber={10}
                                            maxDate={new Date()}
                                            style={{
                                                width: '100%',
                                                padding: '8px',
                                                border: '1px solid #ddd',
                                                borderRadius: '4px',
                                                fontSize: '15px'
                                            }}
                                        />
                                    </td>
                                    <td style={{
                                        padding: '12px 8px',
                                        verticalAlign: 'middle',
                                        borderRight: '1px solid #f0f0f0',
                                        position: 'relative'
                                    }}>
                                        {/* {isLatest && (
                                            <span style={{
                                                position: 'absolute',
                                                top: '2px',
                                                left: '2px',
                                                color: '#4CAF50',
                                                fontWeight: 'bold',
                                                fontSize: '12px'
                                            }}>**</span>
                                        )} */}
                                        <DatePicker
                                            selected={parseDateOnlyForPicker(account.end)}
                                            onChange={(date) => handleDateChange(date, `bankAccount-${index}-end`)}
                                            dateFormat="MM/dd/yyyy"
                                            placeholderText="mm/dd/yyyy"
                                            id={`bankAccount-${index}-end`}
                                            name={`bankAccount-${index}-end`}
                                            showYearDropdown
                                            showMonthDropdown
                                            dropdownMode="select"
                                            yearDropdownItemNumber={10}
                                            maxDate={new Date()}
                                            minDate={parseDateOnlyForPicker(account.start)}
                                            style={{
                                                width: '100%',
                                                padding: '8px',
                                                border: '1px solid #ddd',
                                                borderRadius: '4px',
                                                fontSize: '15px'
                                            }}
                                        />
                                    </td>
                                    <td style={{
                                        padding: '12px 8px',
                                        verticalAlign: 'middle',
                                        borderRight: '1px solid #f0f0f0',
                                        position: 'relative'
                                    }}>
                                        <button
                                            className={styles.deleteRowButton}
                                            onClick={() => handleRemoveBankAccount(index)}
                                            style={{
                                                background: '#ff4444',
                                                color: 'white',
                                                border: 'none',
                                                borderRadius: '4px',
                                                padding: '8px 10px',
                                                cursor: 'pointer',
                                                fontSize: '15px',
                                                display: 'flex',
                                                alignItems: 'center',
                                                justifyContent: 'center',
                                                margin: '0 auto'
                                            }}
                                            title="Delete Account"
                                        >
                                            <Trash2 className="h-4 w-4" />
                                        </button>
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>

            <div className={styles.formTitle}>
                <h4>TOTAL Amount: {formatCurrency(calculateBankAccountsTotal())}</h4>
            </div>
            <div>
                <button
                    onClick={() => {
                        const newBankAccounts = [...(localData.bankAccounts || [])];
                        newBankAccounts.push({
                            name: '',
                            type: '',
                            institution: '',
                            number: '',
                            value: 0,
                            start: '',
                            end: ''
                        });
                        updateBankAccountsData(newBankAccounts);
                    }}
                    className='actionButton w-auto'
                >
                    <Plus className="h-4 w-4" />
                </button>
            </div>
            {/* Other Assets Section - Table View with Sorting */}
            <div className={styles.formGrid} >
                <div className={styles.formSection} style={{ height: "100%" }}>
                    <div className={styles.formTitle}>
                        <h3>Other Assets and Credits You Have
                            <Info
                                title="Include all other assets and credits below. Under Asset or Credit Type, choose from the types listed above."
                                className="inline-block h-4 w-4 text-emerald-500 ml-2 align-text-top"
                            /></h3>
                        <div className={styles.formTitleSubText}>
                            <input
                                type="checkbox"
                                id="otherAssets"
                                name="otherAssets"
                                checked={!localData.otherAssets}
                                onChange={handleOtherAssets}
                            />
                            <label htmlFor="otherAssets">Does not apply</label>
                        </div>
                    </div>
                    {/* <p></p> */}

                    {localData.otherAssets && (
                        <>
                            <div className="overflow-x-auto mb-5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)]">
                                <table className={styles.assetsTable} style={{
                                    width: '100%',
                                    borderCollapse: 'collapse',
                                    minWidth: '600px'
                                }}>
 {/* #f5f5f5  */}
                                    <thead>
                                        <tr style={{ backgroundColor: 'inherit' }}>
                                            <th
                                                style={{
                                                    padding: '12px 8px',
                                                    textAlign: 'left',
                                                    borderBottom: '2px solid #ddd',
                                                    minWidth: '400px',
                                                    cursor: 'pointer',
                                                    userSelect: 'none'
                                            }}
                                            onClick={() => sortOtherAssets('type')}
                                        >
                                            <SortableHeaderLabel
                                                label="Asset or Credit Type"
                                                field="type"
                                                currentSort={otherAssetsSort}
                                            />
                                        </th>
                                        <th
                                            style={{
                                                padding: '12px 8px',
                                                    textAlign: 'left',
                                                    borderBottom: '2px solid #ddd',
                                                    minWidth: '200px',
                                                    cursor: 'pointer',
                                                    userSelect: 'none'
                                            }}
                                            onClick={() => sortOtherAssets('value')}
                                        >
                                            <SortableHeaderLabel
                                                label="Cash or Market Value"
                                                field="value"
                                                currentSort={otherAssetsSort}
                                            />
                                        </th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {Array.from({ length: numOtherAssets }).map((_, index) => {
                                            const assetIndex = index + 1;
                                            return (
                                                <tr key={assetIndex} style={{ borderBottom: '1px solid #eee' }}>
                                                    <td style={{ padding: '8px', verticalAlign: 'top' }}>
                                                        <div style={{ display: 'flex', flexDirection: 'column' }}>
                                                            {/* <label
                                                            htmlFor={`otherAsset${assetIndex}Type`}
                                                            style={{
                                                                fontSize: '12px',
                                                                color: '#666',
                                                                marginBottom: '4px'
                                                            }}
                                                        >
                                                            Asset or Credit Type
                                                        </label> */}
                                                            <AssetCreditTypeDropdown
                                                                name={`otherAsset${assetIndex}Type`}
                                                                value={localData[`otherAsset${assetIndex}Type`] || ''}
                                                                handleInputChange={handleInputChange}
                                                                style={{
                                                                    padding: '6px',
                                                                    border: '1px solid #ddd',
                                                                    borderRadius: '4px'
                                                                }}
                                                            />
                                                        </div>
                                                    </td>
                                                    <td style={{ padding: '8px', verticalAlign: 'top' }}>
                                                        <div style={{ display: 'flex', flexDirection: 'column' }}>
                                                            {/* <label
                                                            htmlFor={`otherAsset${assetIndex}Value`}
                                                            style={{
                                                                fontSize: '12px',
                                                                color: '#666',
                                                                marginBottom: '4px'
                                                            }}
                                                        >
                                                            Cash or Market Value
                                                        </label> */}
                                                            <input
                                                                type="text"
                                                                name={`otherAsset${assetIndex}Value`}
                                                                placeholder="$0.00"
                                                                value={formatCurrency(localData[`otherAsset${assetIndex}Value`])}
                                                                onChange={handleInputChange}
                                                                style={{
                                                                    width: '100%',
                                                                    padding: '6px',
                                                                    border: '1px solid #ddd',
                                                                    borderRadius: '4px'
                                                                }}
                                                            />
                                                        </div>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>

                            <div className={styles.formTitle}>
                                <h4>TOTAL Amount: {formatCurrency(calculateOtherAssetsTotal())}</h4>
                            </div>

                            <div className={styles.formGrid}>
                                <div className='col12' style={{ display: 'flex', gap: '10px' }}>
                                    {numOtherAssets < 4 && (
                                        <button
                                            onClick={() => setNumOtherAssets(prev => Math.min(prev + 1, 4))}
                                            className='actionButton'
                                        >
                                            Add Other Asset
                                        </button>
                                    )}
                                    {numOtherAssets > 1 && (
                                        <button
                                            onClick={() => handleRemoveOtherAsset()}
                                            className='actionButton'
                                        >
                                            Remove Other Asset
                                        </button>
                                    )}
                                </div>
                            </div>
                        </>
                    )}
                </div>
                <div className={styles.formSection}>
                    {/* Other Liabilities Section - Table View with Sorting */}
                    <div className={styles.formTitle}>
                        <h3>Other Liabilities and Expenses
                            <Info
                                title="Include all other liabilities and expenses below."
                                className="inline-block h-4 w-4 text-emerald-500 ml-2 align-text-top"
                            /></h3>
                        <div className={styles.formTitleSubText}>
                            <input
                                type="checkbox"
                                id="otherLiabilities"
                                name="otherLiabilities"
                                checked={!localData.otherLiabilities}
                                onChange={handleOtherLiabilities}
                            />
                            <label htmlFor="otherLiabilities">Does not apply</label>
                        </div>
                    </div>
                    {/* <p>Include all other liabilities and expenses below.</p> */}

                    {localData.otherLiabilities && (
                        <>
                            <div className="overflow-x-auto mb-5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)]">
                                <table className={styles.assetsTable} style={{
                                    width: '100%',
                                    borderCollapse: 'collapse',
                                    minWidth: '500px'
                                }}>
                                    <thead>
                                        <tr style={{ backgroundColor: 'inherit' }}>
                                            <th
                                                style={{
                                                    padding: '12px 8px',
                                                    textAlign: 'left',
                                                    borderBottom: '2px solid #ddd',
                                                    minWidth: '300px',
                                                    cursor: 'pointer',
                                                    userSelect: 'none'
                                            }}
                                            onClick={() => sortOtherLiabilities('type')}
                                        >
                                            <SortableHeaderLabel
                                                label="Type"
                                                field="type"
                                                currentSort={otherLiabilitiesSort}
                                            />
                                        </th>
                                        <th
                                            style={{
                                                padding: '12px 8px',
                                                    textAlign: 'left',
                                                    borderBottom: '2px solid #ddd',
                                                    minWidth: '200px',
                                                    cursor: 'pointer',
                                                    userSelect: 'none'
                                            }}
                                            onClick={() => sortOtherLiabilities('payment')}
                                        >
                                            <SortableHeaderLabel
                                                label="Monthly Payment"
                                                field="payment"
                                                currentSort={otherLiabilitiesSort}
                                            />
                                        </th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {Array.from({ length: numOtherLiabilities }).map((_, index) => {
                                            const liabilityIndex = index + 1;
                                            return (
                                                <tr key={liabilityIndex} style={{ borderBottom: '1px solid #eee' }}>
                                                    <td style={{ padding: '8px', verticalAlign: 'top' }}>
                                                        <div style={{ display: 'flex', flexDirection: 'column' }}>
                                                            {/* <label
                                                            htmlFor={`otherLiability${liabilityIndex}Type`}
                                                            style={{
                                                                fontSize: '12px',
                                                                color: '#666',
                                                                marginBottom: '4px'
                                                            }}
                                                        >
                                                            Type
                                                        </label> */}
                                                            <OtherLiabilityTypeDropdown
                                                                name={`otherLiability${liabilityIndex}Type`}
                                                                value={localData[`otherLiability${liabilityIndex}Type`] || ''}
                                                                handleInputChange={handleInputChange}
                                                                style={{
                                                                    padding: '6px',
                                                                    border: '1px solid #ddd',
                                                                    borderRadius: '4px'
                                                                }}
                                                            />
                                                        </div>
                                                    </td>
                                                    <td style={{ padding: '8px', verticalAlign: 'top' }}>
                                                        <div style={{ display: 'flex', flexDirection: 'column' }}>
                                                            {/* <label
                                                            htmlFor={`otherLiability${liabilityIndex}Payment`}
                                                            style={{
                                                                fontSize: '12px',
                                                                color: '#666',
                                                                marginBottom: '4px'
                                                            }}
                                                        >
                                                            Monthly Payment
                                                        </label> */}
                                                            <input
                                                                type="text"
                                                                name={`otherLiability${liabilityIndex}Payment`}
                                                                placeholder="$0.00"
                                                                value={formatCurrency(localData[`otherLiability${liabilityIndex}Payment`])}
                                                                onChange={handleInputChange}
                                                                style={{
                                                                    width: '100%',
                                                                    padding: '6px',
                                                                    border: '1px solid #ddd',
                                                                    borderRadius: '4px'
                                                                }}
                                                            />
                                                        </div>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                            <div className={styles.formTitle}>
                                <h4>TOTAL Amount: {formatCurrency(calculateOtherLiabilitiesTotal())}</h4>
                            </div>

                            <div className={styles.formGrid}>
                                <div className='col12' style={{ display: 'flex', gap: '10px' }}>
                                    {numOtherLiabilities < 3 && (
                                        <button
                                            onClick={() => setNumOtherLiabilities(prev => Math.min(prev + 1, 3))}
                                            className='actionButton'
                                        >
                                            Add Other Liability
                                        </button>
                                    )}
                                    {numOtherLiabilities > 1 && (
                                        <button
                                            onClick={() => handleOtherLiabilitiesRemove()}
                                            className='actionButton'
                                        >
                                            Remove Other Liability
                                        </button>
                                    )}
                                </div>
                            </div>
                        </>
                    )}
                </div>
            </div>

            <NextBackButtons />
        </div>

    );
};

export default AssetsLiabilities;
