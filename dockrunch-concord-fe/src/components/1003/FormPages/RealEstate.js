import { useState, useEffect } from 'react';
import { useForm } from '@/context/1003FormContext';
import useDebouncedFormUpdate from '@/hooks/useDebouncedFormUpdate';
import styles from '@/styles/1003.module.css';
import NextBackButtons from '../NextBackButtons';
import useCurrencyFormat from '@/hooks/useCurrencyFormat';
import SaveButton from '../SaveButton';

const PropertyStatusDropdown = ({ name, value, handleInputChange }) => {
	const statusOptions = [
		'Sold',
		'Pending Sale',
		'Retained'
	];

	return (
		<select
			id={name}
			name={name}
			value={value}
			onChange={handleInputChange}
		>
			<option value="">Select Status</option>
			{statusOptions.map(status => (
				<option key={status} value={status}>{status}</option>
			))}
		</select>
	);
};

const IntendedOccupancyDropdown = ({ name, value, handleInputChange }) => {
	const occupancyOptions = [
		'Investment',
		'Primary Residence',
		'Second Home',
		'Other'
	];

	return (
		<select
			id={name}
			name={name}
			value={value}
			onChange={handleInputChange}
		>
			<option value="">Select Occupancy</option>
			{occupancyOptions.map(occupancy => (
				<option key={occupancy} value={occupancy}>{occupancy}</option>
			))}
		</select>
	);
};

const MortgageTypeDropdown = ({ name, value, handleInputChange }) => {
	const typeOptions = [
		'FHA',
		'VA',
		'Conventional',
		'USDA-RD',
		'Other'
	];

	return (
		<select
			id={name}
			name={name}
			value={value}
			onChange={handleInputChange}
		>
			<option value="">Select Type</option>
			{typeOptions.map(type => (
				<option key={type} value={type}>{type}</option>
			))}
		</select>
	);
};

const RealEstate = () => {
	const { formData, updateFormData, markPageCompleted, moveToNextPage } = useForm();
	const debouncedUpdate = useDebouncedFormUpdate(updateFormData);
	const pageID = 'real-estate';
	const { formatCurrency, parseCurrency } = useCurrencyFormat();

	// Local state for form fields
	const [localData, setLocalData] = useState(formData[pageID] || {
		// Does not own real estate checkbox
		doesNotOwnRealEstate: false,

		// Property 1 (Primary - refinancing property)
		property1Street: '',
		property1City: '',
		property1State: '',
		property1Zip: '',
		property1UnitNumber: '',
		property1Country: '',
		property1Status: '',
		property1IntendedOccupancy: '',
		property1PropertyValue: 0,
		property1MonthlyInsuranceTaxes: 0,
		property1MonthlyRentalIncome: 0,
		property1NetMonthlyRentalIncome: 0,
		property1HasMortgage: true,
		property1Mortgage1CreditorName: '',
		property1Mortgage1AccountNumber: '',
		property1Mortgage1MonthlyPayment: 0,
		property1Mortgage1UnpaidBalance: 0,
		property1Mortgage1ToBePaidOff: false,
		property1Mortgage1Type: '',
		property1Mortgage1CreditLimit: 0,
		property1Mortgage2CreditorName: '',
		property1Mortgage2AccountNumber: '',
		property1Mortgage2MonthlyPayment: 0,
		property1Mortgage2UnpaidBalance: 0,
		property1Mortgage2ToBePaidOff: false,
		property1Mortgage2Type: '',
		property1Mortgage2CreditLimit: 0,

		// Property 2 (Additional)
		property2Street: '',
		property2City: '',
		property2State: '',
		property2Zip: '',
		property2UnitNumber: '',
		property2Country: '',
		property2Status: '',
		property2IntendedOccupancy: '',
		property2PropertyValue: 0,
		property2MonthlyInsuranceTaxes: 0,
		property2MonthlyRentalIncome: 0,
		property2NetMonthlyRentalIncome: 0,
		property2HasMortgage: true,
		property2Mortgage1CreditorName: '',
		property2Mortgage1AccountNumber: '',
		property2Mortgage1MonthlyPayment: 0,
		property2Mortgage1UnpaidBalance: 0,
		property2Mortgage1ToBePaidOff: false,
		property2Mortgage1Type: '',
		property2Mortgage1CreditLimit: 0,
		property2Mortgage2CreditorName: '',
		property2Mortgage2AccountNumber: '',
		property2Mortgage2MonthlyPayment: 0,
		property2Mortgage2UnpaidBalance: 0,
		property2Mortgage2ToBePaidOff: false,
		property2Mortgage2Type: '',
		property2Mortgage2CreditLimit: 0,

		// Property 3 (Additional)
		property3Street: '',
		property3City: '',
		property3State: '',
		property3Zip: '',
		property3UnitNumber: '',
		property3Country: '',
		property3Status: '',
		property3IntendedOccupancy: '',
		property3PropertyValue: 0,
		property3MonthlyInsuranceTaxes: 0,
		property3MonthlyRentalIncome: 0,
		property3NetMonthlyRentalIncome: 0,
		property3HasMortgage: true,
		property3Mortgage1CreditorName: '',
		property3Mortgage1AccountNumber: '',
		property3Mortgage1MonthlyPayment: 0,
		property3Mortgage1UnpaidBalance: 0,
		property3Mortgage1ToBePaidOff: false,
		property3Mortgage1Type: '',
		property3Mortgage1CreditLimit: 0,
		property3Mortgage2CreditorName: '',
		property3Mortgage2AccountNumber: '',
		property3Mortgage2MonthlyPayment: 0,
		property3Mortgage2UnpaidBalance: 0,
		property3Mortgage2ToBePaidOff: false,
		property3Mortgage2Type: '',
		property3Mortgage2CreditLimit: 0,
	});

	const [numProperties, setNumProperties] = useState(1);
	const [numMortgagesPerProperty, setNumMortgagesPerProperty] = useState({ 1: 1, 2: 1, 3: 1 });

	// Sync local state when context data changes
	useEffect(() => {
		if (formData[pageID]) {
			setLocalData(formData[pageID]);
		}
	}, [formData[pageID]]);

	const currencyFields = [
		'property1PropertyValue',
		'property1MonthlyInsuranceTaxes',
		'property1MonthlyRentalIncome',
		'property1NetMonthlyRentalIncome',

		'property1Mortgage1MonthlyPayment',
		'property1Mortgage1UnpaidBalance',
		'property1Mortgage1CreditLimit',

		'property1Mortgage2MonthlyPayment',
		'property1Mortgage2UnpaidBalance',
		'property1Mortgage2CreditLimit',

		'property2PropertyValue',
		'property2MonthlyInsuranceTaxes',
		'property2MonthlyRentalIncome',
		'property2NetMonthlyRentalIncome',

		'property2Mortgage1MonthlyPayment',
		'property2Mortgage1UnpaidBalance',
		'property2Mortgage1CreditLimit',

		'property2Mortgage2MonthlyPayment',
		'property2Mortgage2UnpaidBalance',
		'property2Mortgage2CreditLimit',

		'property3PropertyValue',
		'property3MonthlyInsuranceTaxes',
		'property3MonthlyRentalIncome',
		'property3NetMonthlyRentalIncome',

		'property3Mortgage1MonthlyPayment',
		'property3Mortgage1UnpaidBalance',
		'property3Mortgage1CreditLimit',

		'property3Mortgage2MonthlyPayment',
		'property3Mortgage2UnpaidBalance',
		'property3Mortgage2CreditLimit'
	];

	const handleInputChange = (e) => {
		const { name, type } = e.target;
		const value = type === 'checkbox'
			? e.target.checked
			: currencyFields.includes(name)
				? parseCurrency(e.target.value)
				: e.target.value;
		updateFormDataWithInput(name, value);
	};

	// Common function to update form data
	const updateFormDataWithInput = (name, value) => {
		// Update local state immediately for smooth UI
		const newData = { ...localData, [name]: value };
		setLocalData(newData);
		// Debounce context update
		debouncedUpdate(pageID, newData);
	};

	// Handle "I do not own any real estate" checkbox
	const handleDoesNotOwnRealEstate = (e) => {
		const isChecked = e.target.checked;
		const resetFields = {};

		if (isChecked) {
			// Reset all property fields when "does not own" is checked
			for (let i = 1; i <= 3; i++) {
				resetFields[`property${i}Street`] = '';
				resetFields[`property${i}City`] = '';
				resetFields[`property${i}State`] = '';
				resetFields[`property${i}Zip`] = '';
				resetFields[`property${i}UnitNumber`] = '';
				resetFields[`property${i}Country`] = '';
				resetFields[`property${i}Status`] = '';
				resetFields[`property${i}IntendedOccupancy`] = '';
				resetFields[`property${i}PropertyValue`] = 0;
				resetFields[`property${i}MonthlyInsuranceTaxes`] = 0;
				resetFields[`property${i}MonthlyRentalIncome`] = 0;
				resetFields[`property${i}NetMonthlyRentalIncome`] = 0;
				resetFields[`property${i}HasMortgage`] = true;

				for (let j = 1; j <= 2; j++) {
					resetFields[`property${i}Mortgage${j}CreditorName`] = '';
					resetFields[`property${i}Mortgage${j}AccountNumber`] = '';
					resetFields[`property${i}Mortgage${j}MonthlyPayment`] = 0;
					resetFields[`property${i}Mortgage${j}UnpaidBalance`] = 0;
					resetFields[`property${i}Mortgage${j}ToBePaidOff`] = false;
					resetFields[`property${i}Mortgage${j}Type`] = '';
					resetFields[`property${i}Mortgage${j}CreditLimit`] = 0;
				}
			}
			setNumProperties(1);
			setNumMortgagesPerProperty({ 1: 1, 2: 1, 3: 1 });
		}

		const newData = {
			...localData,
			doesNotOwnRealEstate: isChecked,
			...resetFields
		};
		setLocalData(newData);
		debouncedUpdate(pageID, newData);
	};

	// Handle mortgage checkbox for each property
	const handlePropertyMortgage = (propertyIndex, e) => {
		const isChecked = !e.target.checked;
		const resetFields = {};

		if (!isChecked) {
			// Reset mortgage fields for this property
			for (let j = 1; j <= 2; j++) {
				resetFields[`property${propertyIndex}Mortgage${j}CreditorName`] = '';
				resetFields[`property${propertyIndex}Mortgage${j}AccountNumber`] = '';
				resetFields[`property${propertyIndex}Mortgage${j}MonthlyPayment`] = 0;
				resetFields[`property${propertyIndex}Mortgage${j}UnpaidBalance`] = 0;
				resetFields[`property${propertyIndex}Mortgage${j}ToBePaidOff`] = false;
				resetFields[`property${propertyIndex}Mortgage${j}Type`] = '';
				resetFields[`property${propertyIndex}Mortgage${j}CreditLimit`] = 0;
			}
			setNumMortgagesPerProperty(prev => ({ ...prev, [propertyIndex]: 1 }));
		}

		const newData = {
			...localData,
			[`property${propertyIndex}HasMortgage`]: isChecked,
			...resetFields
		};
		setLocalData(newData);
		debouncedUpdate(pageID, newData);
	};

	// Handle adding mortgages to a property
	const handleAddMortgage = (propertyIndex) => {
		setNumMortgagesPerProperty(prev => ({
			...prev,
			[propertyIndex]: Math.min(prev[propertyIndex] + 1, 2)
		}));
	};

	// Handle removing mortgages from a property
	const handleRemoveMortgage = (propertyIndex) => {
		const currentMortgageCount = numMortgagesPerProperty[propertyIndex];
		const resetFields = {
			[`property${propertyIndex}Mortgage${currentMortgageCount}CreditorName`]: '',
			[`property${propertyIndex}Mortgage${currentMortgageCount}AccountNumber`]: '',
			[`property${propertyIndex}Mortgage${currentMortgageCount}MonthlyPayment`]: 0,
			[`property${propertyIndex}Mortgage${currentMortgageCount}UnpaidBalance`]: 0,
			[`property${propertyIndex}Mortgage${currentMortgageCount}ToBePaidOff`]: false,
			[`property${propertyIndex}Mortgage${currentMortgageCount}Type`]: '',
			[`property${propertyIndex}Mortgage${currentMortgageCount}CreditLimit`]: 0,
		};

		const newData = { ...localData, ...resetFields };
		setLocalData(newData);
		debouncedUpdate(pageID, newData);

		setNumMortgagesPerProperty(prev => ({
			...prev,
			[propertyIndex]: Math.max(prev[propertyIndex] - 1, 1)
		}));
	};

	const renderPropertySection = (propertyIndex, isFirst = false) => {
		const sectionTitle = isFirst
			? "Property You Own - If you are refinancing, list the property you are refinancing FIRST."
			: "IF APPLICABLE, Complete Information for Additional Property";

		const doesNotApplyCheckboxId = `property${propertyIndex}DoesNotApply`;

		return (
			<div key={propertyIndex} className={styles.formSection}>
				<div className={styles.formTitle}>
					<h3>{isFirst ? '3a.' : `3${String.fromCharCode(96 + propertyIndex)}.`} {sectionTitle}</h3>
					{!isFirst && (
						<div className={styles.formTitleSubText}>
							<input
								type="checkbox"
								id={doesNotApplyCheckboxId}
								name={doesNotApplyCheckboxId}
								checked={!localData[`property${propertyIndex}Street`] && !localData[`property${propertyIndex}City`]}
								onChange={(e) => {
									if (e.target.checked) {
										// Clear all fields for this property
										const resetFields = {};
										const fields = ['Street', 'City', 'State', 'Zip', 'UnitNumber', 'Country', 'Status', 'IntendedOccupancy', 'PropertyValue', 'MonthlyInsuranceTaxes', 'MonthlyRentalIncome', 'NetMonthlyRentalIncome'];
										fields.forEach(field => {
											resetFields[`property${propertyIndex}${field}`] = field.includes('Value') || field.includes('Monthly') || field.includes('Rental') ? 0 : '';
										});

										for (let j = 1; j <= 2; j++) {
											resetFields[`property${propertyIndex}Mortgage${j}CreditorName`] = '';
											resetFields[`property${propertyIndex}Mortgage${j}AccountNumber`] = '';
											resetFields[`property${propertyIndex}Mortgage${j}MonthlyPayment`] = 0;
											resetFields[`property${propertyIndex}Mortgage${j}UnpaidBalance`] = 0;
											resetFields[`property${propertyIndex}Mortgage${j}ToBePaidOff`] = false;
											resetFields[`property${propertyIndex}Mortgage${j}Type`] = '';
											resetFields[`property${propertyIndex}Mortgage${j}CreditLimit`] = 0;
										}

										const newData = { ...localData, ...resetFields };
										setLocalData(newData);
										debouncedUpdate(pageID, newData);
									}
								}}
							/>
							<label htmlFor={doesNotApplyCheckboxId}>Does not apply</label>
						</div>
					)}
				</div>

				{/* Address Section */}
				<div className={styles.formRow}>
					<div className={[styles.formGroup, styles.col8].join(' ')}>
						<label htmlFor={`property${propertyIndex}Street`}>Address - Street</label>
						<input
							type="text"
							name={`property${propertyIndex}Street`}
							placeholder="Street Address"
							value={localData[`property${propertyIndex}Street`] || ''}
							onChange={handleInputChange}
						/>
					</div>
					<div className={[styles.formGroup, styles.col4].join(' ')}>
						<label htmlFor={`property${propertyIndex}City`}>City</label>
						<input
							type="text"
							name={`property${propertyIndex}City`}
							placeholder="City"
							value={localData[`property${propertyIndex}City`] || ''}
							onChange={handleInputChange}
						/>
					</div>
				</div>
				<div className={styles.formRow}>
					<div className={[styles.formGroup, styles.col3].join(' ')}>
						<label htmlFor={`property${propertyIndex}State`}>State</label>
						<input
							type="text"
							name={`property${propertyIndex}State`}
							placeholder="State"
							value={localData[`property${propertyIndex}State`] || ''}
							onChange={handleInputChange}
						/>
					</div>
					<div className={[styles.formGroup, styles.col3].join(' ')}>
						<label htmlFor={`property${propertyIndex}Zip`}>ZIP</label>
						<input
							type="text"
							name={`property${propertyIndex}Zip`}
							placeholder="ZIP"
							value={localData[`property${propertyIndex}Zip`] || ''}
							onChange={handleInputChange}
						/>
					</div>
					<div className={[styles.formGroup, styles.col3].join(' ')}>
						<label htmlFor={`property${propertyIndex}UnitNumber`}>Unit #</label>
						<input
							type="text"
							name={`property${propertyIndex}UnitNumber`}
							placeholder="Unit #"
							value={localData[`property${propertyIndex}UnitNumber`] || ''}
							onChange={handleInputChange}
						/>
					</div>
					<div className={[styles.formGroup, styles.col3].join(' ')}>
						<label htmlFor={`property${propertyIndex}Country`}>Country</label>
						<input
							type="text"
							name={`property${propertyIndex}Country`}
							placeholder="Country"
							value={localData[`property${propertyIndex}Country`] || ''}
							onChange={handleInputChange}
						/>
					</div>
				</div>

				{/* Property Details Row */}
				<div className={styles.formRow}>
					<div className={[styles.formGroup, styles.col3].join(' ')}>
						<label htmlFor={`property${propertyIndex}Status`}>Status</label>
						<PropertyStatusDropdown
							name={`property${propertyIndex}Status`}
							value={localData[`property${propertyIndex}Status`] || ''}
							handleInputChange={handleInputChange}
						/>
					</div>
					<div className={[styles.formGroup, styles.col3].join(' ')}>
						<label htmlFor={`property${propertyIndex}IntendedOccupancy`}>Intended Occupancy</label>
						<IntendedOccupancyDropdown
							name={`property${propertyIndex}IntendedOccupancy`}
							value={localData[`property${propertyIndex}IntendedOccupancy`] || ''}
							handleInputChange={handleInputChange}
						/>
					</div>
					<div className={[styles.formGroup, styles.col3].join(' ')}>
						<label htmlFor={`property${propertyIndex}PropertyValue`}>Property Value</label>
						<input
							type="text"
							name={`property${propertyIndex}PropertyValue`}
							placeholder="$0.00"
							value={formatCurrency(localData[`property${propertyIndex}PropertyValue`])}
							onChange={handleInputChange}
						/>
					</div>
					<div className={[styles.formGroup, styles.col3].join(' ')}>
						<label htmlFor={`property${propertyIndex}MonthlyInsuranceTaxes`}>Monthly Insurance, Taxes, Association Dues, etc.</label>
						<input
							type="text"
							name={`property${propertyIndex}MonthlyInsuranceTaxes`}
							placeholder="$0.00"
							value={formatCurrency(localData[`property${propertyIndex}MonthlyInsuranceTaxes`])}
							onChange={handleInputChange}
						/>
					</div>
				</div>

				{/* Rental Income Row */}
				<div className={styles.formRow}>
					<div className={[styles.formGroup, styles.col6].join(' ')}>
						<label htmlFor={`property${propertyIndex}MonthlyRentalIncome`}>Monthly Rental Income</label>
						<input
							type="text"
							name={`property${propertyIndex}MonthlyRentalIncome`}
							placeholder="$0.00"
							value={formatCurrency(localData[`property${propertyIndex}MonthlyRentalIncome`])}
							onChange={handleInputChange}
						/>
					</div>
					<div className={[styles.formGroup, styles.col6].join(' ')}>
						<label htmlFor={`property${propertyIndex}NetMonthlyRentalIncome`}>For LENDER to calculate: Net Monthly Rental Income</label>
						<input
							type="text"
							name={`property${propertyIndex}NetMonthlyRentalIncome`}
							placeholder="$0.00"
							value={formatCurrency(localData[`property${propertyIndex}NetMonthlyRentalIncome`])}
							onChange={handleInputChange}
						/>
					</div>
				</div>

				{/* Mortgage Section */}
				<div className={styles.formTitle}>
					<h4>Mortgage Loans on this Property</h4>
					<div className={styles.formTitleSubText}>
						<input
							type="checkbox"
							id={`property${propertyIndex}HasMortgage`}
							name={`property${propertyIndex}HasMortgage`}
							checked={!localData[`property${propertyIndex}HasMortgage`]}
							onChange={(e) => handlePropertyMortgage(propertyIndex, e)}
						/>
						<label htmlFor={`property${propertyIndex}HasMortgage`}>Does not apply</label>
					</div>
				</div>

				{localData[`property${propertyIndex}HasMortgage`] && (
					<>
						{Array.from({ length: numMortgagesPerProperty[propertyIndex] }).map((_, mortgageIndex) => {
							const mortgageNum = mortgageIndex + 1;
							return (
								<div key={mortgageNum}>
									<div className={styles.formRow}>
										<div className={[styles.formGroup, styles.col4].join(' ')}>
											<label htmlFor={`property${propertyIndex}Mortgage${mortgageNum}CreditorName`}>Creditor Name</label>
											<input
												type="text"
												name={`property${propertyIndex}Mortgage${mortgageNum}CreditorName`}
												placeholder="Creditor Name"
												value={localData[`property${propertyIndex}Mortgage${mortgageNum}CreditorName`] || ''}
												onChange={handleInputChange}
											/>
										</div>
										<div className={[styles.formGroup, styles.col3].join(' ')}>
											<label htmlFor={`property${propertyIndex}Mortgage${mortgageNum}AccountNumber`}>Account Number</label>
											<input
												type="text"
												name={`property${propertyIndex}Mortgage${mortgageNum}AccountNumber`}
												placeholder="Account Number"
												value={localData[`property${propertyIndex}Mortgage${mortgageNum}AccountNumber`] || ''}
												onChange={handleInputChange}
											/>
										</div>
										<div className={[styles.formGroup, styles.col3].join(' ')}>
											<label htmlFor={`property${propertyIndex}Mortgage${mortgageNum}MonthlyPayment`}>Monthly Mortgage Payment</label>
											<input
												type="text"
												name={`property${propertyIndex}Mortgage${mortgageNum}MonthlyPayment`}
												placeholder="$0.00"
												value={formatCurrency(localData[`property${propertyIndex}Mortgage${mortgageNum}MonthlyPayment`])}
												onChange={handleInputChange}
											/>
										</div>
										<div className={[styles.formGroup, styles.col2].join(' ')}>
											<label htmlFor={`property${propertyIndex}Mortgage${mortgageNum}UnpaidBalance`}>Unpaid Balance</label>
											<input
												type="text"
												name={`property${propertyIndex}Mortgage${mortgageNum}UnpaidBalance`}
												placeholder="$0.00"
												value={formatCurrency(localData[`property${propertyIndex}Mortgage${mortgageNum}UnpaidBalance`])}
												onChange={handleInputChange}
											/>
										</div>
									</div>

									<div className={styles.formRow}>
										<div className={[styles.formGroup, styles.col4].join(' ')}>
											<label htmlFor={`property${propertyIndex}Mortgage${mortgageNum}ToBePaidOff`}>To be paid off at or before closing</label>
											<div className={styles.formCheck}>
												<input
													type="checkbox"
													name={`property${propertyIndex}Mortgage${mortgageNum}ToBePaidOff`}
													checked={localData[`property${propertyIndex}Mortgage${mortgageNum}ToBePaidOff`] || false}
													onChange={handleInputChange}
												/>
												<label htmlFor={`property${propertyIndex}Mortgage${mortgageNum}ToBePaidOff`}>Yes</label>
											</div>
										</div>
										<div className={[styles.formGroup, styles.col4].join(' ')}>
											<label htmlFor={`property${propertyIndex}Mortgage${mortgageNum}Type`}>Type</label>
											<MortgageTypeDropdown
												name={`property${propertyIndex}Mortgage${mortgageNum}Type`}
												value={localData[`property${propertyIndex}Mortgage${mortgageNum}Type`] || ''}
												handleInputChange={handleInputChange}
											/>
										</div>
										<div className={[styles.formGroup, styles.col4].join(' ')}>
											<label htmlFor={`property${propertyIndex}Mortgage${mortgageNum}CreditLimit`}>Credit Limit (if applicable)</label>
											<input
												type="text"
												name={`property${propertyIndex}Mortgage${mortgageNum}CreditLimit`}
												placeholder="$0.00"
												value={formatCurrency(localData[`property${propertyIndex}Mortgage${mortgageNum}CreditLimit`])}
												onChange={handleInputChange}
											/>
										</div>
									</div>
								</div>
							);
						})}
						<div className={styles.formRow}>
							<div className={styles.col12}>
								<div style={{ display: 'inline-flex', gap: '10px' }}>
									{numMortgagesPerProperty[propertyIndex] < 2 && (
										<button
											onClick={() => handleAddMortgage(propertyIndex)}
											className='actionButton'
										>
											Add Mortgage
										</button>
									)}
									{numMortgagesPerProperty[propertyIndex] > 1 && (
										<button
											onClick={() => handleRemoveMortgage(propertyIndex)}
											className='actionButton'
										>
											Remove Mortgage
										</button>
									)}
								</div>
							</div>
						</div>
					</>
				)}
			</div>
		);
	};

	return (
		<div className={styles.formPage}>
			<div className={[styles.formTitle, 'relative justify-center items-center',].join(' ')}>
				<h2>Financial Information — Real Estate</h2>
				<div className={styles.formTitleSubText}>
					<input
						type="checkbox"
						id="doesNotOwnRealEstate"
						name="doesNotOwnRealEstate"
						checked={localData.doesNotOwnRealEstate}
						onChange={handleDoesNotOwnRealEstate}
					/>
					<label htmlFor="doesNotOwnRealEstate">I do not own any real estate</label>
				</div>
				<div className=' flex flex-row gap-2'>
					<SaveButton />
					<button className='actionButton ' onClick={() => { markPageCompleted(pageID); moveToNextPage() }}>
					Mark as Complete
				</button>
				</div>
			</div>
			<p>This section asks you to list all properties you currently own and what you owe on them.</p>
			{!localData.doesNotOwnRealEstate && (
				<>
					{/* Property 1 - Always shown (Primary/Refinancing) */}
					{renderPropertySection(1, true)}

					{/* Additional Properties */}
					{Array.from({ length: numProperties - 1 }).map((_, index) => {
						const propertyIndex = index + 2;
						return renderPropertySection(propertyIndex);
					})}

					{/* Add/Remove Property Buttons */}
					<div className={styles.formRow}>
						<div className={styles.col12}>
							<div style={{ display: 'inline-flex', gap: '10px' }}>
								{numProperties < 3 && (
									<button
										onClick={() => setNumProperties(prev => Math.min(prev + 1, 3))}
										className='actionButton'
									>
										Add Additional Property
									</button>
								)}
								{numProperties > 1 && (
									<button
										onClick={() => {
											const propertyToRemove = numProperties;
											const resetFields = {};

											// Reset all fields for the property being removed
											const fields = ['Street', 'City', 'State', 'Zip', 'UnitNumber', 'Country', 'Status', 'IntendedOccupancy', 'PropertyValue', 'MonthlyInsuranceTaxes', 'MonthlyRentalIncome', 'NetMonthlyRentalIncome'];
											fields.forEach(field => {
												resetFields[`property${propertyToRemove}${field}`] = field.includes('Value') || field.includes('Monthly') || field.includes('Rental') ? 0 : '';
											});

											// Reset mortgage fields for the property being removed
											for (let j = 1; j <= 2; j++) {
												resetFields[`property${propertyToRemove}Mortgage${j}CreditorName`] = '';
												resetFields[`property${propertyToRemove}Mortgage${j}AccountNumber`] = '';
												resetFields[`property${propertyToRemove}Mortgage${j}MonthlyPayment`] = 0;
												resetFields[`property${propertyToRemove}Mortgage${j}UnpaidBalance`] = 0;
												resetFields[`property${propertyToRemove}Mortgage${j}ToBePaidOff`] = false;
												resetFields[`property${propertyToRemove}Mortgage${j}Type`] = '';
												resetFields[`property${propertyToRemove}Mortgage${j}CreditLimit`] = 0;
											}

											const newData = { ...localData, ...resetFields };
											setLocalData(newData);
											debouncedUpdate(pageID, newData);
											setNumProperties(prev => Math.max(prev - 1, 1));
											setNumMortgagesPerProperty(prev => ({ ...prev, [propertyToRemove]: 1 }));
										}}
										className='actionButton'
									>
										Remove Property
									</button>
								)}
							</div>
						</div>
					</div>
				</>
			)}

			<NextBackButtons />
		</div>
	);
};

export default RealEstate;