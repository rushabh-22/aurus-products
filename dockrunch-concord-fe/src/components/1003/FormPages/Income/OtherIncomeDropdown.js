const OtherIncomeDropdown = ({ name, value, handleInputChange }) => {
	return (
		<select
			id={name}
			name={name}
			value={value}
			onChange={handleInputChange}
			style={{ width: '200px' }}
		>
			<option value="">Select Source</option>
			<option value="alimony">Alimony</option>
			<option value="automobile_allowance">Automobile Allowance</option>
			<option value="boarder_income">Boarder Income</option>
			<option value="capital_gains">Capital Gains</option>
			<option value="child_support">Child Support</option>
			<option value="disability">Disability</option>
			<option value="foster_care">Foster Care</option>
			<option value="housing_parsonage">Housing or Parsonage</option>
			<option value="interest_dividends">Interest and Dividends</option>
			<option value="mortgage_credit_certificate">Mortgage Credit Certificate</option>
			<option value="mortgage_differential_payments">Mortgage Differential Payments</option>
			<option value="notes_receivable">Notes Receivable</option>
			<option value="public_assistance">Public Assistance</option>
			<option value="retirement">Retirement (e.g., Pension, IRA)</option>
			<option value="royalty_payments">Royalty Payments</option>
			<option value="separate_maintenance">Separate Maintenance</option>
			<option value="social_security">Social Security</option>
			<option value="trust">Trust</option>
			<option value="unemployment_benefits">Unemployment Benefits</option>
			<option value="va_compensation">VA Compensation</option>
			<option value="other">Other</option>
		</select>
	);
};

export default OtherIncomeDropdown