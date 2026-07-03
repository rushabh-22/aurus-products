import { useState, useEffect } from 'react';
import { useForm } from '@/context/1003FormContext';
import useDebouncedFormUpdate from '@/hooks/useDebouncedFormUpdate';
import styles from '@/styles/1003.module.css';
import NextBackButtons from '../NextBackButtons';
import useCurrencyFormat from '@/hooks/useCurrencyFormat';
import SaveButton from '../SaveButton';

const LienTypeDropdown = ({ name, value, handleInputChange }) => {
	const lienTypes = [
		'First Lien',
		'Subordinate Lien'
	];

	return (
		<div className={styles.radioGroup}>
			{lienTypes.map(type => (
				<label key={type} className={styles.radioOption}>
					<input
						type="radio"
						name={name}
						value={type}
						checked={value === type}
						onChange={handleInputChange}
					/>
					{type}
				</label>
			))}
		</div>
	);
};

const AssetTypeDropdown = ({ name, value, handleInputChange }) => {
	const assetTypes = [
		'Cash Gift',
		'Gift of Equity',
		'Grant'
	];

	return (
		<select
			id={name}
			name={name}
			value={value}
			onChange={handleInputChange}
		>
			<option value="">Select Asset Type</option>
			{assetTypes.map(type => (
				<option key={type} value={type}>{type}</option>
			))}
		</select>
	);
};

const SourceDropdown = ({ name, value, handleInputChange }) => {
	const sources = [
		'Community Nonprofit',
		'Employer',
		'Federal Agency',
		'Local Agency',
		'Relative',
		'Religious Nonprofit',
		'State Agency',
		'Unmarried Partner',
		'Lender',
		'Other'
	];

	return (
		<select
			id={name}
			name={name}
			value={value}
			onChange={handleInputChange}
		>
			<option value="">Select Source</option>
			{sources.map(source => (
				<option key={source} value={source}>{source}</option>
			))}
		</select>
	);
};

const LoanPropertyInfo = () => {

	const { formData, updateFormData, markPageCompleted, moveToNextPage } = useForm();
	const debouncedUpdate = useDebouncedFormUpdate(updateFormData);
	const pageID = 'loan-property';
	const { formatCurrency, parseCurrency } = useCurrencyFormat();

	// Local state for form fields
	const [localData, setLocalData] = useState(formData[pageID] || {
		// 4a. Loan and Property Information
		loanAmount: 0,
		loanPurpose: '', // 'Purchase', 'Refinance', 'Other'
		loanPurposeOther: '',
		propertyStreet: '',
		propertyCity: '',
		propertyState: '',
		propertyZip: '',
		propertyUnitNumber: '',
		propertyCounty: '',
		numberOfUnits: 1,
		propertyValue: 0,
		occupancy: '', // 'Primary Residence', 'Second Home', 'Investment Property'
		fhaSecondaryResidence: false,
		mixedUseProperty: '', // 'NO', 'YES'
		manufacturedHome: '', // 'NO', 'YES'

		// 4b. Other New Mortgage Loans
		hasOtherMortgageLoans: true,
		mortgage1CreditorName: '',
		mortgage1LienType: '',
		mortgage1MonthlyPayment: 0,
		mortgage1LoanAmount: 0,
		mortgage1CreditLimit: 0,
		mortgage2CreditorName: '',
		mortgage2LienType: '',
		mortgage2MonthlyPayment: 0,
		mortgage2LoanAmount: 0,
		mortgage2CreditLimit: 0,

		// 4c. Rental Income (Purchase Only)
		hasRentalIncome: true,
		expectedMonthlyRentalIncome: 0,
		expectedNetMonthlyRentalIncome: 0,

		// 4d. Gifts or Grants
		hasGiftsOrGrants: true,
		gift1AssetType: '',
		gift1Deposited: '', // 'Deposited', 'Not Deposited'
		gift1Source: '',
		gift1CashValue: 0,
		gift2AssetType: '',
		gift2Deposited: '', // 'Deposited', 'Not Deposited'
		gift2Source: '',
		gift2CashValue: 0,
	});

	const [numMortgageLoans, setNumMortgageLoans] = useState(1);
	const [numGifts, setNumGifts] = useState(1);

	// Sync local state when context data changes
	useEffect(() => {
		if (formData[pageID]) {
			setLocalData(formData[pageID]);
		}
	}, [formData[pageID]]);

	const currencyFields = [
		'loanAmount',
		'propertyValue',
		'mortgage1MonthlyPayment',
		'mortgage1LoanAmount',
		'mortgage1CreditLimit',
		'mortgage2MonthlyPayment',
		'mortgage2LoanAmount',
		'mortgage2CreditLimit',
		'expectedMonthlyRentalIncome',
		'expectedNetMonthlyRentalIncome',
		'gift1CashValue',
		'gift2CashValue'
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

	// Handle other mortgage loans checkbox
	const handleOtherMortgageLoans = (e) => {
		const isChecked = !e.target.checked;
		const resetFields = {};

		if (!isChecked) {
			for (let i = 1; i <= 2; i++) {
				resetFields[`mortgage${i}CreditorName`] = '';
				resetFields[`mortgage${i}LienType`] = '';
				resetFields[`mortgage${i}MonthlyPayment`] = 0;
				resetFields[`mortgage${i}LoanAmount`] = 0;
				resetFields[`mortgage${i}CreditLimit`] = 0;
			}
			setNumMortgageLoans(1);
		}

		const newData = {
			...localData,
			hasOtherMortgageLoans: isChecked,
			...resetFields
		};
		setLocalData(newData);
		debouncedUpdate(pageID, newData);
	};

	const handleRemoveMortgageLoan = () => {
		const lastIndex = numMortgageLoans;
		const resetFields = {
			[`mortgage${lastIndex}CreditorName`]: '',
			[`mortgage${lastIndex}LienType`]: '',
			[`mortgage${lastIndex}MonthlyPayment`]: 0,
			[`mortgage${lastIndex}LoanAmount`]: 0,
			[`mortgage${lastIndex}CreditLimit`]: 0,
		};
		const newData = { ...localData, ...resetFields };
		setLocalData(newData);
		debouncedUpdate(pageID, newData);
		setNumMortgageLoans(prev => Math.max(prev - 1, 1));
	};

	// Handle rental income checkbox
	const handleRentalIncome = (e) => {
		const isChecked = !e.target.checked;
		const resetFields = {};

		if (!isChecked) {
			resetFields.expectedMonthlyRentalIncome = 0;
			resetFields.expectedNetMonthlyRentalIncome = 0;
		}

		const newData = {
			...localData,
			hasRentalIncome: isChecked,
			...resetFields
		};
		setLocalData(newData);
		debouncedUpdate(pageID, newData);
	};

	// Handle gifts or grants checkbox
	const handleGiftsOrGrants = (e) => {
		const isChecked = !e.target.checked;
		const resetFields = {};

		if (!isChecked) {
			for (let i = 1; i <= 2; i++) {
				resetFields[`gift${i}AssetType`] = '';
				resetFields[`gift${i}Deposited`] = '';
				resetFields[`gift${i}Source`] = '';
				resetFields[`gift${i}CashValue`] = 0;
			}
			setNumGifts(1);
		}

		const newData = {
			...localData,
			hasGiftsOrGrants: isChecked,
			...resetFields
		};
		setLocalData(newData);
		debouncedUpdate(pageID, newData);
	};

	const handleRemoveGift = () => {
		const lastIndex = numGifts;
		const resetFields = {
			[`gift${lastIndex}AssetType`]: '',
			[`gift${lastIndex}Deposited`]: '',
			[`gift${lastIndex}Source`]: '',
			[`gift${lastIndex}CashValue`]: 0,
		};
		const newData = { ...localData, ...resetFields };
		setLocalData(newData);
		debouncedUpdate(pageID, newData);
		setNumGifts(prev => Math.max(prev - 1, 1));
	};

	return (
		<div className={styles.formPage}>
			<div className={[styles.formTitle, 'relative'].join(' ')}>
				<h2>Loan and Property Information</h2>

				<div className=' flex flex-row gap-2'>
					<SaveButton />
					<button className='actionButton' onClick={() => { markPageCompleted(pageID); moveToNextPage() }}>
					Mark as Complete
				</button>
				</div>
			</div>
			<p>This section asks about the loan's purpose and the property you want to purchase or refinance.</p>
			{/* 4a. Loan and Property Information */}
			<div className={styles.formTitle}>
				<h3>Loan and Property Information</h3>
			</div>

			{/* Loan Amount and Purpose */}
			<div className={styles.formRow}>
				<div className={[styles.formGroup, styles.col3].join(' ')}>
					<label htmlFor="loanAmount">Loan Amount $</label>
					<input
						type="text"
						name="loanAmount"
						placeholder="Loan Amount"
						value={formatCurrency(localData.loanAmount)}
						onChange={handleInputChange}
					/>
				</div>
				<div className={[styles.formGroup, styles.col9].join(' ')}>
					<label>Loan Purpose</label>
					<div className={styles.radioGroup}>
						<label className={styles.radioOption}>
							<input
								type="radio"
								name="loanPurpose"
								value="Purchase"
								checked={localData.loanPurpose === 'Purchase'}
								onChange={handleInputChange}
							/>
							Purchase
						</label>
						<label className={styles.radioOption}>
							<input
								type="radio"
								name="loanPurpose"
								value="Refinance"
								checked={localData.loanPurpose === 'Refinance'}
								onChange={handleInputChange}
							/>
							Refinance
						</label>
						<label className={styles.radioOption}>
							<input
								type="radio"
								name="loanPurpose"
								value="Other"
								checked={localData.loanPurpose === 'Other'}
								onChange={handleInputChange}
							/>
							Other (specify)
						</label>
						{localData.loanPurpose === 'Other' && (
							<input
								type="text"
								name="loanPurposeOther"
								placeholder="Specify other purpose"
								value={localData.loanPurposeOther || ''}
								onChange={handleInputChange}
							/>
						)}
					</div>
				</div>
			</div>

			{/* Property Address */}
			{localData.loanPurpose !== 'Purchase' && (
				<>
					<div className={styles.formRow}>
						<div className={[styles.formGroup, styles.col8].join(' ')}>
							<label htmlFor="propertyStreet">Property Address - Street</label>
							<input
								type="text"
								name="propertyStreet"
								placeholder="Street Address"
								value={localData.propertyStreet || ''}
								onChange={handleInputChange}
							/>
						</div>
						<div className={[styles.formGroup, styles.col4].join(' ')}>
							<label htmlFor="propertyCity">City</label>
							<input
								type="text"
								name="propertyCity"
								placeholder="City"
								value={localData.propertyCity || ''}
								onChange={handleInputChange}
							/>
						</div>
					</div>
					<div className={styles.formRow}>
						<div className={[styles.formGroup, styles.col3].join(' ')}>
							<label htmlFor="propertyState">State</label>
							<input
								type="text"
								name="propertyState"
								placeholder="State"
								value={localData.propertyState || ''}
								onChange={handleInputChange}
							/>
						</div>
						<div className={[styles.formGroup, styles.col3].join(' ')}>
							<label htmlFor="propertyZip">ZIP</label>
							<input
								type="text"
								name="propertyZip"
								placeholder="ZIP"
								value={localData.propertyZip || ''}
								onChange={handleInputChange}
							/>
						</div>
						<div className={[styles.formGroup, styles.col3].join(' ')}>
							<label htmlFor="propertyUnitNumber">Unit #</label>
							<input
								type="text"
								name="propertyUnitNumber"
								placeholder="Unit #"
								value={localData.propertyUnitNumber || ''}
								onChange={handleInputChange}
							/>
						</div>
						<div className={[styles.formGroup, styles.col3].join(' ')}>
							<label htmlFor="propertyCounty">County</label>
							<input
								type="text"
								name="propertyCounty"
								placeholder="County"
								value={localData.propertyCounty || ''}
								onChange={handleInputChange}
							/>
						</div>
					</div>
				</>
			)}

			{/* Number of Units and Property Value */}
			<div className={styles.formRow}>
				<div className={[styles.formGroup, styles.col3].join(' ')}>
					<label htmlFor="numberOfUnits">Number of Units</label>
					<input
						type="number"
						name="numberOfUnits"
						placeholder="1"
						value={localData.numberOfUnits || ''}
						onChange={handleInputChange}
					/>
				</div>
				<div className={[styles.formGroup, styles.col3].join(' ')}>
					<label htmlFor="propertyValue">Property Value $</label>
					<input
						type="text"
						name="propertyValue"
						placeholder="Property Value"
						value={formatCurrency(localData.propertyValue)}
						onChange={handleInputChange}
					/>
				</div>
			</div>

			{/* Occupancy */}
			<div className={styles.formRow}>
				<div className={[styles.formGroup, styles.col12].join(' ')}>
					<label>Occupancy</label>
					<div className={styles.radioGroup}>
						<label className={styles.radioOption}>
							<input
								type="radio"
								name="occupancy"
								value="Primary Residence"
								checked={localData.occupancy === 'Primary Residence'}
								onChange={handleInputChange}
							/>
							Primary Residence
						</label>
						<label className={styles.radioOption}>
							<input
								type="radio"
								name="occupancy"
								value="Second Home"
								checked={localData.occupancy === 'Second Home'}
								onChange={handleInputChange}
							/>
							Second Home
						</label>
						<label className={styles.radioOption}>
							<input
								type="radio"
								name="occupancy"
								value="Investment Property"
								checked={localData.occupancy === 'Investment Property'}
								onChange={handleInputChange}
							/>
							Investment Property
						</label>
					</div>
				</div>
			</div>

			{/* Mixed-Use Property and Manufactured Home */}
			<div className={styles.formRow}>
				<div className={[styles.formGroup, styles.col12].join(' ')}>
					<label>1. Mixed-Use Property. If you will occupy the property, will you set aside space within the property to operate your own business? (e.g., daycare facility, medical office, beauty/barber shop)</label>
					<div className={styles.radioGroup}>
						<label className={styles.radioOption}>
							<input
								type="radio"
								name="mixedUseProperty"
								value="NO"
								checked={localData.mixedUseProperty === 'NO'}
								onChange={handleInputChange}
							/>
							NO
						</label>
						<label className={styles.radioOption}>
							<input
								type="radio"
								name="mixedUseProperty"
								value="YES"
								checked={localData.mixedUseProperty === 'YES'}
								onChange={handleInputChange}
							/>
							YES
						</label>
					</div>
				</div>
			</div>

			<div className={styles.formRow}>
				<div className={[styles.formGroup, styles.col12].join(' ')}>
					<label>2. Manufactured Home. Is the property a manufactured home? (e.g., a factory built dwelling built on a permanent chassis)</label>
					<div className={styles.radioGroup}>
						<label className={styles.radioOption}>
							<input
								type="radio"
								name="manufacturedHome"
								value="NO"
								checked={localData.manufacturedHome === 'NO'}
								onChange={handleInputChange}
							/>
							NO
						</label>
						<label className={styles.radioOption}>
							<input
								type="radio"
								name="manufacturedHome"
								value="YES"
								checked={localData.manufacturedHome === 'YES'}
								onChange={handleInputChange}
							/>
							YES
						</label>
					</div>
				</div>
			</div>

			{/* 4b. Other New Mortgage Loans */}
			<div className={styles.formTitle}>
				<h3>4b. Other New Mortgage Loans on the Property You are Buying or Refinancing</h3>
				<div className={styles.formTitleSubText}>
					<input
						type="checkbox"
						id="hasOtherMortgageLoans"
						name="hasOtherMortgageLoans"
						checked={!localData.hasOtherMortgageLoans}
						onChange={handleOtherMortgageLoans}
					/>
					<label htmlFor="hasOtherMortgageLoans">Does not apply</label>
				</div>
			</div>

			{localData.hasOtherMortgageLoans && (
				<>
					{Array.from({ length: numMortgageLoans }).map((_, index) => {
						const mortgageIndex = index + 1;
						return (
							<div key={mortgageIndex}>
								<div className={styles.formRow}>
									<div className={[styles.formGroup, styles.col4].join(' ')}>
										<label htmlFor={`mortgage${mortgageIndex}CreditorName`}>Creditor Name</label>
										<input
											type="text"
											name={`mortgage${mortgageIndex}CreditorName`}
											placeholder="Creditor Name"
											value={localData[`mortgage${mortgageIndex}CreditorName`] || ''}
											onChange={handleInputChange}
										/>
									</div>
									<div className={[styles.formGroup, styles.col4].join(' ')}>
										<label htmlFor={`mortgage${mortgageIndex}LienType`}>Lien Type</label>
										<LienTypeDropdown
											name={`mortgage${mortgageIndex}LienType`}
											value={localData[`mortgage${mortgageIndex}LienType`] || ''}
											handleInputChange={handleInputChange}
										/>
									</div>
									<div className={[styles.formGroup, styles.col4].join(' ')}>
										<label htmlFor={`mortgage${mortgageIndex}MonthlyPayment`}>Monthly Payment $</label>
										<input
											type="text"
											name={`mortgage${mortgageIndex}MonthlyPayment`}
											placeholder="$0.00"
											value={formatCurrency(localData[`mortgage${mortgageIndex}MonthlyPayment`])}
											onChange={handleInputChange}
										/>
									</div>
								</div>
								<div className={styles.formRow}>
									<div className={[styles.formGroup, styles.col6].join(' ')}>
										<label htmlFor={`mortgage${mortgageIndex}LoanAmount`}>Loan Amount/ Amount to be Drawn $</label>
										<input
											type="text"
											name={`mortgage${mortgageIndex}LoanAmount`}
											placeholder="$0.00"
											value={formatCurrency(localData[`mortgage${mortgageIndex}LoanAmount`])}
											onChange={handleInputChange}
										/>
									</div>
									<div className={[styles.formGroup, styles.col6].join(' ')}>
										<label htmlFor={`mortgage${mortgageIndex}CreditLimit`}>Credit Limit (if applicable) $</label>
										<input
											type="text"
											name={`mortgage${mortgageIndex}CreditLimit`}
											placeholder="$0.00"
											value={formatCurrency(localData[`mortgage${mortgageIndex}CreditLimit`])}
											onChange={handleInputChange}
										/>
									</div>
								</div>
							</div>
						);
					})}
					<div className={styles.formRow}>
						<div className={styles.col12}>
							{numMortgageLoans < 2 && (
								<button
									onClick={() => setNumMortgageLoans(prev => Math.min(prev + 1, 2))}
									className='actionButton'
								>
									Add Mortgage Loan
								</button>
							)}
							{numMortgageLoans > 1 && (
								<button
									onClick={handleRemoveMortgageLoan}
									className='actionButton'
								>
									Remove Mortgage Loan
								</button>
							)}
						</div>
					</div>
				</>
			)}

			{/* 4c. Rental Income (Purchase Only) */}
			<div className={styles.formTitle}>
				<h3>4c. Rental Income on the Property You Want to Purchase</h3>
				<p style={{ fontSize: '14px', fontStyle: 'italic' }}>For Purchase Only</p>
				<div className={styles.formTitleSubText}>
					<input
						type="checkbox"
						id="hasRentalIncome"
						name="hasRentalIncome"
						checked={!localData.hasRentalIncome}
						onChange={handleRentalIncome}
					/>
					<label htmlFor="hasRentalIncome">Does not apply</label>
				</div>
			</div>
			<p>Complete if the property is a 2-4 Unit Primary Residence or an Investment Property</p>

			{localData.hasRentalIncome && (
				<div className={styles.formRow}>
					<div className={[styles.formGroup, styles.col6].join(' ')}>
						<label htmlFor="expectedMonthlyRentalIncome">Expected Monthly Rental Income</label>
						<input
							type="text"
							name="expectedMonthlyRentalIncome"
							placeholder="$0.00"
							value={formatCurrency(localData.expectedMonthlyRentalIncome)}
							onChange={handleInputChange}
						/>
					</div>
					<div className={[styles.formGroup, styles.col6].join(' ')}>
						<label htmlFor="expectedNetMonthlyRentalIncome">For LENDER to calculate: Expected Net Monthly Rental Income</label>
						<input
							type="text"
							name="expectedNetMonthlyRentalIncome"
							placeholder="$0.00"
							value={formatCurrency(localData.expectedNetMonthlyRentalIncome)}
							onChange={handleInputChange}
						/>
					</div>
				</div>
			)}

			{/* 4d. Gifts or Grants */}
			<div className={styles.formTitle}>
				<h3>4d. Gifts or Grants You Have Been Given or Will Receive for this Loan</h3>
				<div className={styles.formTitleSubText}>
					<input
						type="checkbox"
						id="hasGiftsOrGrants"
						name="hasGiftsOrGrants"
						checked={!localData.hasGiftsOrGrants}
						onChange={handleGiftsOrGrants}
					/>
					<label htmlFor="hasGiftsOrGrants">Does not apply</label>
				</div>
			</div>
			<p>Include all gifts and grants below. Under Source, choose from the sources listed here:</p>
			<p style={{ fontSize: '12px' }}>• Community Nonprofit • Employer • Federal Agency • Local Agency • Relative • Religious Nonprofit • State Agency • Unmarried Partner • Lender • Other</p>

			{localData.hasGiftsOrGrants && (
				<>
					{Array.from({ length: numGifts }).map((_, index) => {
						const giftIndex = index + 1;
						return (
							<div key={giftIndex}>
								<div className={styles.formRow}>
									<div className={[styles.formGroup, styles.col4].join(' ')}>
										<label htmlFor={`gift${giftIndex}AssetType`}>Asset Type: Cash Gift, Gift of Equity, Grant</label>
										<AssetTypeDropdown
											name={`gift${giftIndex}AssetType`}
											value={localData[`gift${giftIndex}AssetType`] || ''}
											handleInputChange={handleInputChange}
										/>
									</div>
									<div className={[styles.formGroup, styles.col4].join(' ')}>
										<label>Deposited/Not Deposited</label>
										<div className={styles.radioGroup}>
											<label className={styles.radioOption}>
												<input
													type="radio"
													name={`gift${giftIndex}Deposited`}
													value="Deposited"
													checked={localData[`gift${giftIndex}Deposited`] === 'Deposited'}
													onChange={handleInputChange}
												/>
												Deposited
											</label>
											<label className={styles.radioOption}>
												<input
													type="radio"
													name={`gift${giftIndex}Deposited`}
													value="Not Deposited"
													checked={localData[`gift${giftIndex}Deposited`] === 'Not Deposited'}
													onChange={handleInputChange}
												/>
												Not Deposited
											</label>
										</div>
									</div>
									<div className={[styles.formGroup, styles.col4].join(' ')}>
										<label htmlFor={`gift${giftIndex}Source`}>Source - use list above</label>
										<SourceDropdown
											name={`gift${giftIndex}Source`}
											value={localData[`gift${giftIndex}Source`] || ''}
											handleInputChange={handleInputChange}
										/>
									</div>
								</div>
								<div className={styles.formRow}>
									<div className={[styles.formGroup, styles.col3].join(' ')}>
										<label htmlFor={`gift${giftIndex}CashValue`}>Cash or Market Value $</label>
										<input
											type="text"
											name={`gift${giftIndex}CashValue`}
											placeholder="$0.00"
											value={formatCurrency(localData[`gift${giftIndex}CashValue`])}
											onChange={handleInputChange}
										/>
									</div>
								</div>
							</div>
						);
					})}
					<div className={styles.formRow}>
						<div className={styles.col12}>
							{numGifts < 2 && (
								<button
									onClick={() => setNumGifts(prev => Math.min(prev + 1, 2))}
									className='actionButton'
								>
									Add Gift/Grant
								</button>
							)}
							{numGifts > 1 && (
								<button
									onClick={handleRemoveGift}
									className='actionButton'
								>
									Remove Gift/Grant
								</button>
							)}
						</div>
					</div>
				</>
			)}

			<NextBackButtons />
		</div>
	);
};

export default LoanPropertyInfo;