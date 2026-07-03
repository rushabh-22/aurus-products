import { useState } from 'react';
import styles from '@/styles/1003.module.css';
import incomeStyles from '@/styles/Income.module.css';
import DatePicker from 'react-datepicker';
import useCurrencyFormat from '@/hooks/useCurrencyFormat';
import { formatPhoneNumber } from '@/utils/lib';
import OtherIncomeSection from './OtherIncomeSection';
import {
	formatDateOnlyForStorage,
	parseDateOnlyForPicker,
} from '@/utils/dates';

const AddEmploymentDetail = ({
	identity,
	incomeDetails,
	onSave,
	onCancel
}) => {
	const { formatCurrency, parseCurrency } = useCurrencyFormat();

	const tabs = [
		{
			role: 'employment',
			name: 'Add New Employment Detail',
			role_display: 'Employment Information'
		},
		{
			role: 'income',
			name: 'Add Other Income Sources',
			role_display: 'Additional Income'
		}
	];
	const [activeTab, setActiveTab] = useState('employment');

	// Initialize with blank employment data
	const [localData, setLocalData] = useState({
		employment_type: 'current',
		employment_applies: true,
		employer_name: '',
		employer_phone: '',
		employer_address: '',
		employer_unit: '',
		employer_city: '',
		employer_state: '',
		employer_zip: '',
		employer_country: '',
		position: '',
		start_date: null,
		end_date: null,
		years_in_position: 0,
		months_in_position: 0,
		employed_by_transaction_party: false,
		self_employed: false,
		owner_share_25pc_or_more: false,
		base_salary: '0.00',
		overtime: '0.00',
		bonus: '0.00',
		commission: '0.00',
		military_entitlement: '0.00',
		other_income: '0.00',
		monthly_business_income: '0.00',
		monthly_income: '0.00',
		paystub_start_date: ''
	});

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
		} else if (type === 'number') {
			processedValue = parseInt(value) || 0;
		} else if (name === 'employer_phone') {
			processedValue = formatPhoneNumber(value);
		} else {
			processedValue = value;
		}

		// Handle self-employment logic
		let updatedData = { [name]: processedValue };
		if (name === 'self_employed' && !processedValue) {
			updatedData = {
				...updatedData,
				owner_share_25pc_or_more: false,
				monthly_business_income: '0.00',
			};
		}

		const newLocalData = { ...localData, ...updatedData };
		setLocalData(newLocalData);
	};

	const handleDateChange = (date, fieldName) => {
		const value = formatDateOnlyForStorage(date) || null;
		const newLocalData = { ...localData, [fieldName]: value };
		setLocalData(newLocalData);
	};

	const handleSave = () => {
		// Find the selected identity to get the name and role

		if (!identity?.id || !identity?.role) {
			return;
		}

		// Create the employment record structure
		const employmentRecord = {
			identity: identity.id,
			identity_name: identity.name || identity.identity_name || '',
			identity_role: identity.role,
			identity_role_display: identity.roleDisplay || identity.role,
			income_type: 'employment',
			employment_details: [localData],
			other_income_sources: []
		};

		onSave(employmentRecord);
		onCancel();
	};

	const handleCancel = () => {
		onCancel();
	};

	const formatRole = (role) => {
		return role
			.replace(/_/g, ' ')
			.replace(/(\d+)/g, ' $1')
			.replace(/\b\w/g, char => char.toUpperCase())
			.trim();
	};

	// console.log(identity, incomeDetails);

	return (
		<div className={incomeStyles.employmentDetailContainer}>
			<div className={styles.formTitle}>
				<div className={styles.tabContainer}>
					{tabs.map((tab) => (
						<button
							key={tab.role}
							onClick={() => setActiveTab(tab.role)}
							className={`${incomeStyles.tabButton} ${activeTab === tab.role ? incomeStyles.activeTab : ''}`}
						>
							<div className="truncate">
								<div className="font-medium text-sm leading-tight">
									{tab.name}
								</div>
								<div className="text-xs text-gray-500 mt-1">
									{tab.role_display}
								</div>
							</div>
						</button>
					))}
				</div>
			</div>

			{/* Identity and Employment Type Selection */}
			{activeTab === 'employment'
				? (
					<>
						<div className={styles.formRow}>
							<div className={styles.formGroup}>
								<label htmlFor="identitySelect">Employeee Identity</label>
								<input
									type='text'
									value={identity?.name || identity?.identity_name || ''}
									readOnly
									placeholder="Employee Name"
								/>
							</div>
							<div className={styles.formGroup}>
								<label htmlFor="employmentType">Employment Type</label>
								<select
									id="employmentType"
									name="employment_type"
									value={localData.employment_type}
									onChange={handleInputChange}
									className={incomeStyles.employmentTypeSelect}
								>
									<option value="current">Current Employment</option>
									<option value="additional">Additional Employment</option>
									<option value="previous">Previous Employment</option>
								</select>
							</div>
						</div>

						<div className={styles.formRow}>
							<div className={styles.formGroup}>
								<label htmlFor="employer_name">Employer or Business Name</label>
								<input
									type="text"
									id="employer_name"
									name="employer_name"
									placeholder="Employer Name"
									value={localData.employer_name}
									onChange={handleInputChange}
								/>
							</div>
							<div className={styles.formGroup}>
								<label htmlFor="employer_phone">Employer Phone</label>
								<input
									type="tel"
									id="employer_phone"
									name="employer_phone"
									placeholder="Employer Phone"
									value={localData.employer_phone}
									onChange={handleInputChange}
								/>
							</div>
						</div>

						{/* Address Information */}
						<div className={styles.formRow}>
							<div className={styles.formGroup}>
								<label htmlFor="employer_address">Employer Address</label>
								<input
									type="text"
									id="employer_address"
									name="employer_address"
									placeholder="Employer Address"
									value={localData.employer_address}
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
									value={localData.employer_unit}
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
									value={localData.employer_city}
									onChange={handleInputChange}
								/>
							</div>
						</div>

						<div className={styles.formRow}>
							<div className={styles.formGroup}>
								<label htmlFor="employer_state">State</label>
								<input
									type="text"
									id="employer_state"
									name="employer_state"
									placeholder="State"
									value={localData.employer_state}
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
									value={localData.employer_zip}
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
									value={localData.employer_country}
									onChange={handleInputChange}
								/>
							</div>
						</div>

						{/* Position and Date Information */}
						<div className={styles.formRow}>
							<div className={styles.formGroup}>
								<label htmlFor="position">Position/Title</label>
								<input
									type="text"
									id="position"
									name="position"
									placeholder="Position/Title"
									value={localData.position}
									onChange={handleInputChange}
								/>
							</div>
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
						<div className={styles.formRow}>
							<div className={styles.formGroup}>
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
									value={localData.years_in_position}
									onChange={handleInputChange}
								/>
							</div>
							<div className={styles.formGroup}>
								<label htmlFor="months_in_position">Months</label>
								<input
									type="number"
									id="months_in_position"
									name="months_in_position"
									min="0"
									max="11"
									step="1"
									placeholder="Months in Position"
									value={localData.months_in_position}
									onChange={handleInputChange}
								/>
							</div>
						</div>

						{/* Self Employment Section */}
						<div className={styles.formTitle}>
							<h4>Employment Status</h4>
						</div>
						<div className={styles.formRow}>
							<div className={styles.formGroup}>
								<div className={styles.formGroupRow}>
									<input
										type="checkbox"
										id="employed_by_transaction_party"
										name="employed_by_transaction_party"
										checked={localData.employed_by_transaction_party}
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
										checked={localData.self_employed}
										onChange={handleInputChange}
									/>
									<label htmlFor="self_employed">
										Check if you are the Business Owner or Self-Employed
									</label>
								</div>
							</div>
						</div>

						{localData.self_employed && (
							<div className={styles.formRow}>
								<div className={styles.formGroupRow}>
									<input
										type="checkbox"
										id="owner_share_25pc_or_more"
										name="owner_share_25pc_or_more"
										checked={localData.owner_share_25pc_or_more}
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
										value={formatCurrency(localData.monthly_business_income)}
										onChange={handleInputChange}
										style={{ width: '240px' }}
									/>
								</div>
							</div>
						)}

						{/* Income Information */}
						{localData.employment_type === 'previous' ? (
							<div className={styles.formTitle}>
								<h4>Monthly Income</h4>
							</div>
						) : (
							<>
								<div className={styles.formTitle}>
									<h4>Monthly Income</h4>
								</div>
								<div className={styles.formRow}>
									<div className={styles.formGroup}>
										<label htmlFor="base_salary">Base Salary</label>
										<input
											type="text"
											id="base_salary"
											name="base_salary"
											placeholder="Base Salary"
											value={formatCurrency(localData.base_salary)}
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
											value={formatCurrency(localData.overtime)}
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
											value={formatCurrency(localData.bonus)}
											onChange={handleInputChange}
										/>
									</div>
								</div>
								<div className={styles.formRow}>
									<div className={styles.formGroup}>
										<label htmlFor="commission">Commission</label>
										<input
											type="text"
											id="commission"
											name="commission"
											placeholder="Commissions"
											value={formatCurrency(localData.commission)}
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
											value={formatCurrency(localData.military_entitlement)}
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
											value={formatCurrency(localData.other_income)}
											onChange={handleInputChange}
										/>
									</div>
								</div>
							</>
						)}

						{localData.employment_type === 'previous' && (
							<div className={styles.formRow}>
								<div className={styles.formGroup}>
									<label htmlFor="monthly_income">Monthly Income</label>
									<input
										type="text"
										id="monthly_income"
										name="monthly_income"
										placeholder="Monthly Income"
										value={formatCurrency(localData.monthly_income)}
										onChange={handleInputChange}
									/>
								</div>
							</div>
						)}
					</>
				) : (
					<OtherIncomeSection 
						incomeDetails={incomeDetails.filter(data => data.income_type === 'other')}
					/>
				)
			}

			{/* Action Buttons */}
			<div style={{ marginTop: '2rem', justifyContent: 'flex-start', display: 'flex', gap: '1rem' }} >
				<button
					type="button"
					onClick={handleCancel}
					className="actionButton"
					style={{ backgroundColor: 'var(--danger)', width: 'fit-content' }}
				>
					Cancel
				</button>
				<button
					type="button"
					onClick={handleSave}
					className="actionButton"
					style={{ backgroundColor: 'var(--primary)', width: 'fit-content' }}
				// disabled={!selectedIdentity}
				>
					Save Employment Detail
				</button>
			</div>
		</div>
	);
};

export default AddEmploymentDetail;
