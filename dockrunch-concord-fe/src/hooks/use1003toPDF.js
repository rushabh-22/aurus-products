import jsPDF from 'jspdf';
import {
    formatDateOnlyForDisplay,
    formatPacificDateOrDateOnly,
} from '@/utils/dates';

export default function use1003toPDF() {

    // Function to format and create PDF from loan application data
    const generateLoanApplicationPDF = (loanData) => {
        
        const doc = new jsPDF();
        let yPosition = 20;
        const lineHeight = 7;
        const sectionSpacing = 15;

        // Helper function to add text with word wrapping
        const addText = (text, x = 20, fontSize = 10, isBold = false) => {
            if (isBold) {
                doc.setFont('helvetica', 'bold');
            } else {
                doc.setFont('helvetica', 'normal');
            }
            doc.setFontSize(fontSize);

            // Handle long text with word wrapping
            const splitText = doc.splitTextToSize(text, 170);
            doc.text(splitText, x, yPosition);
            yPosition += splitText.length * lineHeight;
        };

        // Helper function to check if we need a new page
        const checkNewPage = () => {
            if (yPosition > 270) {
                doc.addPage();
                yPosition = 20;
            }
        };

        // Helper function to format currency
        const formatCurrency = (amount) => {
            if (amount === 0 || !amount) return '$0.00';
            return new Intl.NumberFormat('en-US', {
                style: 'currency',
                currency: 'USD'
            }).format(amount);
        };

        // Helper function to format date
        const formatDate = (dateString) => {
            if (!dateString) return 'Not provided';
            return formatDateOnlyForDisplay(dateString);
        };

        // Title
        addText('UNIFORM RESIDENTIAL LOAN APPLICATION (Form 1003)', 20, 16, true);
        yPosition += 10;

        // BORROWER INFORMATION SECTION
        checkNewPage();
        addText('BORROWER INFORMATION', 20, 14, true);
        yPosition += 5;

        const borrowerInfo = loanData['borrower-info'];
        console.log('Generating PDF - borrowerInfo:', borrowerInfo);
        addText(`Full Name: ${borrowerInfo.fullName || 'Not provided'}`);
        addText(`Date of Birth: ${formatDate(borrowerInfo.dob)}`);
        addText(`Citizenship: ${borrowerInfo.citizenship || 'Not provided'}`);
        addText(`Marital Status: ${borrowerInfo.maritalStatus || 'Not provided'}`);
        addText(`Type of Credit: ${borrowerInfo.typeOfCredit || 'Not provided'}`);
        addText(`Number of Borrowers: ${borrowerInfo.numberOfBorrowers || 'Not provided'}`);

        if (borrowerInfo.coBorrowerNames && borrowerInfo.coBorrowerNames.length > 0) {
            addText(`Co-Borrower(s): ${borrowerInfo.coBorrowerNames.join(', ')}`);
        }

        addText(`Contact Information:`);
        addText(`  Email: ${borrowerInfo.email || 'Not provided'}`, 25);
        addText(`  Cell Phone: ${borrowerInfo.cellPhone || 'Not provided'}`, 25);
        addText(`  Home Phone: ${borrowerInfo.homePhone || 'Not provided'}`, 25);
        addText(`  Work Phone: ${borrowerInfo.workPhone || 'Not provided'}`, 25);

        if (borrowerInfo.address) {
            addText(`Current Address: ${borrowerInfo.address}`);
            if (borrowerInfo.unit) addText(`Unit: ${borrowerInfo.unit}`, 25);
            addText(`${borrowerInfo.city || ''}, ${borrowerInfo.state || ''} ${borrowerInfo.zip || ''}`, 25);
            addText(`Years at Address: ${borrowerInfo.yearsAtAddress || 0}`, 25);
            addText(`Months at Address: ${borrowerInfo.monthsAtAddress || 0}`, 25);
        }

        yPosition += sectionSpacing;

        // EMPLOYMENT AND INCOME SECTION
        checkNewPage();
        addText('EMPLOYMENT AND INCOME', 20, 14, true);
        yPosition += 5;

        const incomes = loanData?.form_data?.income?.incomes || [];
       console.log('Generating PDF - incomes:', incomes);

incomes.forEach((income, index) => {
  const borrowerLabel =
    income.identity_role === 'primary_borrower'
      ? `Primary Borrower – ${income.identity_name}`
      : `${income.identity_role_display || `Co-Borrower ${index + 1}`} – ${income.identity_name}`;

  addText(borrowerLabel, 20, 12, true);

  const employment = income.employment_details?.[0];

  if (!employment || !employment.employment_applies) {
    addText('Employment: Not provided');
    yPosition += 10;
    checkNewPage();
    return;
  }

  addText(`Employer: ${employment.employer_name || 'Not specified'}`);
  addText(`Employer Address: ${employment.employer_address || 'Not specified'}`);
  addText(`Position: ${employment.position || 'Not specified'}`);
  addText(`Start Date: ${formatDate(employment.start_date)}`);

  addText(`Base Salary: ${formatCurrency(Number(employment.base_salary || 0))}`);
  addText(`Years in Position: ${employment.years_in_position ?? 0}`);
  addText(`Months in Position: ${employment.months_in_position ?? 0}`);
  addText(`Self Employed: ${employment.self_employed ? 'Yes' : 'No'}`);

  const bonus = Number(employment.bonus || 0);
  const overtime = Number(employment.overtime || 0);
  const commission = Number(employment.commission || 0);
  const otherIncome = Number(employment.other_income || 0);

  if (bonus > 0) addText(`Bonus: ${formatCurrency(bonus)}`);
  if (overtime > 0) addText(`Overtime: ${formatCurrency(overtime)}`);
  if (commission > 0) addText(`Commission: ${formatCurrency(commission)}`);
  if (otherIncome > 0) addText(`Other Income: ${formatCurrency(otherIncome)}`);

  if (income.other_income_sources?.length) {
    income.other_income_sources.forEach((src, idx) => {
      if (src.source && Number(src.amount) > 0) {
        addText(
          `Other Income ${idx + 1}: ${src.source} - ${formatCurrency(Number(src.amount))}`
        );
      }
    });
  }

  if (employment.stale) {
    addText('⚠ Employment data is marked as stale');
  }

  yPosition += 10;
  checkNewPage();
});


        // LOAN AND PROPERTY INFORMATION
        checkNewPage();
        addText('LOAN AND PROPERTY INFORMATION', 20, 14, true);
        yPosition += 5;

        const loanProperty = loanData?.form_data['loan-property'];
        console.log('Generating PDF - loanProperty:', loanProperty);
        addText(`Loan Purpose: ${loanProperty?.loanPurpose || 'Not specified'}`);
        addText(`Loan Amount: ${formatCurrency(loanProperty.loanAmount)}`);
        addText(`Property Value: ${formatCurrency(loanProperty.propertyValue)}`);
        addText(`Occupancy: ${loanProperty.occupancy || 'Not specified'}`);
        addText(`Number of Units: ${loanProperty.numberOfUnits || 1}`);

        if (loanProperty.propertyStreet) {
            addText(`Property Address:`);
            addText(`${loanProperty.propertyStreet}`, 25);
            if (loanProperty.propertyUnitNumber) {
                addText(`Unit: ${loanProperty.propertyUnitNumber}`, 25);
            }
            addText(`${loanProperty.propertyCity || ''}, ${loanProperty.propertyState || ''} ${loanProperty.propertyZip || ''}`, 25);
            addText(`County: ${loanProperty.propertyCounty || 'Not specified'}`, 25);
        }

        if (loanProperty.hasRentalIncome) {
            addText(`Expected Monthly Rental Income: ${formatCurrency(loanProperty.expectedMonthlyRentalIncome)}`);
            addText(`Expected Net Monthly Rental Income: ${formatCurrency(loanProperty.expectedNetMonthlyRentalIncome)}`);
        }

        yPosition += sectionSpacing;

        // ASSETS AND LIABILITIES
        checkNewPage();
        addText('ASSETS AND LIABILITIES', 20, 14, true);
        yPosition += 5;

        const assetsLiabilities = loanData?.form_data['assets-liabilities'];

        if (assetsLiabilities.bankAccounts && assetsLiabilities.bankAccounts.length > 0) {
            addText('Bank Accounts:', 20, 12, true);
            assetsLiabilities.bankAccounts.forEach((account, index) => {
                addText(`Account ${index + 1}: ${account.bankName || 'Not specified'} - ${formatCurrency(account.balance || 0)}`);
            });
            yPosition += 5;
        }

        if (assetsLiabilities.otherAssets) {
            addText('Other Assets:', 20, 12, true);
            for (let i = 1; i <= 4; i++) {
                const assetType = assetsLiabilities[`otherAsset${i}Type`];
                const assetValue = assetsLiabilities[`otherAsset${i}Value`];
                if (assetType && assetValue > 0) {
                    addText(`${assetType}: ${formatCurrency(assetValue)}`);
                }
            }
            yPosition += 5;
        }

        if (assetsLiabilities.liabilities) {
            addText('Liabilities:', 20, 12, true);
            for (let i = 1; i <= 5; i++) {
                const liabilityType = assetsLiabilities[`liability${i}Type`];
                const liabilityCompany = assetsLiabilities[`liability${i}Company`];
                const liabilityBalance = assetsLiabilities[`liability${i}Balance`];
                const monthlyPayment = assetsLiabilities[`liability${i}MonthlyPayment`];

                if (liabilityType && liabilityBalance > 0) {
                    addText(`${liabilityType} - ${liabilityCompany || 'Not specified'}`);
                    addText(`  Balance: ${formatCurrency(liabilityBalance)} | Monthly Payment: ${formatCurrency(monthlyPayment)}`, 25);
                }
            }
        }

        yPosition += sectionSpacing;

        // REAL ESTATE
        checkNewPage();
        const realEstate = loanData?.form_data['real-estate'];
        if (!realEstate.doesNotOwnRealEstate) {
            addText('REAL ESTATE OWNED', 20, 14, true);
            yPosition += 5;

            for (let i = 1; i <= 3; i++) {
                const propertyStreet = realEstate[`property${i}Street`];
                if (propertyStreet) {
                    addText(`Property ${i}:`, 20, 12, true);
                    addText(`Address: ${propertyStreet}`);
                    addText(`${realEstate[`property${i}City`] || ''}, ${realEstate[`property${i}State`] || ''} ${realEstate[`property${i}Zip`] || ''}`);
                    addText(`Property Value: ${formatCurrency(realEstate[`property${i}PropertyValue`])}`);
                    addText(`Status: ${realEstate[`property${i}Status`] || 'Not specified'}`);
                    addText(`Intended Occupancy: ${realEstate[`property${i}IntendedOccupancy`] || 'Not specified'}`);

                    if (realEstate[`property${i}MonthlyRentalIncome`] > 0) {
                        addText(`Monthly Rental Income: ${formatCurrency(realEstate[`property${i}MonthlyRentalIncome`])}`);
                        addText(`Net Monthly Rental Income: ${formatCurrency(realEstate[`property${i}NetMonthlyRentalIncome`])}`);
                    }

                    yPosition += 10;
                    checkNewPage();
                }
            }
        }

        // DECLARATIONS
        checkNewPage();
        addText('DECLARATIONS', 20, 14, true);
        yPosition += 5;

        const declarations = loanData?.form_data?.declarations;
        const declarationFields = [
            { key: 'occupyAsPrimaryResidence', label: 'Will you occupy the property as your primary residence?' },
            { key: 'familyRelationshipWithSeller', label: 'Do you have a family relationship or business affiliation with the seller?' },
            { key: 'borrowingMoney', label: 'Are you borrowing any money for this real estate transaction?' },
            { key: 'declaredBankruptcy', label: 'Have you ever declared bankruptcy?' },
            { key: 'propertyForeclosed', label: 'Have you had property foreclosed upon?' },
            { key: 'currentlyDelinquent', label: 'Are you currently delinquent or in default?' },
            { key: 'outstandingJudgments', label: 'Do you have any outstanding judgments?' },
            { key: 'partyToLawsuit', label: 'Are you a party to a lawsuit?' }
        ];

        declarationFields.forEach(field => {
            const value = declarations[field.key];
            if (value && value !== '') {
                addText(`${field.label} ${value}`);
            }
        });

        // Footer
        yPosition += 20;
        checkNewPage();
        addText('This document was generated electronically and contains the loan application data as provided.', 20, 8);
addText(
  `Generated on: ${formatPacificDateOrDateOnly(new Date(), {
    month: '2-digit',
    day: '2-digit',
    year: 'numeric'
  })}`,
  20,
  8
);

        // Save the PDF
        doc.save('1003-data.pdf');
    };

    return generateLoanApplicationPDF;

}
