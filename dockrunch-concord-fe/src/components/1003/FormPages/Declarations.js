import { useState, useEffect } from 'react';
import { useForm } from '@/context/1003FormContext';
import useDebouncedFormUpdate from '@/hooks/useDebouncedFormUpdate';
import styles from '@/styles/1003.module.css';
import NextBackButtons from '../NextBackButtons';
import useCurrencyFormat from '@/hooks/useCurrencyFormat';
import SaveButton from '../SaveButton';

const YesNoRadioGroup = ({ name, value, handleInputChange, label, subLabel }) => {
    return (
        <div className={styles.formRow} style={{ alignItems: 'flex-start', padding: '10px 0', borderBottom: '1px solid #eee' }}>
            <div className={styles.formGroup} style={{ width: '70%', marginRight: '20px' }}>
                <div>{label}</div>
                {subLabel && (
                    <p style={{ fontSize: '14px', color: '#666', margin: '5px 0', fontStyle: 'italic' }}>
                        {subLabel}
                    </p>
                )}
            </div>
            <div className={styles.formGroup} style={{ width: '30%', display: 'flex', gap: '20px', alignItems: 'center' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                    <input
                        type="radio"
                        name={name}
                        value="NO"
                        checked={value === 'NO'}
                        onChange={handleInputChange}
                    />
                    NO
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                    <input
                        type="radio"
                        name={name}
                        value="YES"
                        checked={value === 'YES'}
                        onChange={handleInputChange}
                    />
                    YES
                </label>
            </div>
        </div>
    );
};

const Declarations = () => {
    const { formData, updateFormData, markPageCompleted,moveToNextPage } = useForm();
    const debouncedUpdate = useDebouncedFormUpdate(updateFormData);
    const pageID = 'declarations';
    const { formatCurrency, parseCurrency } = useCurrencyFormat();

    // Local state for form fields
    const [localData, setLocalData] = useState(formData[pageID] || {
        // 5a. About this Property and Your Money for this Loan
        occupyAsPrimaryResidence: '',
        ownershipInterestInAnotherProperty: '',
        completedQuestions1And2: '',
        propertyType: '', // PR, SR, SH, IP
        howDidYouObtainProperty: '', // S, SP, O
        familyRelationshipWithSeller: '',
        borrowingMoney: '',
        borrowingMoneyAmount: 0,
        applyingForMortgageLoanOnAnotherProperty: '',
        applyingForNewCredit: '',
        lienThatCouldTakePriority: '',

        // 5b. About Your Finances
        coSignerOrGuarantor: '',
        outstandingJudgments: '',
        currentlyDelinquent: '',
        partyToLawsuit: '',
        conveyedTitleInLieu: '',
        preForeclosureSaleOrShortSale: '',
        propertyForeclosed: '',
        declaredBankruptcy: '',
        bankruptcyChapter7: false,
        bankruptcyChapter11: false,
        bankruptcyChapter12: false,
        bankruptcyChapter13: false,
    });

    // Sync local state when context data changes
    useEffect(() => {
        if (formData[pageID]) {
            setLocalData(formData[pageID]);
        }
    }, [formData[pageID]]);

    const currencyFields = [
        'borrowingMoneyAmount',
        // Add other currency fields here if needed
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

        // Clear dependent fields when parent answer changes to NO
        if (name === 'borrowingMoney' && value === 'NO') {
            newData.borrowingMoneyAmount = 0;
        }

        if (name === 'declaredBankruptcy' && value === 'NO') {
            newData.bankruptcyChapter7 = false;
            newData.bankruptcyChapter11 = false;
            newData.bankruptcyChapter12 = false;
            newData.bankruptcyChapter13 = false;
        }

        setLocalData(newData);
        // Debounce context update
        debouncedUpdate(pageID, newData);
    };

    return (
        <div className={styles.formPage}>
            <div className={[styles.formTitle, 'relative'].join(' ')}>
                <h2>Declarations</h2>
                <div className=' flex flex-row gap-2'>
                    <SaveButton />
                    <button className='actionButton ' onClick={() => { markPageCompleted(pageID); moveToNextPage() }}>
                    Mark as Complete
                </button>
                </div>
            </div>
            <p>This section asks you specific questions about the property, your funding, and your past financial history.</p>
            {/* 5a. About this Property and Your Money for this Loan */}
            <div className={styles.formTitle}>
                <h3>About this Property and Your Money for this Loan</h3>
            </div>

            <YesNoRadioGroup
                name="occupyAsPrimaryResidence"
                value={localData.occupyAsPrimaryResidence}
                handleInputChange={handleInputChange}
                label="Will you occupy the property as your primary residence?"
                subLabel="If YES, have you had an ownership interest in another property in the last three years?
If YES, complete (1) and (2) below:"
            />

            <div style={{ marginLeft: '20px', marginBottom: '20px' }}>
                <div className={styles.formRow}>
                    <div className={styles.formGroup} style={{ width: '100%' }}>
                        <div className='font-bold mb-2'>
                            (1) What type of property did you own?
                        </div>
                        <div className='flex flex-col gap-2'>
                            <label className='flex items-center gap-2'>
                                <input
                                    type="radio"
                                    name="propertyType"
                                    value="PR"
                                    checked={localData.propertyType === 'PR'}
                                    onChange={handleInputChange}
                                />
                                Primary Residence
                            </label>
                            <label className='flex items-center gap-2'>
                                <input
                                    type="radio"
                                    name="propertyType"
                                    value="SR"
                                    checked={localData.propertyType === 'SR'}
                                    onChange={handleInputChange}
                                />
                                FHA Secondary Residence
                            </label>
                            <label className='flex items-center gap-2'>
                                <input
                                    type="radio"
                                    name="propertyType"
                                    value="SH"
                                    checked={localData.propertyType === 'SH'}
                                    onChange={handleInputChange}
                                />
                                Second Home
                            </label>
                            <label className='flex items-center gap-2'>
                                <input
                                    type="radio"
                                    name="propertyType"
                                    value="IP"
                                    checked={localData.propertyType === 'IP'}
                                    onChange={handleInputChange}
                                />
                                Investment Property
                            </label>
                        </div>
                    </div>
                </div>

                <div className={styles.formRow}>
                    <div className={styles.formGroup} style={{ width: '100%' }}>
                        <div className='font-bold mb-2'>
                            (2) How did you hold title to the property?
                        </div>
                        <div className='flex flex-col gap-4 items-start'>
                            <label className='flex items-center gap-2'>
                                <input
                                    type="radio"
                                    name="howDidYouObtainProperty"
                                    value="S"
                                    checked={localData.howDidYouObtainProperty === 'S'}
                                    onChange={handleInputChange}
                                />
                                By Yourself
                            </label>
                            <label className='flex items-center gap-2'>
                                <input
                                    type="radio"
                                    name="howDidYouObtainProperty"
                                    value="SP"
                                    checked={localData.howDidYouObtainProperty === 'SP'}
                                    onChange={handleInputChange}
                                />
                                With Spouse
                            </label>
                            <label className='flex items-center gap-2'>
                                <input
                                    type="radio"
                                    name="howDidYouObtainProperty"
                                    value="O"
                                    checked={localData.howDidYouObtainProperty === 'O'}
                                    onChange={handleInputChange}
                                />
                                Another Person
                            </label>
                        </div>
                    </div>
                </div>
            </div>

            <YesNoRadioGroup
                name="familyRelationshipWithSeller"
                value={localData.familyRelationshipWithSeller}
                handleInputChange={handleInputChange}
                label="If this is a Purchase Transaction: Do you have a family relationship or business affiliation with the seller of the property?"
            />

            <YesNoRadioGroup
                name="borrowingMoney"
                value={localData.borrowingMoney}
                handleInputChange={handleInputChange}
                label="Are you borrowing any money for this real estate transaction (e.g., money for your closing costs or down payment) or obtaining any money from another party, such as the seller or realtor, that you have not disclosed on this loan application?"
                subLabel="If YES, what is the amount of this money?"
            />

            {localData.borrowingMoney === 'YES' && (
                <div style={{ marginLeft: '20px', marginBottom: '20px' }}>
                    <div className={styles.formGroup} style={{ width: '200px' }}>
                        <label htmlFor="borrowingMoneyAmount">Amount $</label>
                        <input
                            type="text"
                            name="borrowingMoneyAmount"
                            placeholder="$0.00"
                            value={formatCurrency(localData.borrowingMoneyAmount)}
                            onChange={handleInputChange}
                        />
                    </div>
                </div>
            )}

            <YesNoRadioGroup
                name="applyingForMortgageLoanOnAnotherProperty"
                value={localData.applyingForMortgageLoanOnAnotherProperty}
                handleInputChange={handleInputChange}
                label="1. Have you or will you be applying for a mortgage loan on another property (not the property securing this loan) on or before closing this loan transaction that is not disclosed on this application?"
            />

            <YesNoRadioGroup
                name="applyingForNewCredit"
                value={localData.applyingForNewCredit}
                handleInputChange={handleInputChange}
                label="2. Have you or will you be applying for any new credit (e.g., installment loan, credit card, etc.) on or before closing this loan that is not disclosed on this application?"
            />

            <YesNoRadioGroup
                name="lienThatCouldTakePriority"
                value={localData.lienThatCouldTakePriority}
                handleInputChange={handleInputChange}
                label="Will this property be subject to a lien that could take priority over the first mortgage lien, such as a clean energy lien paid through your property taxes (e.g., the Property Assessed Clean Energy Program)?"
            />

            {/* 5b. About Your Finances */}
            <div className={styles.formTitle}>
                <h3>About Your Finances</h3>
            </div>

            <YesNoRadioGroup
                name="coSignerOrGuarantor"
                value={localData.coSignerOrGuarantor}
                handleInputChange={handleInputChange}
                label="Are you a co-signer or guarantor on any debt or loan that is not disclosed on this application?"
            />

            <YesNoRadioGroup
                name="outstandingJudgments"
                value={localData.outstandingJudgments}
                handleInputChange={handleInputChange}
                label="Are there any outstanding judgments against you?"
            />

            <YesNoRadioGroup
                name="currentlyDelinquent"
                value={localData.currentlyDelinquent}
                handleInputChange={handleInputChange}
                label="Are you currently delinquent or in default on a Federal debt?"
            />

            <YesNoRadioGroup
                name="partyToLawsuit"
                value={localData.partyToLawsuit}
                handleInputChange={handleInputChange}
                label="Are you a party to a lawsuit in which you potentially have any personal financial liability?"
            />

            <YesNoRadioGroup
                name="conveyedTitleInLieu"
                value={localData.conveyedTitleInLieu}
                handleInputChange={handleInputChange}
                label="Have you conveyed title to any property in lieu of foreclosure in the past 7 years?"
            />

            <YesNoRadioGroup
                name="preForeclosureSaleOrShortSale"
                value={localData.preForeclosureSaleOrShortSale}
                handleInputChange={handleInputChange}
                label="Within the past 7 years, have you completed a pre-foreclosure sale or short sale, whereby the property was sold to a third party and the Lender agreed to accept less than the outstanding mortgage balance due?"
            />

            <YesNoRadioGroup
                name="propertyForeclosed"
                value={localData.propertyForeclosed}
                handleInputChange={handleInputChange}
                label="Have you had property foreclosed upon in the last 7 years?"
            />

            <div className={styles.formRow} style={{ alignItems: 'flex-start', padding: '10px 0', borderBottom: '1px solid #eee' }}>
                <div className={styles.formGroup} style={{ width: '70%', marginRight: '20px' }}>
                    <label style={{ fontWeight: 'bold', marginBottom: '5px', display: 'block' }}>
                        Have you declared bankruptcy within the past 7 years?
                    </label>
                    <p style={{ fontSize: '12px', color: '#666', margin: '5px 0', fontStyle: 'italic' }}>
                        If YES, identify the type(s) of bankruptcy:
                    </p>
                </div>
                <div className={styles.formGroup} style={{ width: '30%', display: 'flex', gap: '20px', alignItems: 'center' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                        <input
                            type="radio"
                            name="declaredBankruptcy"
                            value="NO"
                            checked={localData.declaredBankruptcy === 'NO'}
                            onChange={handleInputChange}
                        />
                        NO
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                        <input
                            type="radio"
                            name="declaredBankruptcy"
                            value="YES"
                            checked={localData.declaredBankruptcy === 'YES'}
                            onChange={handleInputChange}
                        />
                        YES
                    </label>
                </div>
            </div>

            {localData.declaredBankruptcy === 'YES' && (
                <div style={{ marginLeft: '20px', marginBottom: '20px' }}>
                    <div className={styles.formGroup} style={{ width: '100%' }}>
                        <label style={{ fontWeight: 'bold', marginBottom: '10px', display: 'block' }}>
                            Type(s) of bankruptcy:
                        </label>
                        <div style={{ display: 'flex', gap: '15px', alignItems: 'center', flexWrap: 'wrap' }}>
                            <label style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                                <input
                                    type="checkbox"
                                    name="bankruptcyChapter7"
                                    checked={localData.bankruptcyChapter7 || false}
                                    onChange={handleInputChange}
                                />
                                Chapter 7
                            </label>
                            <label style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                                <input
                                    type="checkbox"
                                    name="bankruptcyChapter11"
                                    checked={localData.bankruptcyChapter11 || false}
                                    onChange={handleInputChange}
                                />
                                Chapter 11
                            </label>
                            <label style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                                <input
                                    type="checkbox"
                                    name="bankruptcyChapter12"
                                    checked={localData.bankruptcyChapter12 || false}
                                    onChange={handleInputChange}
                                />
                                Chapter 12
                            </label>
                            <label style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                                <input
                                    type="checkbox"
                                    name="bankruptcyChapter13"
                                    checked={localData.bankruptcyChapter13 || false}
                                    onChange={handleInputChange}
                                />
                                Chapter 13
                            </label>
                        </div>
                    </div>
                </div>
            )}

            <NextBackButtons />
        </div>
    );
};

export default Declarations;