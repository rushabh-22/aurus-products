import styles from '@/styles/dashboard.module.css';
import { useAuth } from '@/context/AuthContext';
import { inter } from '@/utils/fonts';
import DraggableModal from '@/components/shared/DraggableModal';
import use1003toPDF from '@/hooks/use1003toPDF';
import { useState } from 'react';
import { toast } from 'react-toastify';
import {
    formatDateOnlyForDisplay,
    formatPacificDateOrDateOnly,
} from '@/utils/dates';




const PrimaryDocumentModal = ({ loan, onClose }) => {

    const { user } = useAuth();
    const generateLoanApplicationPDF = use1003toPDF();

const { all_borrowers = [] } = loan;
const [isMinimized, setIsMinimized] = useState(false);
  const [isMaximized, setIsMaximized] = useState(false);

  const handleMinimize = () => {
    setIsMinimized(prev => !prev);
  };

  const handleMaximize = () => {
    setIsMaximized(prev => !prev);
    setIsMinimized(false); // ensure not minimized when maximized
  };

const primaryBorrower = all_borrowers.find(
  borrower => borrower.role === 'primary_borrower'
);

const borrowerInfo = primaryBorrower?.borrower_info?.['borrower-info'] || {};
console.log('PrimaryDocumentModal - loan data:', borrowerInfo);

    const handleDownload = () => {
        try {
            const updatedLoan = {
      ...loan,
        'borrower-info': borrowerInfo, // 🔥 override here
    };
    console.log('Generating PDF for loan:', updatedLoan);
            generateLoanApplicationPDF(updatedLoan);
        } catch (error) {
            console.error('Error generating PDF:', error);
            toast.error('There was an error generating the PDF. Please try again.');
        }
    };

    if (!loan) {
        return null;
    }

    const {
        income = {},
        'real-estate': realEstate = {},
        declarations = {},
        demographics = {},
        // 'borrower-info': borrowerInfo = {},
        'loan-property': loanProperty = {},
        'assets-liabilities': assetsLiabilities = {},
    } = loan?.form_data;

    const incomes = loan?.form_data?.income?.incomes || [];
    console.log('Incomes data:', incomes);

    const getEmploymentByType = (employmentDetails = [], type) =>
  employmentDetails.find(e => e.employment_type === type);


    const formatCurrency = (amount) => {
        if (typeof amount !== 'number') {
            return amount;
        }
        return new Intl.NumberFormat('en-US', {
            style: 'currency',
            currency: 'USD',
        }).format(amount);
    };

    const formatDate = (dateString) => {
        return formatDateOnlyForDisplay(dateString);
    };

    const monthlyIncome = (annual) => {
        if (typeof annual !== 'number' || annual === 0) return 0;
        return annual / 12;
    };

    const primaryIncome = income.incomes.find(
  i => i.identity_role === 'primary_borrower'
);

const employment = primaryIncome?.employment_details?.[0];

const toNumber = (val) => Number(val ?? 0);

const baseIncome = toNumber(employment?.base_salary);
const overtime = toNumber(employment?.overtime);
const bonus = toNumber(employment?.bonus);
const commission = toNumber(employment?.commission);
const otherIncome = toNumber(employment?.other_income);

const totalMonthlyIncome =
  baseIncome + overtime + bonus + commission + otherIncome;

const borrowers = loan?.form_data?.income?.incomes || [];

// const toNumber = v => Number(v ?? 0);

const getBorrowerName = b => {
  const info = b?.borrower_info?.['borrower-info'];
  if (!info) return 'Borrower';

  return `${info.first_name || ''} ${info.last_name || ''}`.trim();
};

// const getMonthlyIncomeByBorrower = borrower => {
//   const employment = borrower?.employment_details?.[0] || {};

//   const base = toNumber(employment.base_salary) / 12;
//   const overtime = toNumber(employment.overtime);
//   const bonus = toNumber(employment.bonus);
//   const commission = toNumber(employment.commission);
//   const other = toNumber(employment.other_income);

//   const rental = toNumber(
//     borrower?.real_estate?.property1NetMonthlyRentalIncome
//   );

//   const dividends = toNumber(borrower?.dividends_interest);

//   return {
//     base,
//     overtime,
//     bonus,
//     commission,
//     other,
//     rental,
//     dividends,
//     total:
//       base +
//       overtime +
//       bonus +
//       commission +
//       other +
//       rental +
//       dividends,
//   };
// };

// const borrowerIncomes = borrowers.map(b => ({
//   role: b.identity_role,
//   name: getBorrowerName(b),
//   income: getMonthlyIncomeByBorrower(b),
// }));
// const renderRow = key =>
//   borrowerIncomes
//     .map(
//       b => `${b.name}: ${formatCurrency(b.income[key])}`
//     )
//     .join(' / ');


    // const totalMonthlyIncome = monthlyIncome(income.currentBaseSalary) + income.currentOvertime + income.currentBonus + income.currentCommission + income.currentOtherIncome;
    
    
    
    const totalLiabilities = (assetsLiabilities.liabilities && assetsLiabilities.liability1Balance || 0) +
        (assetsLiabilities.liabilities && assetsLiabilities.liability2Balance || 0) +
        (assetsLiabilities.liabilities && assetsLiabilities.liability3Balance || 0) +
        (assetsLiabilities.liabilities && assetsLiabilities.liability4Balance || 0) +
        (assetsLiabilities.liabilities && assetsLiabilities.liability5Balance || 0);
    const totalAssets = (assetsLiabilities.bankAccounts?.reduce((sum, acc) => sum + acc.value, 0) || 0) +
        (assetsLiabilities.otherAssets && assetsLiabilities.otherAsset1Value || 0) +
        (assetsLiabilities.otherAssets && assetsLiabilities.otherAsset2Value || 0) +
        (assetsLiabilities.otherAssets && assetsLiabilities.otherAsset3Value || 0) +
        (assetsLiabilities.otherAssets && assetsLiabilities.otherAsset4Value || 0);

    return (
        <DraggableModal
            title={`1003 Application - ${borrowerInfo.fullName || ''}`}
      onClose={onClose}
      initialSize={{ width: 900, height: 600, overflow: 'scroll' }}
      isMinimized={isMinimized}
      isMaximized={isMaximized}
      handleMinimize={handleMinimize}
      handleMaximize={handleMaximize}
      className={inter.className}
        >
            <div className={styles.floatingContent}>
                <button className='actionButton' onClick={handleDownload}>
                    Download PDF
                </button>
                <div className={styles.formSection}>
                    <h3 className={styles.formSectionTitle}>I. Borrower Information</h3>
                    <h4 className={styles.formSubSectionTitle}>Borrower</h4>
                    <div className={styles.formRow}>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Borrower's Name</label>
                            <div className={styles.formValue}>{borrowerInfo.fullName}</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Social Security Number</label>
                            <div className={styles.formValue}>{borrowerInfo.ssn || 'XXX-XX-XXXX'}</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Home Phone</label>
                            <div className={styles.formValue}>{borrowerInfo.homePhone}</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Date of Birth</label>
                            <div className={styles.formValue}>{formatDate(borrowerInfo.dob)}</div>
                        </div>
                        {/* <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Years of School</label>
                            <div className={styles.formValue}>N/A</div>
                        </div> */}
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Marital Status</label>
                            <div className={styles.formValue}>{borrowerInfo.maritalStatus}</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Dependents (not listed by Co-Borrower)</label>
                            <div className={styles.formValue}>{borrowerInfo.dependentAges?.length || 0}</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Ages</label>
                            <div className={styles.formValue}>{borrowerInfo.dependentAges?.join(', ') || 'N/A'}</div>
                        </div>
                    </div>
                    <h4 className={styles.formSubSectionTitle}>Present Address</h4>
                    <div className={styles.formRow}>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Street</label>
                            <div className={styles.formValue}>{borrowerInfo.address}</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>City</label>
                            <div className={styles.formValue}>{borrowerInfo.city}</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>State</label>
                            <div className={styles.formValue}>{borrowerInfo.state}</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>ZIP</label>
                            <div className={styles.formValue}>{borrowerInfo.zip}</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Own or Rent</label>
                            <div className={styles.formValue}>{borrowerInfo.housingStatus}</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>No. Years</label>
                            <div className={styles.formValue}>{borrowerInfo.yearsAtAddress}</div>
                        </div>
                    </div>
                    {borrowerInfo.formerAddresses?.map((addr, index) => (
                        <div key={index}>
                            <h4 className={styles.formSubSectionTitle}>Former Address {index + 1}</h4>
                            <div className={styles.formRow}>
                                <div className={styles.formGroup}>
                                    <label className={styles.formLabel}>Street</label>
                                    <div className={styles.formValue}>{addr.address}</div>
                                </div>
                                <div className={styles.formGroup}>
                                    <label className={styles.formLabel}>City</label>
                                    <div className={styles.formValue}>{addr.city}</div>
                                </div>
                                <div className={styles.formGroup}>
                                    <label className={styles.formLabel}>State</label>
                                    <div className={styles.formValue}>{addr.state}</div>
                                </div>
                                <div className={styles.formGroup}>
                                    <label className={styles.formLabel}>ZIP</label>
                                    <div className={styles.formValue}>{addr.zip}</div>
                                </div>
                                <div className={styles.formGroup}>
                                    <label className={styles.formLabel}>Own or Rent</label>
                                    <div className={styles.formValue}>{addr.housingStatus}</div>
                                </div>
                                <div className={styles.formGroup}>
                                    <label className={styles.formLabel}>No. Years</label>
                                    <div className={styles.formValue}>{addr.yearsAtAddress}</div>
                                </div>
                            </div>
                        </div>
                    ))}
                    {borrowerInfo.coBorrowerNames?.map((name, index) => (
                        <div key={index}>
                            <h4 className={styles.formSubSectionTitle}>Co-Borrower</h4>
                            <div className={styles.formRow}>
                                <div className={styles.formGroup}>
                                    <label className={styles.formLabel}>Co-Borrower's Name</label>
                                    <div className={styles.formValue}>{name}</div>
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
                <div className={styles.formSection}>
                    <h3 className={styles.formSectionTitle}>II. Type of Mortgage and Terms of Loan</h3>
                    <div className={styles.formRow}>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Mortgage Type</label>
                            <div className={styles.formValue}>{loanProperty.mortgage1LienType}</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Agency Case Number</label>
                            <div className={styles.formValue}>N/A</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Lender Case Number</label>
                            <div className={styles.formValue}>N/A</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Loan Amount</label>
                            <div className={styles.formValue}>{formatCurrency(loanProperty.loanAmount)}</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Interest Rate</label>
                            <div className={styles.formValue}>N/A</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>No. of Months</label>
                            <div className={styles.formValue}>N/A</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Amortization Type</label>
                            <div className={styles.formValue}>N/A</div>
                        </div>
                    </div>
                </div>
                <div className={styles.formSection}>
                    <h3 className={styles.formSectionTitle}>III. Property Information and Purpose of Loan</h3>
                    <div className={styles.formRow}>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Subject Property Address</label>
                            <div className={styles.formValue}>{`${loanProperty.propertyStreet}, ${loanProperty.propertyCity}, ${loanProperty.propertyState} ${loanProperty.propertyZip}`}</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>No. of Units</label>
                            <div className={styles.formValue}>{loanProperty.numberOfUnits}</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Legal Description</label>
                            <div className={styles.formValue}>N/A</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Year Built</label>
                            <div className={styles.formValue}>N/A</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Purpose of Loan</label>
                            <div className={styles.formValue}>{loanProperty.loanPurpose}</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Property will be</label>
                            <div className={styles.formValue}>{loanProperty.occupancy}</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Construction Type</label>
                            <div className={styles.formValue}>{loanProperty.manufacturedHome ? 'Manufactured Home' : 'Existing Construction'}</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Property Type</label>
                            <div className={styles.formValue}>{declarations.propertyType}</div>
                        </div>
                    </div>
                    <h4 className={styles.formSubSectionTitle}>Complete this line if construction or construction-permanent loan</h4>
                    <div className={styles.formRow}>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Year Lot Acquired</label>
                            <div className={styles.formValue}>N/A</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Original Cost</label>
                            <div className={styles.formValue}>N/A</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Amount Existing Liens</label>
                            <div className={styles.formValue}>N/A</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Present Value of Lot</label>
                            <div className={styles.formValue}>N/A</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Cost of Improvements</label>
                            <div className={styles.formValue}>N/A</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Total Cost</label>
                            <div className={styles.formValue}>N/A</div>
                        </div>
                    </div>

                    <h4 className={styles.formSubSectionTitle}>Complete this line if this is a refinance loan</h4>
                    <div className={styles.formRow}>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Year Acquired</label>
                            <div className={styles.formValue}>N/A</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Original Cost</label>
                            <div className={styles.formValue}>N/A</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Amount Existing Liens</label>
                            <div className={styles.formValue}>N/A</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Purpose of Refinance</label>
                            <div className={styles.formValue}>N/A</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Improvements Made</label>
                            <div className={styles.formValue}>N/A</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Improvements To Be Made</label>
                            <div className={styles.formValue}>N/A</div>
                        </div>
                    </div>

                    <h4 className={styles.formSubSectionTitle}>Title will be held in what Name(s)</h4>
                    <div className={styles.formRow}>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Names on Title</label>
                            <div className={styles.formValue}>{[borrowerInfo.fullName || '', ...(borrowerInfo.coBorrowerNames || [])].filter(Boolean).join(' and ')}</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Manner in which Title will be held</label>
                            <div className={styles.formValue}>N/A</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Source of Down Payment, Settlement Charges, and/or Subordinate Financing</label>
                            <div className={styles.formValue}>
                                {loanProperty.hasGiftsOrGrants ? `Gift from ${loanProperty.gift1Source}` : 'Savings'}
                            </div>
                        </div>
                    </div>
                </div>

                {/* <!-- Section IV: Employment Information --> */}
                {/* <div className={styles.formSection}>
                    <h3 className={styles.formSectionTitle}>IV. Employment Information</h3>

                    <div className={styles.formRow}>
                        <div className={styles.formGroup} style={{ flex: '1 1 100%' }}>
                            <h4 className={styles.formSubSectionTitle}>Borrower</h4>
                        </div>
                    </div>
                    <h4 className={styles.formSubSectionTitle}>Current Employment</h4>
                    <div className={styles.formRow}>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Name & Address of Employer</label>
                            <div className={styles.formValue}>{`${income.currentEmployerName}, ${income.currentEmployerAddress}, ${income.currentEmployerCity}, ${income.currentEmployerState} ${income.currentEmployerZip}`}</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Self Employed</label>
                            <div className={styles.formValue}>{income.currentSelfEmployed ? 'Yes' : 'No'}</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Years on this job</label>
                            <div className={styles.formValue}>{income.currentYearsInPosition}</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Years employed in this line of work</label>
                            <div className={styles.formValue}>N/A</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Position/Title/Type of Business</label>
                            <div className={styles.formValue}>{income.currentPosition}</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Business Phone</label>
                            <div className={styles.formValue}>{income.currentEmployerPhone}</div>
                        </div>
                    </div>

                    <h4 className={styles.formSubSectionTitle}>Previous Employment (if at current job less than 2 years)</h4>
                    <div className={styles.formRow}>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Name & Address of Employer</label>
                            <div className={styles.formValue}>{income.add1Emplyment ? `${income.add1EmployerName}, ${income.add1EmployerAddress}, ${income.add1EmployerCity}, ${income.add1EmployerState} ${income.add1EmployerZip}` : 'N/A'}</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Self Employed</label>
                            <div className={styles.formValue}>{income.add1Emplyment ? (income.add1selfEmployed ? 'Yes' : 'No') : 'N/A'}</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Dates of Employment</label>
                            <div className={styles.formValue}>N/A</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Monthly Income</label>
                            <div className={styles.formValue}>{income.add1Emplyment ? formatCurrency(monthlyIncome(income.add1BaseSalary)) : 'N/A'}</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Position/Title/Type of Business</label>
                            <div className={styles.formValue}>{income.add1Emplyment ? income.add1Position : 'N/A'}</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Business Phone</label>
                            <div className={styles.formValue}>{income.add1Emplyment ? income.add1EmployerPhone : 'N/A'}</div>
                        </div>
                    </div>

                    <div className={styles.formRow}>
                        <div className={styles.formGroup} style={{ flex: '1 1 100%' }}>
                            <h4 className={styles.formSubSectionTitle}>Co-Borrower</h4>
                        </div>
                    </div>
                    <h4 className={styles.formSubSectionTitle}>Current Employment</h4>
                    <div className={styles.formRow}>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Name & Address of Employer</label>
                            <div className={styles.formValue}>{`${income.coBorrowerEmployerName}, ${income.coBorrowerEmployerAddress}, ${income.coBorrowerEmployerCity}, ${income.coBorrowerEmployerState} ${income.coBorrowerEmployerZip}`}</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Self Employed</label>
                            <div className={styles.formValue}>{income.coBorrowerSelfEmployed ? 'Yes' : 'No'}</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Years on this job</label>
                            <div className={styles.formValue}>{income.coBorrowerYearsInPosition}</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Years employed in this line of work</label>
                            <div className={styles.formValue}>N/A</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Position/Title/Type of Business</label>
                            <div className={styles.formValue}>{income.coBorrowerPosition}</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Business Phone</label>
                            <div className={styles.formValue}>{income.coBorrowerEmployerPhone}</div>
                        </div>
                    </div>

                    <h4 className={styles.formSubSectionTitle}>Previous Employment (if at current job less than 2 years)</h4>
                    <div className={styles.formRow}>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Name & Address of Employer</label>
                            <div className={styles.formValue}>{income.add2Emplyment ? `${income.add2EmployerName}, ${income.add2EmployerAddress}, ${income.add2EmployerCity}, ${income.add2EmployerState} ${income.add2EmployerZip}` : 'N/A'}</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Self Employed</label>
                            <div className={styles.formValue}>{income.add2Emplyment ? (income.add2selfEmployed ? 'Yes' : 'No') : 'N/A'}</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Dates of Employment</label>
                            <div className={styles.formValue}>N/A</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Monthly Income</label>
                            <div className={styles.formValue}>{income.add2Emplyment ? formatCurrency(monthlyIncome(income.add2BaseSalary)) : 'N/A'}</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Position/Title/Type of Business</label>
                            <div className={styles.formValue}>{income.add2Emplyment ? income.add2Position : 'N/A'}</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Business Phone</label>
                            <div className={styles.formValue}>{income.add2Emplyment ? income.add2EmployerPhone : 'N/A'}</div>
                        </div>
                    </div>
                </div> */}
                <div className={styles.formSection}>
  <h3 className={styles.formSectionTitle}>IV. Employment Information</h3>

  {incomes.map((income, idx) => {
    const currentEmployment = getEmploymentByType(
      income.employment_details,
      'current'
    );

    const previousEmployment = getEmploymentByType(
      income.employment_details,
      'previous'
    );

    if (!currentEmployment?.employment_applies) return null;

    return (
      <div key={income.id} className={styles.formSection}>
        <h4 className={styles.formSubSectionTitle}>
          {income.identity_role_display} — {income.identity_name}
        </h4>

        {/* ---------- Current Employment ---------- */}
        <h4 className={styles.formSubSectionTitle}>Current Employment</h4>

        <div className={styles.formRow}>
          <div className={styles.formGroup}>
            <label className={styles.formLabel}>Name & Address of Employer</label>
            <div className={styles.formValue}>
              {currentEmployment.employer_name},{'  '}<br/>
              {currentEmployment.employer_unit},{' '}
              {currentEmployment.employer_city},{' '}
              {currentEmployment.employer_state}{' '}
              {currentEmployment.employer_zip}
            </div>
          </div>

          <div className={styles.formGroup}>
            <label className={styles.formLabel}>Self Employed</label>
            <div className={styles.formValue}>
              {currentEmployment.self_employed ? 'Yes' : 'No'}
            </div>
          </div>

          <div className={styles.formGroup}>
            <label className={styles.formLabel}>Years on this job</label>
            <div className={styles.formValue}>
              {currentEmployment.years_in_position || 0}
            </div>
          </div>

          <div className={styles.formGroup}>
            <label className={styles.formLabel}>Position / Title</label>
            <div className={styles.formValue}>
              {currentEmployment.position || '—'}
            </div>
          </div>

          <div className={styles.formGroup}>
            <label className={styles.formLabel}>Business Phone</label>
            <div className={styles.formValue}>
              {currentEmployment.employer_phone || '—'}
            </div>
          </div>
        </div>

        {/* ---------- Previous Employment ---------- */}
        <h4 className={styles.formSubSectionTitle}>
          Previous Employment (if &lt; 2 years)
        </h4>

        {previousEmployment ? (
          <div className={styles.formRow}>
            <div className={styles.formGroup}>
              <label className={styles.formLabel}>Name & Address of Employer</label>
              <div className={styles.formValue}>
                {previousEmployment.employer_name},{' '}
                {previousEmployment.employer_address},{' '}
                {previousEmployment.employer_city},{' '}
                {previousEmployment.employer_state}{' '}
                {previousEmployment.employer_zip}
              </div>
            </div>

            <div className={styles.formGroup}>
              <label className={styles.formLabel}>Self Employed</label>
              <div className={styles.formValue}>
                {previousEmployment.self_employed ? 'Yes' : 'No'}
              </div>
            </div>

            <div className={styles.formGroup}>
              <label className={styles.formLabel}>Dates of Employment</label>
              <div className={styles.formValue}>
                {previousEmployment.start_date || '—'} →{' '}
                {previousEmployment.end_date || 'Present'}
              </div>
            </div>

            <div className={styles.formGroup}>
              <label className={styles.formLabel}>Monthly Income</label>
              <div className={styles.formValue}>
                {formatCurrency(
                  Number(previousEmployment.monthly_income || 0)
                )}
              </div>
            </div>

            <div className={styles.formGroup}>
              <label className={styles.formLabel}>Position / Title</label>
              <div className={styles.formValue}>
                {previousEmployment.position || '—'}
              </div>
            </div>
          </div>
        ) : (
          <div className={styles.formRow}>
            <div className={styles.formValue}>N/A</div>
          </div>
        )}
      </div>
    );
  })}
</div>


                {/* <!-- Section V: Monthly Income and Housing Expense Information --> */}
                <div className={styles.formSection}>
                    <h3 className={styles.formSectionTitle}>V. Monthly Income and Housing Expense Information</h3>

                    <h4 className={styles.formSubSectionTitle}>Gross Monthly Income</h4>
                    <div className={styles.formRow}>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Category</label>
                            <div className={styles.formValue}>Borrower / Co-Borrower / Total</div>
                        </div>
                    </div>
                    <div className={styles.formRow}>
                        {/* <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Base Empl. Income</label>
                            <div className={styles.formValue}>{formatCurrency(monthlyIncome(income.currentBaseSalary))} / N/A / {formatCurrency(monthlyIncome(income.currentBaseSalary))}</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Overtime</label>
                            <div className={styles.formValue}>{formatCurrency(incomes.currentOvertime)} / N/A / {formatCurrency(income.currentOvertime)}</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Bonuses</label>
                            <div className={styles.formValue}>{formatCurrency(income.currentBonus)} / N/A / {formatCurrency(income.currentBonus)}</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Commissions</label>
                            <div className={styles.formValue}>{formatCurrency(income.currentCommission)} / N/A / {formatCurrency(income.currentCommission)}</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Dividends/Interest</label>
                            <div className={styles.formValue}>$0.00 / N/A / $0.00</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Net Rental Income</label>
                            <div className={styles.formValue}>{formatCurrency(realEstate.property1NetMonthlyRentalIncome)} / N/A / {formatCurrency(realEstate.property1NetMonthlyRentalIncome)}</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Other Income</label>
                            <div className={styles.formValue}>{formatCurrency(income.currentOtherIncome)} / N/A / {formatCurrency(income.currentOtherIncome)}</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Total</label>
                            <div className={styles.formValue}>{formatCurrency(totalMonthlyIncome)} / N/A / {formatCurrency(totalMonthlyIncome)}</div>
                        </div> */}
                        <div className={styles.formGroup}>
  <label className={styles.formLabel}>Base Empl. Income</label>
  <div className={styles.formValue}>
    {formatCurrency(baseIncome)} / N/A / {formatCurrency(baseIncome)}
  </div>
</div>

<div className={styles.formGroup}>
  <label className={styles.formLabel}>Overtime</label>
  <div className={styles.formValue}>
    {formatCurrency(overtime)} / N/A / {formatCurrency(overtime)}
  </div>
</div>

<div className={styles.formGroup}>
  <label className={styles.formLabel}>Bonuses</label>
  <div className={styles.formValue}>
    {formatCurrency(bonus)} / N/A / {formatCurrency(bonus)}
  </div>
</div>

<div className={styles.formGroup}>
  <label className={styles.formLabel}>Commissions</label>
  <div className={styles.formValue}>
    {formatCurrency(commission)} / N/A / {formatCurrency(commission)}
  </div>
</div>

<div className={styles.formGroup}>
  <label className={styles.formLabel}>Other Income</label>
  <div className={styles.formValue}>
    {formatCurrency(otherIncome)} / N/A / {formatCurrency(otherIncome)}
  </div>
</div>

<div className={styles.formGroup}>
  <label className={styles.formLabel}>Total</label>
  <div className={styles.formValue}>
    {formatCurrency(totalMonthlyIncome)} / N/A / {formatCurrency(totalMonthlyIncome)}
  </div>
</div>

                    </div>

                    <h4 className={styles.formSubSectionTitle}>Monthly Housing Expenses</h4>
                    <div className={styles.formRow}>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Category</label>
                            <div className={styles.formValue}>Present / Proposed</div>
                        </div>
                    </div>
                    <div className={styles.formRow}>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Rent</label>
                            <div className={styles.formValue}>{formatCurrency(borrowerInfo.monthlyRent)} / $0.00</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>First Mortgage (P&I)</label>
                            <div className={styles.formValue}>$0.00 / {formatCurrency(loanProperty.mortgage1MonthlyPayment)}</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Other Financing (P&I)</label>
                            <div className={styles.formValue}>$0.00 / $0.00</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Hazard Insurance</label>
                            <div className={styles.formValue}>$0.00 / {formatCurrency(realEstate.property1MonthlyInsuranceTaxes)}</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Real Estate Taxes</label>
                            <div className={styles.formValue}>$0.00 / N/A</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Mortgage Insurance</label>
                            <div className={styles.formValue}>$0.00 / $0.00</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Homeowner Assn. Dues</label>
                            <div className={styles.formValue}>$0.00 / $0.00</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Other</label>
                            <div className={styles.formValue}>$0.00 / $0.00</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Total</label>
                            <div className={styles.formValue}>{formatCurrency(borrowerInfo.monthlyRent)} / {formatCurrency(loanProperty.mortgage1MonthlyPayment + realEstate.property1MonthlyInsuranceTaxes)}</div>
                        </div>
                    </div>
                </div>

                {/* <!-- Section VI: Assets and Liabilities --> */}
                <div className={styles.formSection}>
                    <h3 className={styles.formSectionTitle}>VI. Assets and Liabilities</h3>

                    <h4 className={styles.formSubSectionTitle}>Assets</h4>
                    <div className={styles.formRow}>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Cash deposit toward purchase</label>
                            <div className={styles.formValue}>N/A</div>
                        </div>
                    </div>

                    <h4 className={styles.formSubSectionTitle}>Checking and Savings Accounts</h4>
                    <div className={styles.formRow}>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Name of Institution</label>
                            <div className={styles.formValue}>Account Type / Account Number / Balance</div>
                        </div>
                    </div>
                    {assetsLiabilities.bankAccounts?.map((account, index) => (
                        <div className={styles.formRow} key={index}>
                            <div className={styles.formGroup}>
                                <label className={styles.formLabel}>{account.institution}</label>
                                <div className={styles.formValue}>{account.type} / {account.number} / {formatCurrency(account.value)}</div>
                            </div>
                        </div>
                    ))}

                    <h4 className={styles.formSubSectionTitle}>Stocks & Bonds</h4>
                    <div className={styles.formRow}>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Company Name</label>
                            <div className={styles.formValue}>Number & Description / Value</div>
                        </div>
                    </div>
                    <div className={styles.formRow}>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Vanguard</label>
                            <div className={styles.formValue}>Index Fund / $75,000.00</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Fidelity</label>
                            <div className={styles.formValue}>401(k) / $125,000.00</div>
                        </div>
                    </div>

                    <h4 className={styles.formSubSectionTitle}>Life Insurance</h4>
                    <div className={styles.formRow}>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Face Amount</label>
                            <div className={styles.formValue}>$500,000.00</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Net Cash Value</label>
                            <div className={styles.formValue}>$0.00</div>
                        </div>
                    </div>

                    <h4 className={styles.formSubSectionTitle}>Other Assets</h4>
                    <div className={styles.formRow}>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Automobiles Owned</label>
                            <div className={styles.formValue}>2020 Toyota RAV4 / $25,000.00</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Gift Funds</label>
                            <div className={styles.formValue}>From Parents / $30,000.00</div>
                        </div>
                    </div>

                    <h4 className={styles.formSubSectionTitle}>Total Assets</h4>
                    <div className={styles.formRow}>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Total Assets</label>
                            <div className={styles.formValue}>{formatCurrency(totalAssets)}</div>
                        </div>
                    </div>

                    <h4 className={styles.formSubSectionTitle}>Liabilities</h4>
                    <div className={styles.formRow}>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Creditor Name</label>
                            <div className={styles.formValue}>Account Number / Monthly Payment / Months Left / Unpaid Balance</div>
                        </div>
                    </div>
                    <div className={styles.formRow}>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>{assetsLiabilities.liability1Company}</label>
                            <div className={styles.formValue}>{assetsLiabilities.liability1Account} / {formatCurrency(assetsLiabilities.liability1MonthlyPayment)} / N/A / {formatCurrency(assetsLiabilities.liability1Balance)}</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>{assetsLiabilities.liability2Company}</label>
                            <div className={styles.formValue}>{assetsLiabilities.liability2Account} / {formatCurrency(assetsLiabilities.liability2MonthlyPayment)} / N/A / {formatCurrency(assetsLiabilities.liability2Balance)}</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>{assetsLiabilities.liability3Company}</label>
                            <div className={styles.formValue}>{assetsLiabilities.liability3Account} / {formatCurrency(assetsLiabilities.liability3MonthlyPayment)} / N/A / {formatCurrency(assetsLiabilities.liability3Balance)}</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>{assetsLiabilities.liability4Company}</label>
                            <div className={styles.formValue}>{assetsLiabilities.liability4Account} / {formatCurrency(assetsLiabilities.liability4MonthlyPayment)} / N/A / {formatCurrency(assetsLiabilities.liability4Balance)}</div>
                        </div>
                    </div>

                    <h4 className={styles.formSubSectionTitle}>Alimony/Child Support/Separate Maintenance Payments</h4>
                    <div className={styles.formRow}>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>To Whom Paid</label>
                            <div className={styles.formValue}>Ex-Spouse / $500.00 / N/A / N/A</div>
                        </div>
                    </div>

                    <h4 className={styles.formSubSectionTitle}>Total Liabilities</h4>
                    <div className={styles.formRow}>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Total Monthly Payments</label>
                            <div className={styles.formValue}>{formatCurrency(assetsLiabilities.liability1MonthlyPayment + assetsLiabilities.liability2MonthlyPayment + assetsLiabilities.liability3MonthlyPayment + assetsLiabilities.liability4MonthlyPayment)}</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Total Liabilities</label>
                            <div className={styles.formValue}>{formatCurrency(totalLiabilities)}</div>
                        </div>
                    </div>
                </div>

                {/* <!-- Section VII: Details of Transaction --> */}
                <div className={styles.formSection}>
                    <h3 className={styles.formSectionTitle}>VII. Details of Transaction</h3>
                    <div className={styles.formRow}>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>a. Purchase price</label>
                            <div className={styles.formValue}>{formatCurrency(loanProperty.propertyValue)}</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>b. Alterations, improvements, repairs</label>
                            <div className={styles.formValue}>$0.00</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>c. Land (if acquired separately)</label>
                            <div className={styles.formValue}>$0.00</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>d. Refinance (incl. debts to be paid off)</label>
                            <div className={styles.formValue}>$0.00</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>e. Estimated prepaid items</label>
                            <div className={styles.formValue}>$3,500.00</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>f. Estimated closing costs</label>
                            <div className={styles.formValue}>$8,000.00</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>g. PMI, MIP, Funding Fee</label>
                            <div className={styles.formValue}>$0.00</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>h. Discount (if Borrower will pay)</label>
                            <div className={styles.formValue}>$0.00</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>i. Total costs (add items a through h)</label>
                            <div className={styles.formValue}>{formatCurrency(loanProperty.propertyValue)}</div>
                        </div>
                    </div>

                    <div className={styles.formRow}>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>j. Subordinate financing</label>
                            <div className={styles.formValue}>$0.00</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>k. Borrower's closing costs paid by Seller</label>
                            <div className={styles.formValue}>$0.00</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>l. Other Credits</label>
                            <div className={styles.formValue}>$0.00</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>m. Loan amount</label>
                            <div className={styles.formValue}>{formatCurrency(loanProperty.loanAmount)}</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>n. PMI, MIP, Funding Fee financed</label>
                            <div className={styles.formValue}>$0.00</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>o. Loan amount (add m & n)</label>
                            <div className={styles.formValue}>{formatCurrency(loanProperty.loanAmount)}</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>p. Cash from/to Borrower (subtract j, k, l & o from i)</label>
                            <div className={styles.formValue}>{formatCurrency(loanProperty.propertyValue - loanProperty.loanAmount)}</div>
                        </div>
                    </div>
                </div>

                {/* <!-- Section VIII: Declarations --> */}
                <div className={styles.formSection}>
                    <h3 className={styles.formSectionTitle}>VIII. Declarations</h3>
                    <div className={styles.formRow}>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Question</label>
                            <div className={styles.formValue}>Borrower / Co-Borrower</div>
                        </div>
                    </div>
                    <div className={styles.formRow}>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>a. Are there any outstanding judgments against you?</label>
                            <div className={styles.formValue}>{declarations.outstandingJudgments} / N/A</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>b. Have you been declared bankrupt within the past 7 years?</label>
                            <div className={styles.formValue}>{declarations.declaredBankruptcy} / N/A</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>c. Have you had property foreclosed upon or given title or deed in lieu thereof in the last 7 years?</label>
                            <div className={styles.formValue}>{declarations.propertyForeclosed} / N/A</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>d. Are you a party to a lawsuit?</label>
                            <div className={styles.formValue}>{declarations.partyToLawsuit} / N/A</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>e. Have you directly or indirectly been obligated on any loan which resulted in foreclosure, transfer of title in lieu of foreclosure, or judgment?</label>
                            <div className={styles.formValue}>N/A / N/A</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>f. Are you presently delinquent or in default on any Federal debt or any other loan, mortgage, financial obligation, bond, or loan guarantee?</label>
                            <div className={styles.formValue}>{declarations.currentlyDelinquent} / N/A</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>g. Are you obligated to pay alimony, child support, or separate maintenance?</label>
                            <div className={styles.formValue}>N/A / N/A</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>h. Is any part of the down payment borrowed?</label>
                            <div className={styles.formValue}>{declarations.borrowingMoney} / N/A</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>i. Are you a co-maker or endorser on a note?</label>
                            <div className={styles.formValue}>{declarations.coSignerOrGuarantor} / N/A</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>j. Are you a U.S. citizen?</label>
                            <div className={styles.formValue}>{borrowerInfo.citizenship === 'USCitizen' ? 'Yes' : 'No'} / N/A</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>k. Are you a permanent resident alien?</label>
                            <div className={styles.formValue}>{borrowerInfo.citizenship === 'PermanentResidentAlien' ? 'Yes' : 'No'} / N/A</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>l. Do you intend to occupy the property as your primary residence?</label>
                            <div className={styles.formValue}>{declarations.occupyAsPrimaryResidence} / N/A</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>m. Have you had an ownership interest in a property in the last three years?</label>
                            <div className={styles.formValue}>{declarations.ownershipInterestInAnotherProperty} / N/A</div>
                        </div>
                    </div>
                </div>

                {/* <!-- Section IX: Acknowledgment and Agreement --> */}
                <div className={styles.formSection}>
                    <h3 className={styles.formSectionTitle}>IX. Acknowledgment and Agreement</h3>
                    <div className={styles.formRow}>
                        <div className={styles.formGroup} style={{ flex: '1 1 100%' }}>
                            <div className={styles.formValue} style={{ fontSize: '0.8rem', lineHeight: '1.4' }}>
                                Each of the undersigned specifically represents to Lender and to Lender's actual or potential agents, brokers, processors, attorneys, insurers, servicers, successors and assigns and agrees and acknowledges that: (1) the information provided in this application is true and correct as of the date set forth opposite my signature and that any intentional or negligent misrepresentation of this information contained in this application may result in civil liability, including monetary damages, to any person who may suffer any loss due to reliance upon any misrepresentation that I have made on this application, and/or in criminal penalties including, but not limited to, fine or imprisonment or both under the provisions of Title 18, United States Code, Sec. 1001, et seq.; (2) the loan requested pursuant to this application (the "Loan") will be secured by a mortgage or deed of trust on the property described in this application; (3) the property will not be used for any illegal or prohibited purpose or use; (4) all statements made in this application are made for the purpose of obtaining a residential mortgage loan; (5) the property will be occupied as indicated in this application; (6) the Lender, its servicers, successors or assigns may retain the original and/or an electronic record of this application, whether or not the Loan is approved; (7) the Lender and its agents, brokers, insurers, servicers, successors, and assigns may continuously rely on the information contained in the application, and I am obligated to amend and/or supplement the information provided in this application if any of the material facts that I have represented herein should change prior to closing of the Loan; (8) in the event that my payments on the Loan become delinquent, the Lender, its servicers, successors or assigns may, in addition to any other rights and remedies that it may have relating to such delinquency, report my name and account information to one or more consumer reporting agencies; (9) ownership of the Loan and/or administration of the Loan account may be transferred with such notice as may be required by law; (10) neither Lender nor its agents, brokers, insurers, servicers, successors or assigns has made any representation or warranty, express or implied, to me regarding the property or the condition or value of the property; and (11) my transmission of this application as an "electronic record" containing my "electronic signature," as those terms are defined in applicable federal and/or state laws (excluding audio and video recordings), or my facsimile transmission of this application containing a facsimile of my signature, shall be as effective, enforceable and valid as if a paper version of this application were delivered containing my original written signature.
                            </div>
                        </div>
                    </div>

                    <h4 className={styles.formSubSectionTitle}>Borrower's Signature</h4>
                    <div className={styles.formRow}>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Borrower's Signature</label>
                            <div className={styles.formValue}>{borrowerInfo.fullName}</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Date</label>
                            <div className={styles.formValue}>{formatPacificDateOrDateOnly(new Date(), {
                                month: '2-digit',
                                day: '2-digit',
                                year: 'numeric',
                            })}</div>
                        </div>
                    </div>

                    <h4 className={styles.formSubSectionTitle}>Co-Borrower's Signature</h4>
                    <div className={styles.formRow}>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Co-Borrower's Signature</label>
                            <div className={styles.formValue}>{(borrowerInfo.coBorrowerNames || []).join(', ')}</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Date</label>
                            <div className={styles.formValue}>{formatPacificDateOrDateOnly(new Date(), {
                                month: '2-digit',
                                day: '2-digit',
                                year: 'numeric',
                            })}</div>
                        </div>
                    </div>
                </div>

                {/* <!-- Section X: Information For Government Monitoring Purposes --> */}
                <div className={styles.formSection}>
                    <h3 className={styles.formSectionTitle}>X. Information For Government Monitoring Purposes</h3>
                    <div className={styles.formRow}>
                        <div className={styles.formGroup} style={{ flex: '1 1 100%' }}>
                            <div className={styles.formValue} style={{ fontSize: '0.8rem', lineHeight: '1.4' }}>
                                The following information is requested by the Federal Government for certain types of loans related to a dwelling in order to monitor the lender's compliance with equal credit opportunity, fair housing and home mortgage disclosure laws. You are not required to furnish this information, but are encouraged to do so. The law provides that a lender may not discriminate either on the basis of this information, or on whether you choose to furnish it. If you furnish the information, please provide both ethnicity and race. For race, you may check more than one designation. If you do not furnish ethnicity, race, or sex, under Federal regulations, this lender is required to note the information on the basis of visual observation and surname if you have made this application in person. If you do not wish to furnish the information, please check the box below.
                            </div>
                        </div>
                    </div>

                    <div className={styles.formRow}>
                        <div className={styles.formGroup} style={{ flex: '1 1 100%' }}>
                            <h4 className={styles.formSubSectionTitle}>Borrower</h4>
                        </div>
                    </div>
                    <div className={styles.formRow}>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>I do not wish to furnish this information</label>
                            <div className={styles.formValue}>☐</div>
                        </div>
                    </div>
                    <div className={styles.formRow}>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Ethnicity</label>
                            <div className={styles.formValue}>{demographics.ethnicityHispanicLatino ? 'Hispanic or Latino' : 'Not Hispanic or Latino'}</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Race</label>
                            <div className={styles.formValue}>
                                {demographics.raceWhite ? 'White' : ''}
                                {demographics.raceAsian ? ' Asian' : ''}
                                {demographics.raceBlackAfricanAmerican ? ' Black or African American' : ''}
                            </div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Sex</label>
                            <div className={styles.formValue}>
                                {demographics.sexMale ? 'Male' : ''}
                                {demographics.sexFemale ? 'Female' : ''}
                            </div>
                        </div>
                    </div>

                    <div className={styles.formRow}>
                        <div className={styles.formGroup} style={{ flex: '1 1 100%' }}>
                            <h4 className={styles.formSubSectionTitle}>Co-Borrower</h4>
                        </div>
                    </div>
                    <div className={styles.formRow}>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>I do not wish to furnish this information</label>
                            <div className={styles.formValue}>☐</div>
                        </div>
                    </div>
                    <div className={styles.formRow}>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Ethnicity</label>
                            <div className={styles.formValue}>{demographics.ethnicityHispanicLatino ? 'Hispanic or Latino' : 'Not Hispanic or Latino'}</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Race</label>
                            <div className={styles.formValue}>
                                {demographics.raceWhite ? 'White' : ''}
                                {demographics.raceAsian ? ' Asian' : ''}
                                {demographics.raceBlackAfricanAmerican ? ' Black or African American' : ''}
                            </div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Sex</label>
                            <div className={styles.formValue}>
                                {demographics.sexMale ? 'Male' : ''}
                                {demographics.sexFemale ? 'Female' : ''}
                            </div>
                        </div>
                    </div>

                    <div className={styles.formRow}>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>To be Completed by Interviewer</label>
                            <div className={styles.formValue}>This application was taken by: ☑ Face-to-face interview ☐ By mail ☐ By telephone</div>
                        </div>
                    </div>
                    <div className={styles.formRow}>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Interviewer's Name</label>
                            <div className={styles.formValue}>{user.first_name} {user.last_name}</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Interviewer's Signature</label>
                            <div className={styles.formValue}>{user.first_name} {user.last_name}</div>
                        </div>
                        <div className={styles.formGroup}>
                            <label className={styles.formLabel}>Date</label>
                            <div className={styles.formValue}>04/16/2023</div>
                        </div>
                    </div>
                </div>
            </div>

            
        </DraggableModal>
    );
}

export default PrimaryDocumentModal;
