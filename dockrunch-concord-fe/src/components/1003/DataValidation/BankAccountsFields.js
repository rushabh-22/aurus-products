import { useState, useMemo } from 'react';
// import Image from 'next/image';
import styles from '@/styles/1003.module.css';
// import check from '@/assets/circle-check.png';
import { useForm } from '@/context/1003FormContext';
import useTruncateFilename from '@/hooks/useTruncateFilename';
// import StatusBox from './StatusBox';
// import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
// import { faWarning } from '@fortawesome/free-solid-svg-icons';

const BankAccountsFields = () => {

    const { 
        extractedData, files, formData, 
        // deleteExtractedData, updateFormData 
    } = useForm();
    const truncateFileName = useTruncateFilename();

    // Function to get bank account fields
    const getBankAccountFields = (extractedData, files) => {
        const bankAccounts = [];

        if (extractedData) {
            Object.entries(extractedData).forEach(([key, data]) => {
                const file = files.find(file => file.id === parseInt(key));

                // Check for bankAccounts array
                if (data.bankAccounts && Array.isArray(data.bankAccounts)) {
                    data.bankAccounts.forEach((account, index) => {
                        // Create bank account object from array item
                        const bankAccount = {
                            accountNumber: account.number || 'Unknown',
                            type: account.type || 'Unknown',
                            value: account.value || 0,
                            institution: account.institution || 'Unknown',
                            source: file?.name,
                            sourceID: file?.id,
                            identity: data.identity || 'Unknown',
                            validationErrors: data.validation_error || [],
                        };

                        // Format the display value
                        const displayParts = [];
                        if (bankAccount.institution !== 'Unknown') displayParts.push(bankAccount.institution);
                        if (bankAccount.type !== 'Unknown') displayParts.push(bankAccount.type);
                        if (bankAccount.accountNumber && bankAccount.accountNumber !== 'Unknown') {
                            displayParts.push(`****${bankAccount.accountNumber.slice(-4)}`);
                        }
                        if (bankAccount.value) displayParts.push(`$${bankAccount.value.toLocaleString()}`);

                        bankAccounts.push({
                            id: `${key}-${index}`, // Unique identifier using array index
                            value: displayParts.join(' - '),
                            source: file?.name,
                            sourceID: file?.id,
                            details: bankAccount, // Keep full details for more detailed display if needed
                            identity: bankAccount.identity,
                            validationErrors: bankAccount.validationErrors,
                        });
                    });
                }
            });
        }

        return bankAccounts;
    };

    // Memoize the bank account fields computation
    const bankAccountFields = useMemo(() => {
        // const formAssetsData = formData['assets-liabilities'] || {};
        // const existingBankAccounts = formAssetsData.bankAccounts.filter(acc => acc.number !== '') || [];

        // Get extracted bank account data
        const extractedBankAccounts = getBankAccountFields(extractedData, files);

        // Convert existing form bank accounts to the same format as extracted ones
        // const formBankAccounts = existingBankAccounts.map((account, index) => ({
        //     id: `form-${index}`,
        //     value: [
        //         account.institution !== '' ? account.institution : 'Unknown',
        //         account.type !== '' ? account.type : 'Unknown',
        //         account.number ? `****${account.number.slice(-4)}` : '',
        //         account.value ? `$${account.value.toLocaleString()}` : '$0'
        //     ].filter(part => part !== '' && part !== 'Unknown').join(' - '),
        //     source: 'Form Data',
        //     sourceID: 'form',
        //     details: {
        //         accountNumber: account.number || '',
        //         type: account.type || 'Unknown',
        //         value: account.value || 0,
        //         institution: account.institution || 'Unknown'
        //     },
        //     identity: 'Form Data',
        //     validationErrors: [],
        //     isFromForm: true
        // }));

        // Combine both arrays (form data first, then extracted data)
        return [...extractedBankAccounts];
    }, [extractedData, files, formData['assets-liabilities']]);

    // Get initial values from form data or extracted data
    // const getInitialBankAccountState = () => {
    //     // Select all accounts that come from form data (pre-select them)
    //     const selectedAccounts = new Set();
    //     let hasValidatedData = false;

    //     bankAccountFields.forEach(field => {
    //         if (field.isFromForm) {
    //             selectedAccounts.add(field.id);
    //             hasValidatedData = true;
    //         }
    //     });

    //     return {
    //         selectedAccounts,
    //         isValidated: hasValidatedData
    //     };
    // };

    // const [initialBankAccountState, setInitialBankAccountState] = useState(getInitialBankAccountState());
    // const [selectedBankAccounts, setSelectedBankAccounts] = useState(getInitialBankAccountState());

    // Check if there are unsaved changes
    // const hasUnsavedChanges = () => {
    //     const initialSet = initialBankAccountState.selectedAccounts;
    //     const currentSet = selectedBankAccounts.selectedAccounts;

    //     if (initialSet.size !== currentSet.size) return true;

    //     for (let item of initialSet) {
    //         if (!currentSet.has(item)) return true;
    //     }

    //     return false;
    // };

    // Determine status
    // const getStatus = () => {
    //     if (hasUnsavedChanges()) {
    //         return 'pending';
    //     }
    //     return initialBankAccountState.isValidated ? 'validated' : 'pending';
    // };

    // const handleCheckboxChange = (field) => {
    //     setSelectedBankAccounts(prev => {
    //         const newSelectedAccounts = new Set(prev.selectedAccounts);

    //         if (newSelectedAccounts.has(field.id)) {
    //             newSelectedAccounts.delete(field.id);
    //         } else {
    //             newSelectedAccounts.add(field.id);
    //         }

    //         return {
    //             ...prev,
    //             selectedAccounts: newSelectedAccounts,
    //             isValidated: false
    //         };
    //     });
    // };

    // const handleValidate = () => {
    //     // Get selected bank account details
    //     const selectedAccountDetails = bankAccountFields
    //         .filter(field => selectedBankAccounts.selectedAccounts.has(field.id))
    //         .map(field => ({
    //             type: field.details.type,
    //             institution: field.details.institution,
    //             number: field.details.accountNumber,
    //             value: field.details.value
    //         }));

    //     let localData = { ...formData['assets-liabilities'] };

    //     // Update the assets-liabilities data with ALL selected bank accounts
    //     localData.bankAccounts = selectedAccountDetails;

    //     updateFormData('assets-liabilities', localData);

    //     // Delete extracted data that was not selected (only for extracted accounts, not form accounts)
    //     bankAccountFields.forEach(field => {
    //         const isSelected = selectedBankAccounts.selectedAccounts.has(field.id);

    //         // Only delete extracted data, not form data
    //         if (!isSelected && !field.isFromForm) {
    //             deleteExtractedData(field.sourceID, 'bank_accounts');
    //         }
    //     });

    //     // Update initial state to match the new validated state
    //     const newInitialState = {
    //         selectedAccounts: new Set(selectedBankAccounts.selectedAccounts),
    //         isValidated: true
    //     };

    //     // Update both initial state and current state to reflect validation
    //     setInitialBankAccountState(newInitialState);
    //     setSelectedBankAccounts(newInitialState);
    // };

    if (bankAccountFields.length === 0) {
        return null;
    }

    return (
        <div className={styles.fieldBox}>
            <div className={styles.fieldBoxHeader}>
                <span>Bank Accounts</span>
                {/* <StatusBox status={getStatus()} /> */}
            </div>
            <div className={styles.fieldBoxContent}>
                {bankAccountFields.map((field, index) => (
                    <div key={field.id} className={styles.subFieldBankRow}>
                        <div key={field.id} className={styles.subFieldRow}>
                            <div className='flex items-center gap-2 w-[70%]'>
                                {/* <input
                                    type="checkbox"
                                    id={`bankAccount-${field.id}`}
                                    name="bankAccountSelection"
                                    checked={selectedBankAccounts.selectedAccounts.has(field.id)}
                                    onChange={() => handleCheckboxChange(field)}
                                /> */}
                                <div className={styles.bankAccountDisplay}>
                                    <div className={styles.bankAccountValue}>
                                        {field.value}
                                    </div>
                                    {/* Optional: Show detailed breakdown */}
                                    <div className={styles.bankAccountDetails}>
                                        <small>
                                            {field.details.institution !== 'Unknown' && `Institution: ${field.details.institution} | `}
                                            {field.details.type !== 'Unknown' && `Type: ${field.details.type} | `}
                                            {field.details.value > 0 && `Balance: $${field.details.value.toLocaleString()}`}
                                        </small>
                                    </div>
                                </div>
                            </div>
                            <div className={styles.fieldSource}>
                                <div>{truncateFileName(field.source, 20)}</div>
                                <div>{field.identity}</div>
                            </div>
                        </div>
                        {/* {field.validationErrors.length > 0 && (
                            <div className={styles.validationErrors}>
                                <ul>
                                    {field.validationErrors.map((error, errorIndex) => (
                                        <li key={errorIndex}>
                                            <FontAwesomeIcon icon={faWarning} />
                                            {error}
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        )} */}
                    </div>
                ))}
            </div>
            {/* {hasUnsavedChanges() && (
                <div className={styles.fieldBoxActions}>
                    <button
                        className={[styles.fieldActionButton, 'actionButton'].join(' ')}
                        onClick={handleValidate}
                    >
                        <Image src={check} alt='validate' height={25} width={25} />
                        Validate ({selectedBankAccounts.selectedAccounts.size} selected)
                    </button>
                </div>
            )} */}
        </div>
    );
}

export default BankAccountsFields