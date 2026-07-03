import styles from '@/styles/1003.module.css';
import { US_StateNames } from '@/utils/lib';

const Address = ({
    index,
    addressData,
    onAddressChange,
    formatCurrency,
    showRemove = false,
    onRemove
}) => {

    const handleInputChange = (e) => {
        const { name, value } = e.target;
        // Remove the index prefix from the field name to get the actual field name
        const fieldName = name.replace(`-${index}`, '');
        onAddressChange(index, fieldName, value);
    };

    return (
        <>
            <div className={styles.formTitle}>
                <div className="flex items-center justify-between">
                    <h3>Primary Borrower Former Address {index > 0 ? `${index + 1}` : ''}</h3>
                    {showRemove && (
                        <button
                            type="button"
                            className="actionButton ml-2"
                            onClick={onRemove}
                        >
                            Remove Address
                        </button>
                    )}
                </div>
            </div>
            <div className={styles.formRow}>
                <div className={styles.formGroup}>
                    <label htmlFor={`address-${index}`}>Street Address</label>
                    <input
                        type="text"
                        id={`address-${index}`}
                        name={`address-${index}`}
                        placeholder="Street Address"
                        value={addressData.address || ''}
                        onChange={handleInputChange}
                    />
                </div>
                <div className={styles.formGroup}>
                    <label htmlFor={`unit-${index}`}>Unit #</label>
                    <input
                        type="text"
                        id={`unit-${index}`}
                        name={`unit-${index}`}
                        value={addressData.unit || ''}
                        onChange={handleInputChange}
                    />
                </div>
                <div className={styles.formGroup}>
                    <label htmlFor={`city-${index}`}>City</label>
                    <input
                        type="text"
                        id={`city-${index}`}
                        name={`city-${index}`}
                        placeholder="City"
                        value={addressData.city || ''}
                        onChange={handleInputChange}
                    />
                </div>
            </div>
            <div className={styles.formRow}>
                <div className={styles.formGroup}>
                    <label htmlFor={`state-${index}`}>State</label>
                    <select
                        id={`state-${index}`}
                        name={`state-${index}`}
                        value={addressData.state || ''}
                        onChange={handleInputChange}
                    >
                        <option value="" key='select'>Select...</option>
                        {Object.entries(US_StateNames).map(([state, name]) => (
                            <option key={state} value={state}>
                                {name}
                            </option>
                        ))}
                    </select>
                </div>
                <div className={styles.formGroup}>
                    <label htmlFor={`zip-${index}`}>Zip Code</label>
                    <input
                        type="text"
                        id={`zip-${index}`}
                        name={`zip-${index}`}
                        placeholder="Zip Code"
                        value={addressData.zip || ''}
                        onChange={handleInputChange}
                    />
                </div>
                <div className={styles.formGroup}>
                    <label htmlFor={`country-${index}`}>Country</label>
                    <input
                        type="text"
                        id={`country-${index}`}
                        name={`country-${index}`}
                        placeholder="Country"
                        value={addressData.country || ''}
                        onChange={handleInputChange}
                    />
                </div>
            </div>
            <div className={styles.formRow}>
                <div className={styles.formGroup}>
                    <label htmlFor={`yearsAtAddress-${index}`}>How Long at Former Address?</label>
                    <div className='flex items-center gap-2'>
                        <input
                            type="number"
                            id={`yearsAtAddress-${index}`}
                            name={`yearsAtAddress-${index}`}
                            min="0"
                            step="1"
                            value={addressData.yearsAtAddress !== undefined && addressData.yearsAtAddress !== null ? addressData.yearsAtAddress : 0}
                            onChange={handleInputChange}
                            style={{ width: '60px' }}
                        />
                        <span>Years</span>
                        <input
                            type="number"
                            id={`monthsAtAddress-${index}`}
                            name={`monthsAtAddress-${index}`}
                            min="0"
                            step="1"
                            max="11"
                            value={addressData.monthsAtAddress !== undefined && addressData.monthsAtAddress !== null ? addressData.monthsAtAddress : 0}
                            onChange={handleInputChange}
                            style={{ width: '60px' }}
                        />
                        <span>Months</span>
                    </div>
                </div>
                <div className={styles.formGroup}>
                    <label htmlFor={`housingStatus-${index}`}>Housing Status</label>
                    <select
                        id={`housingStatus-${index}`}
                        name={`housingStatus-${index}`}
                        value={addressData.housingStatus || ''}
                        onChange={handleInputChange}
                    >
                        <option value="" key='select'>Select...</option>
                        <option value="NoExp">No Primary Housing Expense</option>
                        <option value="Own">Own</option>
                        <option value="Rent">Rent</option>
                    </select>
                </div>
                {addressData.housingStatus === "Rent" && (
                    <div className={styles.formGroup}>
                        <label htmlFor={`monthlyRent-${index}`}>Monthly Rent</label>
                        <input
                            type="text"
                            id={`monthlyRent-${index}`}
                            name={`monthlyRent-${index}`}
                            placeholder="Monthly Rent"
                            value={formatCurrency(addressData.monthlyRent)}
                            onChange={handleInputChange}
                        />
                    </div>
                )}
            </div>
        </>
    )
}

export default Address
