import styles from '@/styles/1003.module.css';
import DatePicker from 'react-datepicker';
import useCurrencyFormat from '@/hooks/useCurrencyFormat';
import { parseDateOnlyForPicker } from '@/utils/dates';

const PreviousEmployment = ({ handleInputChange, handleDateChange, localData }) => {

    const { formatCurrency } = useCurrencyFormat();

    return (
        <>
            <div className={styles.formRow}>
                <div className={styles.formGroup}>
                    <label htmlFor="add2EmployerName">Employer or Business Name</label>
                    <input
                        type="text"
                        id="add2EmployerName"
                        name="add2EmployerName"
                        placeholder="Employer Name"
                        value={localData.add2EmployerName}
                        onChange={handleInputChange}
                    />
                </div>
                <div className={styles.formGroup}>
                    <label htmlFor='add2EmployerPhone'>Employer Phone</label>
                    <input
                        type="text"
                        id="add2EmployerPhone"
                        name="add2EmployerPhone"
                        placeholder="Employer Phone"
                        value={localData.add2EmployerPhone}
                        onChange={handleInputChange}
                    />
                </div>
            </div>
            <div className={styles.formRow}>
                <div className={styles.formGroup}>
                    <label htmlFor="add2EmployerAddress">Employer Address</label>
                    <input
                        type="text"
                        id="add2EmployerAddress"
                        name="add2EmployerAddress"
                        placeholder="Employer Address"
                        value={localData.add2EmployerAddress}
                        onChange={handleInputChange}
                    />
                </div>
                <div className={styles.formGroup}>
                    <label htmlFor="add2EmployerUnit">Unit/Apt</label>
                    <input
                        type="text"
                        id="add2EmployerUnit"
                        name="add2EmployerUnit"
                        placeholder="Unit/Apt"
                        value={localData.add2EmployerUnit}
                        onChange={handleInputChange}
                    />
                </div>
                <div className={styles.formGroup}>
                    <label htmlFor="add2EmployerCity">City</label>
                    <input
                        type="text"
                        id="add2EmployerCity"
                        name="add2EmployerCity"
                        placeholder="City"
                        value={localData.add2EmployerCity}
                        onChange={handleInputChange}
                    />
                </div>
            </div>
            <div className={styles.formRow}>
                <div className={styles.formGroup}>
                    <label htmlFor="add2EmployerState">State</label>
                    <input
                        type="text"
                        id="add2EmployerState"
                        name="add2EmployerState"
                        placeholder="State"
                        value={localData.add2EmployerState}
                        onChange={handleInputChange}
                    />
                </div>
                <div className={styles.formGroup}>
                    <label htmlFor="add2EmployerZip">Zip Code</label>
                    <input
                        type="text"
                        id="add2EmployerZip"
                        name="add2EmployerZip"
                        placeholder="Zip Code"
                        value={localData.add2EmployerZip}
                        onChange={handleInputChange}
                    />
                </div>
                <div className={styles.formGroup}>
                    <label htmlFor="add2EmployerCountry">Country</label>
                    <input
                        type="text"
                        id="add2EmployerCountry"
                        name="add2EmployerCountry"
                        placeholder="Country"
                        value={localData.add2EmployerCountry}
                        onChange={handleInputChange}
                    />
                </div>
            </div>
            <div className={styles.formRow}>
                <div className={styles.formGroup}>
                    <label htmlFor="add2Position">Position/Title</label>
                    <input
                        type="text"
                        id="add2Position"
                        name="add2Position"
                        placeholder="Position/Title"
                        value={localData.add2Position}
                        onChange={handleInputChange}
                    />
                </div>
                <div className={styles.formGroup}>
                    <label htmlFor="add2StartDate">Start Date</label>
                    <DatePicker
                        selected={parseDateOnlyForPicker(localData.add2StartDate)}
                        onChange={(date) => handleDateChange(date, 'add2StartDate')}
                        dateFormat="MM/dd/yyyy"
                        placeholderText="mm/dd/yyyy"
                        id="add2StartDate"
                        name="add2StartDate"
                        showYearDropdown
                        showMonthDropdown
                        dropdownMode="select"
                        yearDropdownItemNumber={50} // Adjust based on how far back you expect users to go
                        maxDate={new Date()} // Prevents selecting future dates
                    />
                </div>
                <div className={styles.formGroup}>
                    <label htmlFor="add2EndDate">End Date</label>
                    <DatePicker
                        selected={parseDateOnlyForPicker(localData.add2EndDate)}
                        onChange={(date) => handleDateChange(date, 'add2EndDate')}
                        dateFormat="MM/dd/yyyy"
                        placeholderText="mm/dd/yyyy"
                        id="add2EndDate"
                        name="add2EndDate"
                        showYearDropdown
                        showMonthDropdown
                        dropdownMode="select"
                        yearDropdownItemNumber={50} // Adjust based on how far back you expect users to go
                        maxDate={new Date()} // Prevents selecting future dates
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
                        id="add2SelfEmployed"
                        name="add2SelfEmployed"
                        checked={localData.add2SelfEmployed}
                        onChange={handleInputChange}
                    />
                    <label htmlFor="add2SelfEmployed">
                        Check if you were the Business
                        Owner or Self-Employed
                    </label>
                </div>
                <div className={styles.formGroup}>
                    <label htmlFor="add2MonthlyBusinessIncome">Previous Gross Monthly Income</label>
                    <input
                        type="text"
                        id="add2MonthlyIncome"
                        name="add2MonthlyIncome"
                        placeholder="Monthly Income"
                        value={formatCurrency(localData.add2MonthlyIncome)}
                        onChange={handleInputChange}
                        style={{ width: '240px' }}
                    />
                </div>
            </div>
        </>
    )
}

export default PreviousEmployment
