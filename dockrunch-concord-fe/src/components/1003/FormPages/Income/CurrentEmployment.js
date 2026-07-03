import styles from '@/styles/1003.module.css';
import DatePicker from 'react-datepicker';
import useCurrencyFormat from '@/hooks/useCurrencyFormat';
import { parseDateOnlyForPicker } from '@/utils/dates';

const CurrentEmployment = ({ handleInputChange, handleDateChange, localData }) => {

    const { formatCurrency } = useCurrencyFormat();

    return (
        <>
            <div className={styles.formRow}>
                <div className={styles.formGroup}>
                    <label htmlFor="currentEmployerName">Employer or Business Name</label>
                    <input
                        type="text"
                        id="currentEmployerName"
                        name="currentEmployerName"
                        placeholder="Employer Name"
                        value={localData.currentEmployerName}
                        onChange={handleInputChange}
                    />
                </div>
                <div className={styles.formGroup}>
                    <label htmlFor='currentEmployerPhone'>Employer Phone</label>
                    <input
                        type="text"
                        id="currentEmployerPhone"
                        name="currentEmployerPhone"
                        placeholder="Employer Phone"
                        value={localData.currentEmployerPhone}
                        onChange={handleInputChange}
                    />
                </div>
            </div>
            <div className={styles.formRow}>
                <div className={styles.formGroup}>
                    <label htmlFor="currentEmployerAddress">Employer Address</label>
                    <input
                        type="text"
                        id="currentEmployerAddress"
                        name="currentEmployerAddress"
                        placeholder="Employer Address"
                        value={localData.currentEmployerAddress}
                        onChange={handleInputChange}
                    />
                </div>
                <div className={styles.formGroup}>
                    <label htmlFor="currentEmployerUnit">Unit/Apt</label>
                    <input
                        type="text"
                        id="currentEmployerUnit"
                        name="currentEmployerUnit"
                        placeholder="Unit/Apt"
                        value={localData.currentEmployerUnit}
                        onChange={handleInputChange}
                    />
                </div>
                <div className={styles.formGroup}>
                    <label htmlFor="currentEmployerCity">City</label>
                    <input
                        type="text"
                        id="currentEmployerCity"
                        name="currentEmployerCity"
                        placeholder="City"
                        value={localData.currentEmployerCity}
                        onChange={handleInputChange}
                    />
                </div>
            </div>
            <div className={styles.formRow}>
                <div className={styles.formGroup}>
                    <label htmlFor="currentEmployerState">State</label>
                    <input
                        type="text"
                        id="currentEmployerState"
                        name="currentEmployerState"
                        placeholder="State"
                        value={localData.currentEmployerState}
                        onChange={handleInputChange}
                    />
                </div>
                <div className={styles.formGroup}>
                    <label htmlFor="currentEmployerZip">Zip Code</label>
                    <input
                        type="text"
                        id="currentEmployerZip"
                        name="currentEmployerZip"
                        placeholder="Zip Code"
                        value={localData.currentEmployerZip}
                        onChange={handleInputChange}
                    />
                </div>
                <div className={styles.formGroup}>
                    <label htmlFor="currentEmployerCountry">Country</label>
                    <input
                        type="text"
                        id="currentEmployerCountry"
                        name="currentEmployerCountry"
                        placeholder="Country"
                        value={localData.currentEmployerCountry}
                        onChange={handleInputChange}
                    />
                </div>
            </div>
            <div className={styles.formRow}>
                <div className={styles.formGroup}>
                    <label htmlFor="currentPosition">Position/Title</label>
                    <input
                        type="text"
                        id="currentPosition"
                        name="currentPosition"
                        placeholder="Position/Title"
                        value={localData.currentPosition}
                        onChange={handleInputChange}
                    />
                </div>
                <div className={styles.formGroup}>
                    <label htmlFor="currentStartDate">Start Date</label>
                    <DatePicker
                        selected={parseDateOnlyForPicker(localData.currentStartDate)}
                        onChange={(date) => handleDateChange(date, 'currentStartDate')}
                        dateFormat="MM/dd/yyyy"
                        placeholderText="mm/dd/yyyy"
                        id="currentStartDate"
                        name="currentStartDate"
                        showYearDropdown
                        showMonthDropdown
                        dropdownMode="select"
                        yearDropdownItemNumber={50} // Adjust based on how far back you expect users to go
                        maxDate={new Date()} // Prevents selecting future dates
                    />
                </div>
                <div className={styles.formGroup}>
                    <label htmlFor='currentYearsInPosition'>
                        <span className='font-bold pr-2'>How long in this position?</span>
                        Years
                        </label>
                    <input
                        type="number"
                        id="currentYearsInPosition"
                        name="currentYearsInPosition"
                        min="0"
                        step="1"
                        placeholder="Years in Position"
                        value={localData.currentYearsInPosition}
                        onChange={handleInputChange}
                    />
                </div>
                <div className={styles.formGroup}>
                    <label htmlFor='currentMonthsInPosition'>Months</label>
                    <input
                        type="number"
                        id="currentMonthsInPosition"
                        name="currentMonthsInPosition"
                        min="0"
                        max="11"
                        step="1"
                        placeholder="Months in Position"
                        value={localData.currentMonthsInPosition}
                        onChange={handleInputChange}
                    />
                </div>
            </div>
            <div className={styles.formTitle}>
                <h4>Self Employment</h4>
            </div>
            <div className={styles.formRow}>
                <div className={styles.formGroupRow}>
                    <input
                        type="checkbox"
                        id="currentEmployedByTransactionParty"
                        name="currentEmployedByTransactionParty"
                        checked={localData.currentEmployedByTransactionParty}
                        onChange={handleInputChange}
                    />
                    <label htmlFor="currentEmployedByTransactionParty" style={{ width: '350px' }}>
                        I am employed by a family member,
                        property seller, real estate agent, or other
                        party to the transaction.
                    </label>
                </div>
                <div className={styles.formGroupRow}>
                    <input
                        type="checkbox"
                        id="currentSelfEmployed"
                        name="currentSelfEmployed"
                        checked={localData.currentSelfEmployed}
                        onChange={handleInputChange}
                    />
                    <label htmlFor="currentSelfEmployed">
                        Check if you are the Business
                        Owner or Self-Employed
                    </label>
                </div>
            </div>
            {localData.currentSelfEmployed && (
                <div className={styles.formRow}>
                    <div className={styles.formGroupRow}>
                        <input
                            type="checkbox"
                            id="currentOwnerShare25pcOrMore"
                            name="currentOwnerShare25pcOrMore"
                            checked={localData.currentOwnerShare25pcOrMore}
                            onChange={handleInputChange}
                        />
                        <label htmlFor="currentOwnerShare25pcOrMore">I have an ownership share of 25% or more</label>
                    </div>
                    <div className={styles.formGroup}>
                        <label htmlFor="currentMonthlyBusinessIncome">Monthly Business Income (or Loss)</label>
                        <input
                            type="text"
                            id="currentMonthlyBusinessIncome"
                            name="currentMonthlyBusinessIncome"
                            placeholder="Monthly Business Income"
                            value={formatCurrency(localData.currentMonthlyBusinessIncome)}
                            onChange={handleInputChange}
                            style={{ width: '240px' }}
                        />
                    </div>
                </div>
            )}
            <div className={styles.formTitle}>
                <h4>Monthly Income</h4>
            </div>
            <div className={styles.formRow}>
                <div className={styles.formGroup}>
                    <label htmlFor="currentBaseSalary">Base Salary</label>
                    <input
                        type="text"
                        id="currentBaseSalary"
                        name="currentBaseSalary"
                        placeholder="Base Salary"
                        value={formatCurrency(localData.currentBaseSalary)}
                        onChange={handleInputChange}
                    />
                </div>
                <div className={styles.formGroup}>
                    <label htmlFor="currentOvertime">Overtime</label>
                    <input
                        type="text"
                        id="currentOvertime"
                        name="currentOvertime"
                        placeholder="Overtime"
                        value={formatCurrency(localData.currentOvertime)}
                        onChange={handleInputChange}
                    />
                </div>
                <div className={styles.formGroup}>
                    <label htmlFor="currentBonus">Bonuses</label>
                    <input
                        type="text"
                        id="currentBonus"
                        name="currentBonus"
                        placeholder="Bonuses"
                        value={formatCurrency(localData.currentBonus)}
                        onChange={handleInputChange}
                    />
                </div>
            </div>
            <div className={styles.formRow}>
                <div className={styles.formGroup}>
                    <label htmlFor="currentCommission">Commission</label>
                    <input
                        type="text"
                        id="currentCommission"
                        name="currentCommission"
                        placeholder="Commissions"
                        value={formatCurrency(localData.currentCommission)}
                        onChange={handleInputChange}
                    />
                </div>
                <div className={styles.formGroup}>
                    <label htmlFor="currentMilitartEntitlement">Military Entitlements</label>
                    <input
                        type="text"
                        id="currentMilitartEntitlement"
                        name="currentMilitartEntitlement"
                        placeholder="Military Entitlements"
                        value={formatCurrency(localData.currentMilitartEntitlement)}
                        onChange={handleInputChange}
                    />
                </div>
                <div className={styles.formGroup}>
                    <label htmlFor="currentOtherIncome">Other Income</label>
                    <input
                        type="text"
                        id="currentOtherIncome"
                        name="currentOtherIncome"
                        placeholder="Other Income"
                        value={formatCurrency(localData.currentOtherIncome)}
                        onChange={handleInputChange}
                    />
                </div>
            </div>
        </>
    )
}

export default CurrentEmployment
