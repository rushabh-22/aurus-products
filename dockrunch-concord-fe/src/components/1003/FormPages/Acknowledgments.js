import { useState, useEffect } from 'react';
import { useForm } from '@/context/1003FormContext';
import useDebouncedFormUpdate from '@/hooks/useDebouncedFormUpdate';
import styles from '@/styles/1003.module.css';
import NextBackButtons from '../NextBackButtons';
import DatePicker from 'react-datepicker';
import SaveButton from '../SaveButton';
import {
    formatDateOnlyForStorage,
    parseDateOnlyForPicker,
} from '@/utils/dates';

const Acknowledgments = () => {

    const { formData, updateFormData, markPageCompleted,moveToNextPage } = useForm();
    const debouncedUpdate = useDebouncedFormUpdate(updateFormData);
    const pageID = 'acknowledgments';

    // Local state for form fields
    const [localData, setLocalData] = useState(formData[pageID] || {
        // Electronic signatures and records
        intendToSignElectronically: false,
        agreeToElectronicRecords: false,

        // Borrower signatures
        borrowerSignature: '',
        borrowerSignatureDate: '',
        additionalBorrowerSignature: '',
        additionalBorrowerSignatureDate: '',

        // Acknowledgment checkboxes
        acknowledgeDefinitions: false,
        acknowledgeApplicationAccuracy: false,
        acknowledgePropertySecurity: false,
        acknowledgePropertyAppraisal: false,
        acknowledgeElectronicRecords: false,
        acknowledgeDelinquency: false,
        acknowledgeAuthorization: false,
    });

    // Sync local state when context data changes
    useEffect(() => {
        if (formData[pageID]) {
            setLocalData(formData[pageID]);
        }
    }, [formData[pageID]]);

    // Handle input changes
    const handleInputChange = (e) => {
        const { name, type } = e.target;
        const value = type === 'checkbox' ? e.target.checked : e.target.value;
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

    // Handle date picker changes
    const handleDateChange = (date, fieldName) => {
        const value = formatDateOnlyForStorage(date);
        updateFormDataWithInput(fieldName, value);
    };

    return (
        <div className={styles.formPage}>
            <div className={[styles.formTitle, 'relative'].join(' ')}>
                <h2>Acknowledgments and Agreements</h2>
                <div className=' flex flex-row gap-2'>
                    <SaveButton />
                    <button className='actionButton' onClick={() => { markPageCompleted(pageID); moveToNextPage() }}>
                    Mark as Complete
                </button>
                </div>
            </div>
            <p>This section tells you about your legal obligations when you sign this application.</p>
            {/* Definitions Section */}
            <div style={{ marginBottom: '20px', padding: '15px', backgroundColor: 'inherit', borderRadius: '5px' }}>
                <h4 style={{ fontWeight: 'bold', marginBottom: '10px' }}>Definitions:</h4>
                <div style={{ fontSize: '12px', lineHeight: '1.4' }}>
                    <p><strong>• "Lender"</strong> includes the Lender's agents, service providers, and any of their successors and assigns.</p>
                    <p><strong>• "Other Loan Participants"</strong> includes (i) any actual or potential owners of any loan resulting from this application (the "Loan"), (ii) acquirers of any beneficial or other interest in the Loan, (iii) any mortgage insurer, (iv) any guarantor, (v) any servicer of the Loan, and (vi) any of these parties' service providers, successors or assigns.</p>
                </div>
            </div>
            {/* Electronic Signatures Section */}
            <div style={{ marginBottom: '20px', padding: '15px', border: '1px solid #ddd', borderRadius: '5px' }}>
                <div style={{ fontSize: '12px', lineHeight: '1.4', marginBottom: '15px' }}>
                    <p><strong>• If this application is created as (or converted into) an "electronic application," I consent to the use of "electronic records" and "electronic signatures" as the terms are defined in and governed by applicable Federal and/or state electronic transactions laws.</strong></p>
                    <p><strong>• I intend to sign and have signed this application either using my:</strong></p>
                    <p style={{ marginLeft: '20px' }}><strong>(a) electronic signature; or</strong></p>
                    <p style={{ marginLeft: '20px' }}><strong>(b) a written signature and agree that if a paper version of this application is converted into an electronic application, the application will be an electronic record, and the representation of my written signature on this application will be my binding electronic signature.</strong></p>
                    <p><strong>• I agree that the application, if delivered or transmitted to the Lender with my electronic signature, or if this application was signed and a record with my electronic signature, will be as effective and enforceable as a paper application signed by me in writing.</strong></p>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    <label style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
                        <input
                            type="checkbox"
                            name="intendToSignElectronically"
                            checked={localData.intendToSignElectronically || false}
                            onChange={handleInputChange}
                            style={{ marginTop: '2px' }}
                        />
                        <span style={{ fontSize: '12px' }}>I intend to sign this application electronically</span>
                    </label>
                    <label style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
                        <input
                            type="checkbox"
                            name="agreeToElectronicRecords"
                            checked={localData.agreeToElectronicRecords || false}
                            onChange={handleInputChange}
                            style={{ marginTop: '2px' }}
                        />
                        <span style={{ fontSize: '12px' }}>I agree that electronic records and signatures will be as effective as paper applications</span>
                    </label>
                </div>
            </div>
            {/* Main Acknowledgments Text */}
            <div style={{ marginBottom: '20px' }}>
                <h4 style={{ fontWeight: 'bold', marginBottom: '15px' }}>I agree to, acknowledge, and represent the following:</h4>
                <div style={{ fontSize: '12px', lineHeight: '1.4', marginBottom: '15px' }}>
                    <div style={{ marginBottom: '15px' }}>
                        <label style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
                            <input
                                type="checkbox"
                                name="acknowledgeApplicationAccuracy"
                                checked={localData.acknowledgeApplicationAccuracy || false}
                                onChange={handleInputChange}
                                style={{ marginTop: '2px' }}
                            />
                            <div>
                                <strong>(1) The Application Information</strong>
                                <p>• The information I have provided in this application is true, accurate, and complete as of the date I signed this application.</p>
                                <p>• If the information I submitted changes or if I have new information before closing of the Loan, I must change and supplement this application, including providing any updated/supplemented real estate sales contract.</p>
                                <p>• For purchase transactions: The terms and conditions of any real estate sales contract signed by me in connection with this application are true, accurate, and complete to the best of my knowledge and belief. I have not entered into any other agreement, written or oral, in connection with this real estate transaction.</p>
                                <p>• The Lender and Other Loan Participants may rely on the information contained in this application before and after closing of the Loan.</p>
                                <p>• Any intentional or negligent misrepresentation of information may result in the imposition of:</p>
                                <p style={{ marginLeft: '20px' }}>(a) civil liability on me, including monetary damages, if a person suffers any loss because the person relied on any misrepresentation that I have made on this application, and/or</p>
                                <p style={{ marginLeft: '20px' }}>(b) criminal penalties on me including, but not limited to, fine or imprisonment or both under the provisions of Federal law (18 U.S.C. §§ 1001 et seq.).</p>
                            </div>
                        </label>
                    </div>
                    <div style={{ marginBottom: '15px' }}>
                        <label style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
                            <input
                                type="checkbox"
                                name="acknowledgePropertySecurity"
                                checked={localData.acknowledgePropertySecurity || false}
                                onChange={handleInputChange}
                                style={{ marginTop: '2px' }}
                            />
                            <div>
                                <strong>(2) The Property's Security</strong>
                                <p>The Loan I have applied for in this application will be secured by a mortgage or deed of trust which provides the Lender a security interest in the property described in this application.</p>
                            </div>
                        </label>
                    </div>
                    <div style={{ marginBottom: '15px' }}>
                        <label style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
                            <input
                                type="checkbox"
                                name="acknowledgePropertyAppraisal"
                                checked={localData.acknowledgePropertyAppraisal || false}
                                onChange={handleInputChange}
                                style={{ marginTop: '2px' }}
                            />
                            <div>
                                <strong>(3) The Property's Appraisal, Value, and Condition</strong>
                                <p>• Any appraisal or value of the property obtained by the Lender is for use by the Lender and Other Loan Participants.</p>
                                <p>• The Lender and Other Loan Participants have not made any representation or warranty, express or implied, to me about the property, its condition, or its value.</p>
                            </div>
                        </label>
                    </div>
                    <div style={{ marginBottom: '15px' }}>
                        <label style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
                            <input
                                type="checkbox"
                                name="acknowledgeElectronicRecords"
                                checked={localData.acknowledgeElectronicRecords || false}
                                onChange={handleInputChange}
                                style={{ marginTop: '2px' }}
                            />
                            <div>
                                <strong>(4) Electronic Records and Signatures</strong>
                                <p>The Lender and Other Loan Participants may keep any paper record and/or electronic record of this application, whether or not the Loan is approved.</p>
                            </div>
                        </label>
                    </div>
                    <div style={{ marginBottom: '15px' }}>
                        <label style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
                            <input
                                type="checkbox"
                                name="acknowledgeDelinquency"
                                checked={localData.acknowledgeDelinquency || false}
                                onChange={handleInputChange}
                                style={{ marginTop: '2px' }}
                            />
                            <div>
                                <strong>(5) Delinquency</strong>
                                <p>• The Lender and Other Loan Participants may report information about my account to credit bureaus. Late payments, missed payments, or other defaults on my account may be reflected in my credit report and will likely affect my credit score.</p>
                                <p>• If I have trouble making my payments I understand that I may contact a HUD-approved housing counseling organization for advice about actions I can take to meet my mortgage obligations.</p>
                            </div>
                        </label>
                    </div>
                    <div style={{ marginBottom: '15px' }}>
                        <label style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
                            <input
                                type="checkbox"
                                name="acknowledgeAuthorization"
                                checked={localData.acknowledgeAuthorization || false}
                                onChange={handleInputChange}
                                style={{ marginTop: '2px' }}
                            />
                            <div>
                                <strong>(6) Authorization for Use and Sharing of Information</strong>
                                <p>By signing below, in addition to the representations and agreements made above, I expressly authorize the Lender and Other Loan Participants to obtain, use, and share with each other (i) the loan application and related loan information and documentation, (ii) a consumer credit report on me, and (iii) my return information, as necessary to perform the actions listed below, for so long as they have an interest in my loan or its servicing:</p>
                                <p style={{ marginLeft: '20px' }}>(a) process and underwrite my loan;</p>
                                <p style={{ marginLeft: '20px' }}>(b) verify any data contained in my consumer credit report, my loan application and other information supporting my loan application;</p>
                                <p style={{ marginLeft: '20px' }}>(c) complete and investment decisions by the Lender and Other Loan Participants;</p>
                                <p style={{ marginLeft: '20px' }}>(d) perform audit, quality control, and legal compliance analysis and reviews;</p>
                                <p style={{ marginLeft: '20px' }}>(e) perform analysis and modeling for risk assessments;</p>
                                <p style={{ marginLeft: '20px' }}>(f) monitor the account for this loan for potential delinquencies and determine any assistance that may be available to me; and</p>
                                <p style={{ marginLeft: '20px' }}>(g) other actions permissible under applicable law.</p>
                            </div>
                        </label>
                    </div>
                </div>
            </div>

            {/* Signature Section */}
            <div style={{ marginTop: '40px', padding: '20px', backgroundColor: 'inherit', borderRadius: '5px' }}>
                <h4 style={{ fontWeight: 'bold', marginBottom: '20px' }}>Signatures</h4>
                <div className={styles.formRow} style={{ marginBottom: '30px' }}>
                    <div className={styles.formGroup} style={{ width: '60%' }}>
                        <label htmlFor="borrowerSignature">Borrower Signature</label>
                        <input
                            type="text"
                            name="borrowerSignature"
                            placeholder="Type your full name here"
                            value={localData.borrowerSignature || ''}
                            onChange={handleInputChange}
                            style={{
                                borderBottom: '2px solid #000',
                                borderTop: 'none',
                                borderLeft: 'none',
                                borderRight: 'none',
                                backgroundColor: 'transparent',
                                padding: '5px 0',
                                fontSize: '16px'
                            }}
                        />
                    </div>
                    <div className={styles.formGroup} style={{ width: '30%' }}>
                        <label htmlFor="borrowerSignatureDate">Date</label>
                        <DatePicker
                            selected={parseDateOnlyForPicker(localData.borrowerSignatureDate)}
                            onChange={(date) => handleDateChange(date, 'borrowerSignatureDate')}
                            dateFormat="MM/dd/yyyy"
                            placeholderText="mm/dd/yyyy"
                            id="borrowerSignatureDate"
                            name="borrowerSignatureDate"
                            dropdownMode="select"
                            yearDropdownItemNumber={50} // Adjust based on how far back you expect users to go
                            maxDate={new Date()} // Prevents selecting future dates
                        />
                    </div>
                </div>
                <div className={styles.formRow}>
                    <div className={styles.formGroup} style={{ width: '60%' }}>
                        <label htmlFor="additionalBorrowerSignature">Additional Borrower Signature</label>
                        <input
                            type="text"
                            name="additionalBorrowerSignature"
                            placeholder="Type your full name here"
                            value={localData.additionalBorrowerSignature || ''}
                            onChange={handleInputChange}
                            style={{
                                borderBottom: '2px solid #000',
                                borderTop: 'none',
                                borderLeft: 'none',
                                borderRight: 'none',
                                backgroundColor: 'transparent',
                                padding: '5px 0',
                                fontSize: '16px'
                            }}
                        />
                    </div>
                    <div className={styles.formGroup} style={{ width: '30%' }}>
                        <label htmlFor="additionalBorrowerSignatureDate">Date</label>
                        <DatePicker
                            selected={parseDateOnlyForPicker(localData.additionalBorrowerSignatureDate)}
                            onChange={(date) => handleDateChange(date, 'additionalBorrowerSignatureDate')}
                            dateFormat="MM/dd/yyyy"
                            placeholderText="mm/dd/yyyy"
                            id="additionalBorrowerSignatureDate"
                            name="additionalBorrowerSignatureDate"
                            dropdownMode="select"
                            yearDropdownItemNumber={50} // Adjust based on how far back you expect users to go
                            maxDate={new Date()} // Prevents selecting future dates
                        />
                    </div>
                </div>
            </div>

            <NextBackButtons />
        </div>
    );
};

export default Acknowledgments;
