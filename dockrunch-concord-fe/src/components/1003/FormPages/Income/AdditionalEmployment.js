import styles from '@/styles/1003.module.css';
import DatePicker from 'react-datepicker';
import useCurrencyFormat from '@/hooks/useCurrencyFormat';
import { parseDateOnlyForPicker } from '@/utils/dates';

const AdditionalEmployment = ({ handleInputChange, handleDateChange, localData }) => {

    const { formatCurrency } = useCurrencyFormat();

    return (
        <>
            <div className={styles.formRow}>
                <div className={styles.formGroup}>
                    <label htmlFor="add1EmployerName">Employer or Business Name</label>
                    <input
                        type="text"
                        id="add1EmployerName"
                        name="add1EmployerName"
                        placeholder="Employer Name"
                        value={localData.add1EmployerName}
                        onChange={handleInputChange}
                    />
                </div>
                <div className={styles.formGroup}>
                    <label htmlFor='add1EmployerPhone'>Employer Phone</label>
                    <input
                        type="text"
                        id="add1EmployerPhone"
                        name="add1EmployerPhone"
                        placeholder="Employer Phone"
                        value={localData.add1EmployerPhone}
                        onChange={handleInputChange}
                    />
                </div>
            </div>
            <div className={styles.formRow}>
                <div className={styles.formGroup}>
                    <label htmlFor="add1EmployerAddress">Employer Address</label>
                    <input
                        type="text"
                        id="add1EmployerAddress"
                        name="add1EmployerAddress"
                        placeholder="Employer Address"
                        value={localData.add1EmployerAddress}
                        onChange={handleInputChange}
                    />
                </div>
                <div className={styles.formGroup}>
                    <label htmlFor="add1EmployerUnit">Unit/Apt</label>
                    <input
                        type="text"
                        id="add1EmployerUnit"
                        name="add1EmployerUnit"
                        placeholder="Unit/Apt"
                        value={localData.add1EmployerUnit}
                        onChange={handleInputChange}
                    />
                </div>
                <div className={styles.formGroup}>
                    <label htmlFor="add1EmployerCity">City</label>
                    <input
                        type="text"
                        id="add1EmployerCity"
                        name="add1EmployerCity"
                        placeholder="City"
                        value={localData.add1EmployerCity}
                        onChange={handleInputChange}
                    />
                </div>
            </div>
            <div className={styles.formRow}>
                <div className={styles.formGroup}>
                    <label htmlFor="add1EmployerState">State</label>
                    <input
                        type="text"
                        id="add1EmployerState"
                        name="add1EmployerState"
                        placeholder="State"
                        value={localData.add1EmployerState}
                        onChange={handleInputChange}
                    />
                </div>
                <div className={styles.formGroup}>
                    <label htmlFor="add1EmployerZip">Zip Code</label>
                    <input
                        type="text"
                        id="add1EmployerZip"
                        name="add1EmployerZip"
                        placeholder="Zip Code"
                        value={localData.add1EmployerZip}
                        onChange={handleInputChange}
                    />
                </div>
                <div className={styles.formGroup}>
                    <label htmlFor="add1EmployerCountry">Country</label>
                    <input
                        type="text"
                        id="add1EmployerCountry"
                        name="add1EmployerCountry"
                        placeholder="Country"
                        value={localData.add1EmployerCountry}
                        onChange={handleInputChange}
                    />
                </div>
            </div>
            <div className={styles.formRow}>
                <div className={styles.formGroup}>
                    <label htmlFor="add1Position">Position/Title</label>
                    <input
                        type="text"
                        id="add1Position"
                        name="add1Position"
                        placeholder="Position/Title"
                        value={localData.add1Position}
                        onChange={handleInputChange}
                    />
                </div>
                <div className={styles.formGroup}>
                    <label htmlFor="add1StartDate">Start Date</label>
                    <DatePicker
                        selected={parseDateOnlyForPicker(localData.add1StartDate)}
                        onChange={(date) => handleDateChange(date, 'add1StartDate')}
                        dateFormat="MM/dd/yyyy"
                        placeholderText="mm/dd/yyyy"
                        id="add1StartDate"
                        name="add1StartDate"
                        showYearDropdown
                        showMonthDropdown
                        dropdownMode="select"
                        yearDropdownItemNumber={50} // Adjust based on how far back you expect users to go
                        maxDate={new Date()} // Prevents selecting future dates
                    />
                </div>
                <div className={styles.formGroup}>
                    <label htmlFor='add1YearsInPosition'>
                        <span className='font-bold pr-2'>How long in this position?</span>
                        Years</label>
                    <input
                        type="number"
                        id="add1YearsInPosition"
                        name="add1YearsInPosition"
                        min="0"
                        step="1"
                        placeholder="Years in Position"
                        value={localData.add1YearsInPosition}
                        onChange={handleInputChange}
                    />
                </div>
                <div className={styles.formGroup}>
                    <label htmlFor='add1MonthsInPosition'>Months</label>
                    <input
                        type="number"
                        id="add1MonthsInPosition"
                        name="add1MonthsInPosition"
                        min="0"
                        max="11"
                        step="1"
                        placeholder="Months in Position"
                        value={localData.add1MonthsInPosition}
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
                        id="add1EmployedByTransactionParty"
                        name="add1EmployedByTransactionParty"
                        checked={localData.add1EmployedByTransactionParty}
                        onChange={handleInputChange}
                    />
                    <label htmlFor="add1EmployedByTransactionParty" style={{ width: '350px' }}>
                        I am employed by a family member,
                        property seller, real estate agent, or other
                        party to the transaction.
                    </label>
                </div>
                <div className={styles.formGroupRow}>
                    <input
                        type="checkbox"
                        id="add1SelfEmployed"
                        name="add1SelfEmployed"
                        checked={localData.add1SelfEmployed}
                        onChange={handleInputChange}
                    />
                    <label htmlFor="add1SelfEmployed">
                        Check if you are the Business
                        Owner or Self-Employed
                    </label>
                </div>
            </div>
            {localData.add1SelfEmployed && (
                <div className={styles.formRow}>
                    <div className={styles.formGroupRow}>
                        <input
                            type="checkbox"
                            id="add1OwnerShare25pcOrMore"
                            name="add1OwnerShare25pcOrMore"
                            checked={localData.add1OwnerShare25pcOrMore}
                            onChange={handleInputChange}
                        />
                        <label htmlFor="add1OwnerShare25pcOrMore">I have an ownership share of 25% or more</label>
                    </div>
                    <div className={styles.formGroup}>
                        <label htmlFor="add1MonthlyBusinessIncome">Monthly Business Income (or Loss)</label>
                        <input
                            type="text"
                            id="add1MonthlyBusinessIncome"
                            name="add1MonthlyBusinessIncome"
                            placeholder="Monthly Business Income"
                            value={formatCurrency(localData.add1MonthlyBusinessIncome)}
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
                    <label htmlFor="add1BaseSalary">Base Salary</label>
                    <input
                        type="text"
                        id="add1BaseSalary"
                        name="add1BaseSalary"
                        placeholder="Base Salary"
                        value={formatCurrency(localData.add1BaseSalary)}
                        onChange={handleInputChange}
                    />
                </div>
                <div className={styles.formGroup}>
                    <label htmlFor="add1Overtime">Overtime</label>
                    <input
                        type="text"
                        id="add1Overtime"
                        name="add1Overtime"
                        placeholder="Overtime"
                        value={formatCurrency(localData.add1Overtime)}
                        onChange={handleInputChange}
                    />
                </div>
                <div className={styles.formGroup}>
                    <label htmlFor="add1Bonus">Bonuses</label>
                    <input
                        type="text"
                        id="add1Bonus"
                        name="add1Bonus"
                        placeholder="Bonuses"
                        value={formatCurrency(localData.add1Bonus)}
                        onChange={handleInputChange}
                    />
                </div>
            </div>
            <div className={styles.formRow}>
                <div className={styles.formGroup}>
                    <label htmlFor="add1Commission">Commission</label>
                    <input
                        type="text"
                        id="add1Commission"
                        name="add1Commission"
                        placeholder="Commissions"
                        value={formatCurrency(localData.add1Commission)}
                        onChange={handleInputChange}
                    />
                </div>
                <div className={styles.formGroup}>
                    <label htmlFor="add1MilitartEntitlement">Military Entitlements</label>
                    <input
                        type="text"
                        id="add1MilitartEntitlement"
                        name="add1MilitartEntitlement"
                        placeholder="Military Entitlements"
                        value={formatCurrency(localData.add1MilitartEntitlement)}
                        onChange={handleInputChange}
                    />
                </div>
                <div className={styles.formGroup}>
                    <label htmlFor="add1OtherIncome">Other Income</label>
                    <input
                        type="text"
                        id="add1OtherIncome"
                        name="add1OtherIncome"
                        placeholder="Other Income"
                        value={formatCurrency(localData.add1OtherIncome)}
                        onChange={handleInputChange}
                    />
                </div>
            </div>
        </>
    )
}

export default AdditionalEmployment
