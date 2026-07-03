import { useState, useEffect } from 'react';
import styles from '@/styles/1003.module.css';
import incomeStyles from '@/styles/Income.module.css';
import DatePicker from 'react-datepicker';
import useCurrencyFormat from '@/hooks/useCurrencyFormat';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faInfoCircle, faTrash } from '@fortawesome/free-solid-svg-icons';
import { formatPhoneNumber } from '@/utils/lib';
import {
	formatDateOnlyForStorage,
	parseBusinessDate,
	parseDateOnlyForPicker,
} from '@/utils/dates';

const EmploymentDetail = ({
	id,
	name,
	employmentDetails,
	fileID,
	handleEmploymentUpdate,
	onDelete
}) => {

	const { formatCurrency, parseCurrency } = useCurrencyFormat();
	const [localData, setLocalData] = useState(employmentDetails);
	const baseSalaryTooltip = [
		'Calculated from year-to-date gross pay on the latest paystub'
		
	].join('\n');

	useEffect(() => {
		if (!employmentDetails) return;

		const normalizedPaystubStartDate =
			formatDateOnlyForStorage(employmentDetails.paystub_start_date) || '';
		const normalizedStartDate =
			formatDateOnlyForStorage(
				employmentDetails.start_date || employmentDetails.paystub_start_date
			) || null;
		const normalizedEndDate =
			formatDateOnlyForStorage(employmentDetails.end_date) || null;
		setLocalData({
			...employmentDetails,
			paystub_start_date: normalizedPaystubStartDate,
			start_date: normalizedStartDate,
			end_date: normalizedEndDate,
		});
	}, [employmentDetails])

	// Currency fields that need special formatting
	const currencyFields = [
		'base_salary', 'overtime', 'bonus', 'commission',
		'military_entitlement', 'other_income', 'monthly_business_income', 'monthly_income'
	];

	const handleInputChange = (e) => {
		const { name, type, checked, value } = e.target;

		let processedValue;
		if (type === 'checkbox') {
			processedValue = checked;
		} else if (currencyFields.includes(name)) {
			processedValue = parseCurrency(value);
		} else if (name === 'employer_phone') {
			processedValue = formatPhoneNumber(value);
		} else if (type === 'number') {
			processedValue = parseInt(value) || 0;
		} else {
			processedValue = value;
		}

		// Handle self-employment logic
		let updatedData = { [name]: processedValue };
		if (name === 'self_employed' && !processedValue) {
			updatedData = {
				...updatedData,
				owner_share_25pc_or_more: false,
				monthly_business_income: 0,
			};
		}

		const newLocalData = { ...localData, ...updatedData };
		setLocalData(newLocalData);

		// Auto-save immediately after state update
		handleEmploymentUpdate({
			employment_details: [newLocalData]
		});
	};

	const handleDateChange = (date, fieldName) => {
		const value = formatDateOnlyForStorage(date) || null;
		const newLocalData = { ...localData, [fieldName]: value };
		setLocalData(newLocalData);

		// Auto-save immediately after state update
		handleEmploymentUpdate({
			employment_details: [newLocalData]
		});
	};

	const handleDelete = () => {
		if (window.confirm('Are you sure you want to delete this employment detail?')) {
			onDelete();
		}
	};

	// Function to calculate years and months from start date
	const calculatePositionDuration = (startDate, endDate = null) => {
		if (!startDate) return { years: 0, months: 0 };

		const start = parseBusinessDate(startDate);
		const end = endDate ? parseBusinessDate(endDate) : new Date(); // Use endDate if provided, otherwise current date
		if (!start || !end) return { years: 0, months: 0 };

		let years = end.getFullYear() - start.getFullYear();
		let months = end.getMonth() - start.getMonth();

		// Adjust if the month difference is negative
		if (months < 0) {
			years--;
			months += 12;
		}

		// Adjust if we haven't reached the start day in the end month
		if (end.getDate() < start.getDate()) {
			months--;
			if (months < 0) {
				years--;
				months += 12;
			}
		}

		return { years_in_position: Math.max(0, years), months_in_position: Math.max(0, months) };
	};

	const { years_in_position, months_in_position } = calculatePositionDuration(localData.start_date, localData.end_date);

	return (
		<div className={incomeStyles.employmentDetailContainer}>
			<div className={styles.formTitle} style={{ border: 'none', padding: 0 }}>
				<h3>
					Edit Employment Details
				</h3>
				<button
					onClick={handleDelete}
					className="actionButton"
					style={{ backgroundColor: 'var(--danger)' }}
					title="Delete Employment Detail"
				>
					<FontAwesomeIcon icon={faTrash} />
				</button>
			</div>
			<p className='text-xs text-red-500 mb-2'>
				(Income calculations in this form are based solely on the most recent paystubs)
			</p>
			{/* Identity and Employment Type Selection */}
			<div className='flex items-center gap-2'>
				<div className={styles.formGroup}>
					<label htmlFor="identity">Borrower Identity</label>
					<input
						type="text"
						placeholder="Employee Name"
						readOnly
						value={name}
						style={{ width: '400px' }}
					/>
				</div>
				<div className={styles.formGroup}>
					<label htmlFor="employmentType">Employment Type</label>
					<select
						id="employmentType"
						name="employment_type"
						value={localData.employment_type || 'current'}
						onChange={handleInputChange}
						className={incomeStyles.employmentTypeSelect}
					>
						<option value="current">Current Employment</option>
						<option value="additional">Additional Employment</option>
						<option value="previous">Previous Employment</option>
					</select>
				</div>
				<div className={styles.formGroup}>
					<label htmlFor="employer_name">Employer or Business Name</label>
					<input
						type="text"
						id="employer_name"
						name="employer_name"
						placeholder="Employer Name"
						value={localData.employer_name || ''}
						onChange={handleInputChange}
						style={{ width: '350px' }}
					/>
				</div>
			</div>
			<div className='flex items-center gap-2'>
				<div className={styles.formGroup}>
					<label htmlFor="employer_address">Employer Address</label>
					<input
						type="text"
						id="employer_address"
						name="employer_address"
						placeholder="Employer Address"
						value={localData.employer_address || ''}
						onChange={handleInputChange}
					/>
				</div>

				<div className={styles.formGroup}>
					<label htmlFor="employer_unit">Unit/Apt</label>
					<input
						type="text"
						id="employer_unit"
						name="employer_unit"
						placeholder="Unit/Apt"
						value={localData.employer_unit || ''}
						onChange={handleInputChange}
					/>
				</div>
				<div className={styles.formGroup}>
					<label htmlFor="employer_city">City</label>
					<input
						type="text"
						id="employer_city"
						name="employer_city"
						placeholder="City"
						value={localData.employer_city || ''}
						onChange={handleInputChange}
					/>
				</div>
			</div>
			<div className='flex items-center gap-2'>
				<div className={styles.formGroup}>
					<label htmlFor="employer_state">State</label>
					<input
						type="text"
						id="employer_state"
						name="employer_state"
						placeholder="State"
						value={localData.employer_state || ''}
						onChange={handleInputChange}
					/>
				</div>
				<div className={styles.formGroup}>
					<label htmlFor="employer_zip">Zip Code</label>
					<input
						type="text"
						id="employer_zip"
						name="employer_zip"
						placeholder="Zip Code"
						value={localData.employer_zip || ''}
						onChange={handleInputChange}
					/>
				</div>
				<div className={styles.formGroup}>
					<label htmlFor="employer_country">Country</label>
					<input
						type="text"
						id="employer_country"
						name="employer_country"
						placeholder="Country"
						value={localData.employer_country || ''}
						onChange={handleInputChange}
					/>
				</div>
			</div>
			<div className='flex items-center gap-2'>
				{/* Position and Date Information */}
				<div className={styles.formGroup}>
					<label htmlFor="employer_phone">Employer Phone</label>
					<input
						type="tel"
						id="employer_phone"
						name="employer_phone"
						placeholder="Employer Phone"
						value={localData.employer_phone || ''}
						onChange={handleInputChange}
					/>
				</div>
				<div className={styles.formGroup}>
					<label htmlFor="position">Position/Title</label>
					<input
						type="text"
						id="position"
						name="position"
						placeholder="Position/Title"
						value={localData.position || ''}
						onChange={handleInputChange}
					/>
				</div>
			</div>
			<div className='flex items-center gap-2'>
				<div className={styles.formGroup}>
					<label htmlFor="start_date">Start Date</label>
					<DatePicker
						selected={parseDateOnlyForPicker(localData.start_date)}
						onChange={(date) => handleDateChange(date, 'start_date')}
						dateFormat="MM/dd/yyyy"
						placeholderText="mm/dd/yyyy"
						id="start_date"
						name="start_date"
						showYearDropdown
						showMonthDropdown
						dropdownMode="select"
						yearDropdownItemNumber={50}
						maxDate={new Date()}
					/>
				</div>
				{localData.employment_type === 'previous' && (
					<div className={styles.formGroup}>
						<label htmlFor="end_date">End Date</label>
						<DatePicker
							selected={parseDateOnlyForPicker(localData.end_date)}
							onChange={(date) => handleDateChange(date, 'end_date')}
							dateFormat="MM/dd/yyyy"
							placeholderText="mm/dd/yyyy"
							id="end_date"
							name="end_date"
							showYearDropdown
							showMonthDropdown
							dropdownMode="select"
							yearDropdownItemNumber={50}
							maxDate={new Date()}
						/>
					</div>
				)}
			</div>

			{/* Years and Months in Position */}
			<div className='flex items-center gap-8'>
				<div className='flex flex-col gap-2'>
					<label htmlFor="years_in_position">
						<span className='font-bold pr-2'>How long in this position?</span>
						Years
					</label>
					<input
						type="number"
						id="years_in_position"
						name="years_in_position"
						min="0"
						step="1"
						placeholder="Years in Position"
						value={localData.years_in_position || years_in_position}
						onChange={handleInputChange}
						style={{ width: '250px' }}
					/>
				</div>
				<div className='flex flex-col gap-2'>
					<label htmlFor="months_in_position">Months</label>
					<input
						type="number"
						id="months_in_position"
						name="months_in_position"
						min="0"
						max="11"
						step="1"
						placeholder="Months in Position"
						value={localData.months_in_position || months_in_position}
						onChange={handleInputChange}
						style={{ width: '250px' }}
					/>
				</div>

			</div>
			<div className={styles.formGroup}>

			</div>

			{/* Self Employment Section */}
			<div className={styles.formTitle}>
				<h4>Employment Status</h4>
			</div>
			<div className={styles.formGroup}>
				<div className={styles.formGroupRow}>
					<input
						type="checkbox"
						id="employed_by_transaction_party"
						name="employed_by_transaction_party"
						checked={localData.employed_by_transaction_party || false}
						onChange={handleInputChange}
					/>
					<label htmlFor="employed_by_transaction_party">
						I am employed by a family member, property seller, real estate agent, or other party to the transaction.
					</label>
				</div>
			</div>
			<div className={styles.formGroup}>
				<div className={styles.formGroupRow}>
					<input
						type="checkbox"
						id="self_employed"
						name="self_employed"
						checked={localData.self_employed || false}
						onChange={handleInputChange}
					/>
					<label htmlFor="self_employed">
						Check if you are the Business Owner or Self-Employed
					</label>
				</div>
			</div>

			{localData.self_employed && (
				<div className={styles.formGroup}>
					<div className={styles.formGroupRow}>
						<input
							type="checkbox"
							id="owner_share_25pc_or_more"
							name="owner_share_25pc_or_more"
							checked={localData.owner_share_25pc_or_more || false}
							onChange={handleInputChange}
						/>
						<label htmlFor="owner_share_25pc_or_more">I have an ownership share of 25% or more</label>
					</div>
					<div className={styles.formGroup}>
						<label htmlFor="monthly_business_income">Monthly Business Income (or Loss)</label>
						<input
							type="text"
							id="monthly_business_income"
							name="monthly_business_income"
							placeholder="Monthly Business Income"
							value={formatCurrency(localData.monthly_business_income || 0)}
							onChange={handleInputChange}
							style={{ width: '150px' }}
						/>
					</div>
				</div>
			)}

			{/* Income Information */}
			{localData.employment_type === 'previous'
				? (
					<div className={styles.formGroup}>
						<label htmlFor="monthly_income">Monthly Income</label>
						<input
							type="text"
							id="monthly_income"
							name="monthly_income"
							placeholder="Monthly Income"
							value={formatCurrency(localData.monthly_income || 0)}
							onChange={handleInputChange}
							style={{ width: '150px' }}
						/>
					</div>
				) : (
					// Current/Additional employment - detailed income breakdown
					<>
						<div className={styles.formTitle}>
							<h4>Monthly Income</h4>
						</div>
						<div className='flex flex-row gap-2'>
							<div className={styles.formGroup}>
								<div className='flex items-center gap-2'>
									<label htmlFor="base_salary">Base Salary</label>
									<span title={baseSalaryTooltip}>
										<FontAwesomeIcon icon={faInfoCircle} />
									</span>
								</div>
								<input
									type="text"
									id="base_salary"
									name="base_salary"
									placeholder="Base Salary"
									value={formatCurrency(localData.base_salary || 0)}
									onChange={handleInputChange}
								/>
							</div>
							<div className={styles.formGroup}>
								<label htmlFor="overtime">Overtime</label>
								<input
									type="text"
									id="overtime"
									name="overtime"
									placeholder="Overtime"
									value={formatCurrency(localData.overtime || 0)}
									onChange={handleInputChange}
								/>
							</div>
							<div className={styles.formGroup}>
								<label htmlFor="bonus">Bonuses</label>
								<input
									type="text"
									id="bonus"
									name="bonus"
									placeholder="Bonuses"
									value={formatCurrency(localData.bonus || 0)}
									onChange={handleInputChange}
								/>
							</div>
							<div className={styles.formGroup}>
								<label htmlFor="commission">Commission</label>
								<input
									type="text"
									id="commission"
									name="commission"
									placeholder="Commissions"
									value={formatCurrency(localData.commission || 0)}
									onChange={handleInputChange}
								/>
							</div>
							<div className={styles.formGroup}>
								<label htmlFor="military_entitlement">Military Entitlements</label>
								<input
									type="text"
									id="military_entitlement"
									name="military_entitlement"
									placeholder="Military Entitlements"
									value={formatCurrency(localData.military_entitlement || 0)}
									onChange={handleInputChange}
								/>
							</div>
							<div className={styles.formGroup}>
								<label htmlFor="other_income">Other Income</label>
								<input
									type="text"
									id="other_income"
									name="other_income"
									placeholder="Other Income"
									value={formatCurrency(localData.other_income || 0)}
									onChange={handleInputChange}
								/>
							</div>
						</div>
					</>
				)}
		</div>
	);
};

export default EmploymentDetail;
