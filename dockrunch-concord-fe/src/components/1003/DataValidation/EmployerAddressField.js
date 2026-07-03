import { useState, useMemo } from 'react';
import Image from 'next/image';
import styles from '@/styles/1003.module.css';
import check from '@/assets/circle-check.png';
import { useForm } from '@/context/1003FormContext';
import useTruncateFilename from '@/hooks/useTruncateFilename';
import useAddressParser from '@/hooks/useAddressParser';
import StatusBox from './StatusBox';

const EmployerAddressField = () => {

    const { extractedData, files, formData, deleteExtractedData, updateFormData } = useForm();
    const truncateFileName = useTruncateFilename();
    const { parseAddressStringAsync, formatAddressForDisplay, formatAddress } = useAddressParser();

    // Memoize the employer address fields computation
    const { employerAddressFields, groupedEmployerAddressFields } = useMemo(() => {
        // Get all employer address data from extracted files
        const allEmployerAddressData = extractedData && Object.entries(extractedData)
            .filter(([key, data]) => {
                // Check if employer address field exists
                return data.employerAddress
            })
            .map(([key, data]) => {
                const file = files.find(file => file.id === parseInt(key));

                return {
                    value: data.employerAddress,
                    source: file?.name,
                    sourceID: file?.id,
                };
            }) || [];

        // Group employer address fields by value to handle duplicates
        const groupedEmployerAddressFields = allEmployerAddressData.reduce((acc, field) => {
            const addressKey = field.value.toLowerCase().trim();
            if (!acc[addressKey]) {
                acc[addressKey] = {
                    value: field.value,
                    sources: [],
                    sourceIDs: [],
                    count: 0
                };
            }
            acc[addressKey].sources.push(field.source);
            acc[addressKey].sourceIDs.push(field.sourceID);
            acc[addressKey].count++;
            return acc;
        }, {});

        // Convert to array and determine source display
        const employerAddressFields = Object.values(groupedEmployerAddressFields).map(group => ({
            value: group.value,
            source: group.count > 1 ? 'multiple' : group.sources[0],
            sourceIDs: group.sourceIDs,
            count: group.count
        }));

        return { employerAddressFields, groupedEmployerAddressFields };
    }, [extractedData, files, formData['income']]);

    // Get initial values from form data or extracted data
    const getInitialEmployerAddressState = () => {
        const formIncomeData = formData['income'] || {};
        const formEmployerAddress = formatAddress({
            address: formIncomeData.currentEmployerAddress || '',
            unit: formIncomeData.currentEmployerUnit || '',
            city: formIncomeData.currentEmployerCity || '',
            state: formIncomeData.currentEmployerState || '',
            zip: formIncomeData.currentEmployerZip || '',
            country: formIncomeData.currentEmployerCountry || ''
        });

        // If we have extracted data, check if any matches the form data
        if (employerAddressFields.length > 0) {
            // Check if any extracted value matches the form data (case-insensitive)
            const matchingField = employerAddressFields.find(field =>
                field.value.toLowerCase().trim() === formEmployerAddress.toLowerCase().trim()
            );

            if (matchingField && formEmployerAddress) {
                // Form data matches extracted data - select the matching field
                return {
                    selectedValue: matchingField.value,
                    selectedSource: matchingField.value.toLowerCase().trim(),
                    isValidated: true
                };
            } else {
                // Form data doesn't match any extracted data - show extracted data but mark as pending
                const firstField = employerAddressFields[0];
                return {
                    selectedValue: firstField.value,
                    selectedSource: firstField.value.toLowerCase().trim(),
                    isValidated: false
                };
            }
        }

        // Default state if no data
        return {
            selectedValue: '',
            selectedSource: '',
            isValidated: false
        };
    };

    const [initialEmployerAddressState, setInitialEmployerAddressState] = useState(getInitialEmployerAddressState());
    const [selectedEmployerAddress, setSelectedEmployerAddress] = useState(getInitialEmployerAddressState());
    const [editingField, setEditingField] = useState(null);

    // Check if there are unsaved changes
    const hasUnsavedChanges =
        selectedEmployerAddress.selectedValue !== initialEmployerAddressState.selectedValue ||
        selectedEmployerAddress.selectedSource !== initialEmployerAddressState.selectedSource;

    // Determine status
    const getStatus = () => {
        if (hasUnsavedChanges) {
            return 'pending';
        }
        return initialEmployerAddressState.isValidated ? 'validated' : 'pending';
    };

    const handleRadioChange = (field) => {
        setSelectedEmployerAddress({
            selectedValue: field.value,
            selectedSource: field.value.toLowerCase().trim(),
            isValidated: false
        });
    };

    const handleEmployerAddressChange = (e, field) => {
        const inputValue = e.target.value;
        // Only update if this field is selected
        if (selectedEmployerAddress.selectedSource === field.value.toLowerCase().trim()) {
            setSelectedEmployerAddress(prev => ({
                ...prev,
                selectedValue: inputValue,
                isValidated: false
            }));
        }
    };

    const handleFocus = (fieldKey) => {
        setEditingField(fieldKey);
    };

    const handleBlur = () => {
        setEditingField(null);
    };

    const handleValidate = async () => {
        // Parse the selected employer address into components when validating
        const parsedComponents = await parseAddressStringAsync(selectedEmployerAddress.selectedValue);

        let localData = { ...formData['income'] };

        // Update the income data with the parsed employer address components
        localData.currentEmployerUnit = parsedComponents.unit;
        localData.currentEmployerAddress = parsedComponents.address;
        localData.currentEmployerCity = parsedComponents.city;
        localData.currentEmployerState = parsedComponents.state;
        localData.currentEmployerZip = parsedComponents.zip;
        localData.currentEmployerCountry = parsedComponents.country;

        updateFormData('income', localData);

        // Delete extracted data that does not match the validated data
        Object.values(groupedEmployerAddressFields).forEach(group => {
            const groupKey = group.value.toLowerCase().trim();
            if (groupKey !== selectedEmployerAddress.selectedSource) {
                // Delete data from fields that weren't selected
                group.sourceIDs.forEach(id => {
                    deleteExtractedData(id, 'employerAddress');
                });
            } else {
                // Even if this field was selected, check if the value was changed
                // If the current selectedEmployerAddress.selectedValue doesn't match the original extracted value, delete it
                if (selectedEmployerAddress.selectedValue.toLowerCase().trim() !== group.value.toLowerCase().trim()) {
                    group.sourceIDs.forEach(id => {
                        deleteExtractedData(id, 'employerAddress');
                    });
                }
            }
        });

        // Update initial state to match the new validated state
        const newInitialState = {
            selectedValue: selectedEmployerAddress.selectedValue,
            selectedSource: selectedEmployerAddress.selectedSource,
            isValidated: true
        };

        // Update both initial state and current state to reflect validation
        setInitialEmployerAddressState(newInitialState);
        setSelectedEmployerAddress(newInitialState);
    };

    if (employerAddressFields.length === 0) {
        return null;
    }

    const showRadioButtons = employerAddressFields.length > 1;

    return (
        <div className={styles.fieldBox}>
            <div className={styles.fieldBoxHeader}>
                <span>Employer Address</span>
                {/* <StatusBox status={getStatus()} /> */}
            </div>
            <div className={styles.fieldBoxContent}>
                {employerAddressFields.map((field, index) => (
                    <div key={index} className={styles.subFieldRow}>
                        <div className='flex items-center gap-2 w-[70%]'>
                            {showRadioButtons && (
                                <input
                                    type="radio"
                                    id={`employerAddress-${index}`}
                                    name="employerAddressSelection"
                                    value={field.value.toLowerCase().trim()}
                                    checked={selectedEmployerAddress.selectedSource === field.value.toLowerCase().trim()}
                                    onChange={() => handleRadioChange(field)}
                                />
                            )}
                            <textarea
                                value={selectedEmployerAddress.selectedSource === field.value.toLowerCase().trim() ?
                                    (editingField === field.value.toLowerCase().trim() ?
                                        selectedEmployerAddress.selectedValue :
                                        formatAddressForDisplay(selectedEmployerAddress.selectedValue)  // Pass raw string directly
                                    ) :
                                    formatAddressForDisplay(field.value)  // Pass raw string directly
                                }
                                onChange={(e) => handleEmployerAddressChange(e, field)}
                                onFocus={() => handleFocus(field.value.toLowerCase().trim())}
                                onBlur={handleBlur}
                                disabled={showRadioButtons && selectedEmployerAddress.selectedSource !== field.value.toLowerCase().trim()}
                                placeholder="Unit# Street Address, City, State ZIP, Country"
                            />
                        </div>
                        <span className={styles.fieldSource}>
                            {field.source === 'multiple'
                                ? `multiple (${field.count})`
                                : truncateFileName(field.source)
                            }
                        </span>
                    </div>
                ))}
            </div>
            {hasUnsavedChanges && (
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

export default EmployerAddressField
