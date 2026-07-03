import { useState } from 'react';
import styles from '@/styles/1003.module.css';
import incomeStyles from '@/styles/Income.module.css';
import useCurrencyFormat from '@/hooks/useCurrencyFormat';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faTrash, faPlus } from '@fortawesome/free-solid-svg-icons';
import OtherIncomeDropdown from './OtherIncomeDropdown';

const OtherIncomeSection = ({ incomeDetails }) => {

	const { formatCurrency, parseCurrency } = useCurrencyFormat();
	// Initialize state with a blank row at the end
	const initializeWithBlankRow = (incomeDetails) => {
		const blankRow = {
			income_type: '',
			income_description: '',
			monthly_amount: '0.00',
			is_continuing: true,
			source_name: ''
		};

		// If empty or no income details, return array with one blank row
		if (!incomeDetails || incomeDetails.length === 0) {
			return [blankRow];
		}

		// If has existing data, add blank row at the end
		return [...incomeDetails, blankRow];
	};

	const [localOtherIncomeSources, setLocalOtherIncomeSources] = useState(() =>
		initializeWithBlankRow(incomeDetails)
	);

	const handleInputChange = (e, index) => {
		const { name, value } = e.target;
		const newSources = [...localOtherIncomeSources];

		// Parse field name to get the actual field
		const fieldName = name.includes('income_type') ? 'income_type' :
			name.includes('monthly_amount') ? 'monthly_amount' :
				name.includes('income_description') ? 'income_description' :
					name.includes('source_name') ? 'source_name' :
						name.includes('is_continuing') ? 'is_continuing' : null;

		if (fieldName) {
			// Ensure the array has enough elements
			while (newSources.length <= index) {
				newSources.push({
					income_type: '',
					income_description: '',
					monthly_amount: '0.00',
					is_continuing: true,
					source_name: ''
				});
			}

			// Update the specific field
			if (fieldName === 'monthly_amount') {
				newSources[index][fieldName] = parseCurrency(value);
			} else if (fieldName === 'is_continuing') {
				newSources[index][fieldName] = e.target.checked;
			} else {
				newSources[index][fieldName] = value;
			}

			// If user is editing the last row and it's not empty anymore, add a new blank row
			const isLastRow = index === newSources.length - 1;
			const isRowNotEmpty = newSources[index].income_type ||
				newSources[index].income_description ||
				newSources[index].source_name ||
				parseFloat(newSources[index].monthly_amount) > 0;

			if (isLastRow && isRowNotEmpty) {
				newSources.push({
					income_type: '',
					income_description: '',
					monthly_amount: '0.00',
					is_continuing: true,
					source_name: ''
				});
			}

			setLocalOtherIncomeSources(newSources);
		}
	};

	const handleAddOtherIncomeSource = () => {
		const newSource = {
			income_type: '',
			income_description: '',
			monthly_amount: '0.00',
			is_continuing: true,
			source_name: ''
		};
		const newSources = [...localOtherIncomeSources, newSource];
		setLocalOtherIncomeSources(newSources);
	};

	const handleRemoveOtherIncomeSource = (index) => {
		const newSources = localOtherIncomeSources.filter((_, idx) => idx !== index);
		setLocalOtherIncomeSources(newSources);
	};

	const totalOtherIncome = localOtherIncomeSources.reduce((total, source) => {
		return total + (parseFloat(source.monthly_amount) || 0);
	}, 0);

	return (
		<div className={incomeStyles.otherIncomeSection}>
			<div className={styles.formTitle}>
				<h4>Other Income Sources</h4>
			</div>

			<p className={incomeStyles.otherIncomeNote}>
				<strong>Note:</strong> Reveal alimony, child support, separate maintenance,
				or other income ONLY IF you want it considered in determining your qualification
				for this loan.
			</p>

			{localOtherIncomeSources.map((incomeSource, index) => (
				<div key={incomeSource.id || index} className={incomeStyles.otherIncomeRow}>
					<div className={styles.formGroup}>
						<label htmlFor={`otherIncome_income_type_${incomeSource.id || index}`}>
							Income Type {index + 1}
						</label>
						<OtherIncomeDropdown
							name={`otherIncome_income_type_${incomeSource.id || index}`}
							value={incomeSource.income_type || ''}
							handleInputChange={(e) => handleInputChange(e, index)}
						/>
					</div>

					<div className={styles.formGroup}>
						<label htmlFor={`otherIncome_income_description_${incomeSource.id || index}`}>
							Description
						</label>
						<input
							type="text"
							id={`otherIncome_income_description_${incomeSource.id || index}`}
							name={`otherIncome_income_description_${incomeSource.id || index}`}
							placeholder="Income Description"
							value={incomeSource.income_description || ''}
							onChange={(e) => handleInputChange(e, index)}
						/>
					</div>

					<div className={styles.formGroup}>
						<label htmlFor={`otherIncome_monthly_amount_${incomeSource.id || index}`}>
							Monthly Amount
						</label>
						<input
							type="text"
							id={`otherIncome_monthly_amount_${incomeSource.id || index}`}
							name={`otherIncome_monthly_amount_${incomeSource.id || index}`}
							placeholder="Monthly Amount"
							value={formatCurrency(incomeSource.monthly_amount || 0)}
							onChange={(e) => handleInputChange(e, index)}
							style={{ width: '200px' }}
						/>
					</div>

					<div className={styles.formGroup}>
						<label htmlFor={`otherIncome_source_name_${incomeSource.id || index}`}>
							Source Name
						</label>
						<input
							type="text"
							id={`otherIncome_source_name_${incomeSource.id || index}`}
							name={`otherIncome_source_name_${incomeSource.id || index}`}
							placeholder="Source Name"
							value={incomeSource.source_name || ''}
							onChange={(e) => handleInputChange(e, index)}
						/>
					</div>

					<div className={styles.formGroup}>

						<label htmlFor={`otherIncome_is_continuing_${incomeSource.id || index}`}>
							Will continue for next 3 years
						</label>
						<input
							type="checkbox"
							id={`otherIncome_is_continuing_${incomeSource.id || index}`}
							name={`otherIncome_is_continuing_${incomeSource.id || index}`}
							checked={incomeSource.is_continuing !== false}
							onChange={(e) => handleInputChange(e, index)}
						/>
					</div>

					<button
						type="button"
						className={incomeStyles.removeButton}
						onClick={() => handleRemoveOtherIncomeSource(index)}
						title="Remove this income source"
					>
						<FontAwesomeIcon icon={faTrash} />
					</button>
					{index === localOtherIncomeSources.length - 1 && (
						<button
							type="button"
							className={incomeStyles.addButton}
							onClick={handleAddOtherIncomeSource}
							title="Add Other Income Source"
						>
							<FontAwesomeIcon
								style={{ width: '16px', height: '16px' }}
								icon={faPlus}
								title="Add Other Income Source"
							/>
						</button>
					)}
				</div>
			))}
			<div className={styles.formTitle}>
				<h4>
					Total Monthly Other Income: {formatCurrency(totalOtherIncome)}
				</h4>
			</div>

		</div>
	)
}

export default OtherIncomeSection