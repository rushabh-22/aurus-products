import { useState, useEffect, useCallback } from 'react';
import Image from 'next/image';
import styles from '@/styles/1003.module.css';
import check from '@/assets/circle-check.png';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useForm } from '@/context/1003FormContext';
import useTruncateFilename from '@/hooks/useTruncateFilename';
import useNamesCompare from '@/hooks/useNamesCompare';
import StatusBox from './StatusBox';

const NamesFieldBox = () => {

    const { extractedData, files, formData, deleteExtractedData, updateFormData } = useForm();
    const truncateFileName = useTruncateFilename();
    const namesMatch = useNamesCompare();

    // Memoize the role determination function
    const getRole = useCallback((dataName) => {
        const { alternateNames, coBorrowerNames, full_name: primaryName } = formData['borrower-info'];

        if (namesMatch(dataName, primaryName)) {
            return 'primary';
        } else if (coBorrowerNames.length && coBorrowerNames.some(name => namesMatch(dataName, name))) {
            return 'co-borrower';
        } else if (alternateNames.length && alternateNames.some(name => namesMatch(dataName, name))) {
            return 'alternate';
        }
        return null;
    }, [formData['borrower-info'], namesMatch]);

    // Function to initialize name fields from extracted data
    const getInitNameFields = (extractedData) => {
        return extractedData && Object.entries(extractedData)
            .filter(([key, data]) => data.fullName) // Filter out entries without fullName
            .map(([key, data]) => {
                const file = files.find(file => file.id === parseInt(key));
                const initialRole = getRole(data.fullName);

                return {
                    value: data.fullName,
                    originalValue: data.fullName, // Store original value for tracking changes
                    role: initialRole,
                    originalRole: initialRole, // Store original role for tracking changes
                    source: file?.name,
                    sourceID: file?.id
                };
            }) || [];
    };

    const [nameFields, setNameFields] = useState(() => getInitNameFields(extractedData));

    useEffect(() => {
        setNameFields(getInitNameFields(extractedData));
    }, [extractedData, formData['borrower-info']]);

    // Function to handle input field value updates using index in nameFields array
    const handleUpdateFieldValue = (index, value) => {
        const updatedFields = [...nameFields];
        updatedFields[index] = {
            ...updatedFields[index],
            value
        };
        setNameFields(updatedFields);
    }

    // Function to handle role changes using index in nameFields array
    const handleRoleChange = (index, newRole) => {
        const updatedFields = [...nameFields];
        updatedFields[index] = {
            ...updatedFields[index],
            role: newRole
            // Keep originalRole unchanged to track changes
        };
        setNameFields(updatedFields);
    };

    // Function to handle validation and update formData
    const handleValidate = () => {
        let localData = { ...formData['borrower-info'] };

        nameFields.forEach(field => {
            const hasValueChanged = field.originalValue !== field.value;
            const hasRoleChanged = field.originalRole !== field.role;
            const hasValidValue = field.value && field.value.trim() !== '';

            // Handle removals first (if name or role changed)
            if (hasValueChanged || hasRoleChanged) {
                // Remove from original role category
                if (field.originalRole === 'co-borrower') {
                    localData['coBorrowerNames'] = localData['coBorrowerNames'].filter(name =>
                        name !== field.originalValue
                    );
                } else if (field.originalRole === 'alternate') {
                    localData['alternateNames'] = localData['alternateNames'].filter(name =>
                        name !== field.originalValue
                    );
                }
            }

            // Handle additions (if field has a valid role and value)
            if (hasValidValue && field.role) {
                if (field.role === 'co-borrower') {
                    if (!localData['coBorrowerNames'].includes(field.value)) {
                        localData['coBorrowerNames'] = [...localData['coBorrowerNames'], field.value];
                        localData['typeOfCredit'] = "Joint";
                    }
                } else if (field.role === 'alternate') {
                    if (!localData['alternateNames'].includes(field.value)) {
                        localData['alternateNames'] = [...localData['alternateNames'], field.value];
                    }
                }
            }
        });

        // console.log('Updating formData with localData:', localData);
        updateFormData('borrower-info', localData);

        // Update original values to current values after successful update
        const updatedFields = nameFields.map(field => ({
            ...field,
            originalValue: field.value,
            originalRole: field.role
        }));
        setNameFields(updatedFields);
    };

    // Function to handle deletion of a field using index in nameFields array
    const handleDeleteField = (index) => {
        const fieldToDelete = nameFields[index];

        // Remove from nameFields array
        const updatedFields = nameFields.filter((_, i) => i !== index);
        setNameFields(updatedFields);

        // Remove from formData if it exists there
        if (fieldToDelete.originalRole && fieldToDelete.originalValue) {
            let localData = { ...formData['borrower-info'] };

            if (fieldToDelete.originalRole === 'co-borrower') {
                localData['coBorrowerNames'] = localData['coBorrowerNames'].filter(name =>
                    name !== fieldToDelete.originalValue
                );
                // If no co-borrower names left, reset typeOfCredit to 'Individual'
                if (localData['coBorrowerNames'].length === 0) {
                    localData['typeOfCredit'] = 'Individual';
                }
            } else if (fieldToDelete.originalRole === 'alternate') {
                localData['alternateNames'] = localData['alternateNames'].filter(name =>
                    name !== fieldToDelete.originalValue
                );
            }

            updateFormData('borrower-info', localData);
        }

        // Remove from extractedData if it has a sourceID
        if (fieldToDelete.sourceID) {
            deleteExtractedData(fieldToDelete.sourceID, 'fullName');
        }
    };

    // Helper function to check if any fields have been modified
    const hasUnsavedChanges = () => {
        return nameFields.some(field =>
            field.value !== field.originalValue ||
            field.role !== field.originalRole
        );
    };

    const areAllFieldsValid = () => {
        if (nameFields.every(field => field.role && field.value && field.value.trim() !== '')) {
            return 'validated'
        } else {
            return 'pending';
        }
    };

    // Show button if changes exist and all fields are valid
    const showValidation = () => {
        const allValid = areAllFieldsValid();
        const hasChanges = hasUnsavedChanges();
        return allValid === 'validated' && hasChanges; 
    };
    const isShowValidation = showValidation();

    if (!nameFields || nameFields.length === 0) {
        return
    }

    return (
        <div className={styles.fieldBox}>
            <div className={styles.fieldBoxHeader}>
                <span>Extracted Identities</span>
                <StatusBox status={areAllFieldsValid()} />
            </div>
            <div className={styles.fieldBoxContent}>
                {nameFields.map((field, index) => (
                    <div key={index} className={styles.fieldRow}>
                        <select
                            style={{ width: '200px' }}
                            value={field.role || ""}
                            onChange={(e) => handleRoleChange(index, e.target.value)}
                        >
                            <option value=''>Assign Identity</option>
                            <option value="co-borrower">Co-borrower</option>
                            <option value="alternate">Alt Name</option>
                        </select>
                        <div className={styles.fieldInputBox}>
                            <input
                                style={{ flexGrow: 1 }}
                                type="text"
                                value={field.value}
                                onChange={(e) => handleUpdateFieldValue(index, e.target.value,)}
                            />
                            <span className={styles.fieldSource}>{truncateFileName(field.source)}</span>
                        </div>
                        <button
                            onClick={() => handleDeleteField(index)}
                            className={styles.nameFieldButton}
                        >
                            <FontAwesomeIcon icon='trash' />
                        </button>
                    </div>
                ))}
            </div>
            {isShowValidation && (
                <div className={styles.fieldBoxActions}>
                    <button
                        className={[styles.fieldActionButton, 'actionButton'].join(' ')}
                        onClick={handleValidate}
                    >
                        <Image src={check} alt='validate' height={25} width={25} />
                        Validate
                    </button>
                </div>
            )}
        </div>
    )
}

export default NamesFieldBox