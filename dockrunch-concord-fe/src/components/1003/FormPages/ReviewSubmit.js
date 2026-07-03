import { useState, useEffect } from 'react';
import { useForm, useFormNavigation } from '@/context/1003FormContext';
import useDebouncedFormUpdate from '@/hooks/useDebouncedFormUpdate';
import styles from '@/styles/1003.module.css';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import ConfirmModal from "@/components/shared/ConfirmModal";
import { toast } from 'react-toastify';
import { formatPacificDateOrDateOnly } from '@/utils/dates';
import useSSNParser from '@/hooks/useSSNParser';

const ReviewSubmit = () => {
    const { formData, updateFormData, markPageCompleted, resetForm } = useForm();
    const { moveToPreviousPage, setCurrentPage } = useFormNavigation();
    const debouncedUpdate = useDebouncedFormUpdate(updateFormData);
    const { formatSSNForDisplay } = useSSNParser();
    const pageID = 'review-submit';

    // Local state for final confirmation
    const [localData, setLocalData] = useState(formData[pageID] || {
        finalReview: false,
        certificationAccepted: false,
        electronicSignature: ''
    });
    const [showDeleteModal, setShowDeleteModal] = useState(false);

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

        const newData = { ...localData, [name]: value };
        setLocalData(newData);
        debouncedUpdate(pageID, newData);
    };

    const handleEdit = (section) => {
        setCurrentPage(section);
    };

    const handleSubmit = () => {
        if (!localData.finalReview || !localData.certificationAccepted || !localData.electronicSignature) {
            toast.warning('Please complete all required fields before submitting.');
            return;
        }
        markPageCompleted(pageID);
        // Handle form submission logic here
        // console.log('Submitting form data:', formData);
        toast.success('Application submitted successfully!');
        setCurrentPage('document-upload'); // Navigate to document upload page after submission
    };

    const style = { width: '115px', justifyContent: 'center' };

    // Helper function to format currency
    const formatCurrency = (amount) => {
        return amount ? `$${Number(amount).toLocaleString()}` : '$0';
    };

    // Helper function to get display value
    const getDisplayValue = (value, defaultText = 'Not provided') => {
        return value || defaultText;
    };

    return (
        <>
            <div className={styles.formPage}>
                <div className={styles.formTitle}>
                    <h2>Review & Submit Application</h2>
                    <p>Please review all information below carefully before submitting your loan application.</p>
                </div>

                {/* Borrower Information Section */}
                <div className={styles.formTitle}>
                    <h3>Borrower Information</h3>
                    <button
                        type="button"
                        className="editButton"
                        onClick={() => handleEdit('borrower-info')}
                        style={{ float: 'right', fontSize: '12px', padding: '4px 8px' }}
                    >
                        Edit
                    </button>
                </div>
                <div className={styles.reviewSection}>
                    <div className={styles.formRow}>
                        <div className={styles.formGroup}>
                            <strong>Full Name:</strong> {getDisplayValue(formData['borrower-info']?.fullName)}
                        </div>
                        <div className={styles.formGroup}>
                            <strong>SSN:</strong> {getDisplayValue(formatSSNForDisplay(formData['borrower-info']?.ssn || ''))}
                        </div>
                        <div className={styles.formGroup}>
                            <strong>Date of Birth:</strong> {getDisplayValue(formData['borrower-info']?.dob)}
                        </div>
                    </div>
                    <div className={styles.formRow}>
                        <div className={styles.formGroup}>
                            <strong>Citizenship:</strong> {getDisplayValue(formData['borrower-info']?.citizenship)}
                        </div>
                        <div className={styles.formGroup}>
                            <strong>Marital Status:</strong> {getDisplayValue(formData['borrower-info']?.maritalStatus)}
                        </div>
                        <div className={styles.formGroup}>
                            <strong>Email:</strong> {getDisplayValue(formData['borrower-info']?.email)}
                        </div>
                    </div>
                    <div className={styles.formRow}>
                        <div className={styles.formGroup}>
                            <strong>Phone:</strong> {getDisplayValue(formData['borrower-info']?.cellPhone || formData['borrower-info']?.homePhone)}
                        </div>
                        <div className={styles.formGroup}>
                            <strong>Number of Borrowers:</strong> {formData['borrower-info']?.numberOfBorrowers || 1}
                        </div>
                    </div>
                </div>

                {/* Current Address */}
                <div className={styles.formTitle}>
                    <h3>Current Address</h3>
                    <button
                        type="button"
                        className="editButton"
                        onClick={() => handleEdit('borrower-info')}
                        style={{ float: 'right', fontSize: '12px', padding: '4px 8px' }}
                    >
                        Edit
                    </button>
                </div>
                <div className={styles.reviewSection}>
                    <div className={styles.formRow}>
                        <div className={styles.formGroup} style={{ width: '60%' }}>
                            <strong>Address:</strong> {getDisplayValue(
                                [formData['borrower-info']?.address,
                                formData['borrower-info']?.city,
                                formData['borrower-info']?.state,
                                formData['borrower-info']?.zip].filter(Boolean).join(', ')
                            )}
                        </div>
                        <div className={styles.formGroup}>
                            <strong>Years at Address:</strong> {formData['borrower-info']?.yearsAtAddress || 0} years, {formData['borrower-info']?.monthsAtAddress || 0} months
                        </div>
                        <div className={styles.formGroup}>
                            <strong>Housing Status:</strong> {getDisplayValue(formData['borrower-info']?.housingStatus)}
                        </div>
                    </div>
                </div>

                {/* Employment & Income */}
                <div className={styles.formTitle}>
                    <h3>Employment & Income</h3>
                    <button
                        type="button"
                        className="editButton"
                        onClick={() => handleEdit('income')}
                        style={{ float: 'right', fontSize: '12px', padding: '4px 8px' }}
                    >
                        Edit
                    </button>
                </div>
                <div className={styles.reviewSection}>
                    <div className={styles.formRow}>
                        <div className={styles.formGroup}>
                            <strong>Current Employer:</strong> {getDisplayValue(formData.income?.currentEmployerName)}
                        </div>
                        <div className={styles.formGroup}>
                            <strong>Position:</strong> {getDisplayValue(formData.income?.currentPosition)}
                        </div>
                        <div className={styles.formGroup}>
                            <strong>Employment Status:</strong> {formData.income?.currentEmployment ? 'Currently Employed' : 'Not Currently Employed'}
                        </div>
                    </div>
                    <div className={styles.formRow}>
                        <div className={styles.formGroup}>
                            <strong>Base Salary:</strong> {formatCurrency(formData.income?.currentBaseSalary)}
                        </div>
                        <div className={styles.formGroup}>
                            <strong>Overtime:</strong> {formatCurrency(formData.income?.currentOvertime)}
                        </div>
                        <div className={styles.formGroup}>
                            <strong>Bonus:</strong> {formatCurrency(formData.income?.currentBonus)}
                        </div>
                    </div>
                    {formData.income?.add1Emplyment && (
                        <div className={styles.formRow}>
                            <div className={styles.formGroup}>
                                <strong>Additional Employer:</strong> {getDisplayValue(formData.income?.add1EmployerName)}
                            </div>
                            <div className={styles.formGroup}>
                                <strong>Additional Position:</strong> {getDisplayValue(formData.income?.add1Position)}
                            </div>
                            <div className={styles.formGroup}>
                                <strong>Additional Base Salary:</strong> {formatCurrency(formData.income?.add1BaseSalary)}
                            </div>
                        </div>
                    )}
                </div>

                {/* Assets & Liabilities */}
                <div className={styles.formTitle}>
                    <h3>Assets & Liabilities</h3>
                    <button
                        type="button"
                        className="editButton"
                        onClick={() => handleEdit('assets-liabilities')}
                        style={{ float: 'right', fontSize: '12px', padding: '4px 8px' }}
                    >
                        Edit
                    </button>
                </div>
                <div className={styles.reviewSection}>
                    <div className={styles.formRow}>
                        <div className={styles.formGroup}>
                            <strong>Bank Account 1:</strong> {getDisplayValue(formData['assets-liabilities']?.bankAccount1Type)} - {formatCurrency(formData['assets-liabilities']?.bankAccount1Value)}
                        </div>
                        <div className={styles.formGroup}>
                            <strong>Bank Account 2:</strong> {getDisplayValue(formData['assets-liabilities']?.bankAccount2Type)} - {formatCurrency(formData['assets-liabilities']?.bankAccount2Value)}
                        </div>
                    </div>
                    <div className={styles.formRow}>
                        <div className={styles.formGroup}>
                            <strong>Total Bank Assets:</strong> {formatCurrency(
                                (formData['assets-liabilities']?.bankAccount1Value || 0) +
                                (formData['assets-liabilities']?.bankAccount2Value || 0) +
                                (formData['assets-liabilities']?.bankAccount3Value || 0) +
                                (formData['assets-liabilities']?.bankAccount4Value || 0) +
                                (formData['assets-liabilities']?.bankAccount5Value || 0)
                            )}
                        </div>
                        <div className={styles.formGroup}>
                            <strong>Other Assets:</strong> {formData['assets-liabilities']?.otherAssets ? 'Yes' : 'No'}
                        </div>
                        <div className={styles.formGroup}>
                            <strong>Liabilities:</strong> {formData['assets-liabilities']?.liabilities ? 'Yes' : 'No'}
                        </div>
                    </div>
                </div>

                {/* Real Estate */}
                <div className={styles.formTitle}>
                    <h3>Real Estate</h3>
                    <button
                        type="button"
                        className="editButton"
                        onClick={() => handleEdit('real-estate')}
                        style={{ float: 'right', fontSize: '12px', padding: '4px 8px' }}
                    >
                        Edit
                    </button>
                </div>
                <div className={styles.reviewSection}>
                    <div className={styles.formRow}>
                        <div className={styles.formGroup}>
                            <strong>Owns Real Estate:</strong> {formData['real-estate']?.doesNotOwnRealEstate ? 'No' : 'Yes'}
                        </div>
                        {!formData['real-estate']?.doesNotOwnRealEstate && formData['real-estate']?.property1Street && (
                            <>
                                <div className={styles.formGroup}>
                                    <strong>Property 1 Address:</strong> {[
                                        formData['real-estate']?.property1Street,
                                        formData['real-estate']?.property1City,
                                        formData['real-estate']?.property1State,
                                        formData['real-estate']?.property1Zip
                                    ].filter(Boolean).join(', ')}
                                </div>
                                <div className={styles.formGroup}>
                                    <strong>Property 1 Value:</strong> {formatCurrency(formData['real-estate']?.property1PropertyValue)}
                                </div>
                            </>
                        )}
                    </div>
                </div>

                {/* Loan & Property Information */}
                <div className={styles.formTitle}>
                    <h3>Loan & Property Information</h3>
                    <button
                        type="button"
                        className="editButton"
                        onClick={() => handleEdit('loan-property')}
                        style={{ float: 'right', fontSize: '12px', padding: '4px 8px' }}
                    >
                        Edit
                    </button>
                </div>
                <div className={styles.reviewSection}>
                    <div className={styles.formRow}>
                        <div className={styles.formGroup}>
                            <strong>Loan Amount:</strong> {formatCurrency(formData['loan-property']?.loanAmount)}
                        </div>
                        <div className={styles.formGroup}>
                            <strong>Loan Purpose:</strong> {getDisplayValue(formData['loan-property']?.loanPurpose)}
                        </div>
                        <div className={styles.formGroup}>
                            <strong>Property Value:</strong> {formatCurrency(formData['loan-property']?.propertyValue)}
                        </div>
                    </div>
                    <div className={styles.formRow}>
                        <div className={styles.formGroup} style={{ width: '60%' }}>
                            <strong>Property Address:</strong> {getDisplayValue(
                                [formData['loan-property']?.propertyStreet,
                                formData['loan-property']?.propertyCity,
                                formData['loan-property']?.propertyState,
                                formData['loan-property']?.propertyZip].filter(Boolean).join(', ')
                            )}
                        </div>
                        <div className={styles.formGroup}>
                            <strong>Occupancy:</strong> {getDisplayValue(formData['loan-property']?.occupancy)}
                        </div>
                        <div className={styles.formGroup}>
                            <strong>Number of Units:</strong> {formData['loan-property']?.numberOfUnits || 1}
                        </div>
                    </div>
                </div>

                {/* Declarations Summary */}
                <div className={styles.formTitle}>
                    <h3>Declarations Summary</h3>
                    <button
                        type="button"
                        className="editButton"
                        onClick={() => handleEdit('declarations')}
                        style={{ float: 'right', fontSize: '12px', padding: '4px 8px' }}
                    >
                        Edit
                    </button>
                </div>
                <div className={styles.reviewSection}>
                    <div className={styles.formRow}>
                        <div className={styles.formGroup}>
                            <strong>Primary Residence:</strong> {getDisplayValue(formData.declarations?.occupyAsPrimaryResidence, 'Not answered')}
                        </div>
                        <div className={styles.formGroup}>
                            <strong>Borrowing Money:</strong> {getDisplayValue(formData.declarations?.borrowingMoney, 'Not answered')}
                        </div>
                        <div className={styles.formGroup}>
                            <strong>Outstanding Judgments:</strong> {getDisplayValue(formData.declarations?.outstandingJudgments, 'Not answered')}
                        </div>
                    </div>
                    <div className={styles.formRow}>
                        <div className={styles.formGroup}>
                            <strong>Bankruptcy History:</strong> {getDisplayValue(formData.declarations?.declaredBankruptcy, 'Not answered')}
                        </div>
                        <div className={styles.formGroup}>
                            <strong>Property Foreclosed:</strong> {getDisplayValue(formData.declarations?.propertyForeclosed, 'Not answered')}
                        </div>
                        <div className={styles.formGroup}>
                            <strong>Currently Delinquent:</strong> {getDisplayValue(formData.declarations?.currentlyDelinquent, 'Not answered')}
                        </div>
                    </div>
                </div>

                {/* Military Service */}
                <div className={styles.formTitle}>
                    <h3>Military Service</h3>
                    <button
                        type="button"
                        className="editButton"
                        onClick={() => handleEdit('military-service')}
                        style={{ float: 'right', fontSize: '12px', padding: '4px 8px' }}
                    >
                        Edit
                    </button>
                </div>
                <div className={styles.reviewSection}>
                    <div className={styles.formRow}>
                        <div className={styles.formGroup}>
                            <strong>Military Service:</strong> {getDisplayValue(formData['military-service']?.everServedInMilitary, 'Not answered')}
                        </div>
                        {formData['military-service']?.everServedInMilitary === 'YES' && (
                            <>
                                <div className={styles.formGroup}>
                                    <strong>Currently Serving:</strong> {formData['military-service']?.currentlyServingActiveDuty ? 'Yes' : 'No'}
                                </div>
                                <div className={styles.formGroup}>
                                    <strong>Retired/Discharged:</strong> {formData['military-service']?.currentlyRetiredDischarged ? 'Yes' : 'No'}
                                </div>
                            </>
                        )}
                    </div>
                </div>

                {/* Demographics */}
                <div className={styles.formTitle}>
                    <h3>Demographics</h3>
                    <button
                        type="button"
                        className="editButton"
                        onClick={() => handleEdit('demographics')}
                        style={{ float: 'right', fontSize: '12px', padding: '4px 8px' }}
                    >
                        Edit
                    </button>
                </div>
                <div className={styles.reviewSection}>
                    <div className={styles.formRow}>
                        <div className={styles.formGroup}>
                            <strong>Ethnicity:</strong> {
                                formData.demographics?.ethnicityDoNotWish ? 'Prefer not to answer' :
                                    formData.demographics?.ethnicityHispanicLatino ? 'Hispanic or Latino' :
                                        formData.demographics?.ethnicityNotHispanicLatino ? 'Not Hispanic or Latino' :
                                            'Not specified'
                            }
                        </div>
                        <div className={styles.formGroup}>
                            <strong>Race:</strong> {
                                formData.demographics?.raceDoNotWish ? 'Prefer not to answer' :
                                    [
                                        formData.demographics?.raceWhite && 'White',
                                        formData.demographics?.raceBlackAfricanAmerican && 'Black or African American',
                                        formData.demographics?.raceAsian && 'Asian',
                                        formData.demographics?.raceAmericanIndianAlaskaNative && 'American Indian or Alaska Native',
                                        formData.demographics?.raceNativeHawaiianPacificIslander && 'Native Hawaiian or Other Pacific Islander'
                                    ].filter(Boolean).join(', ') || 'Not specified'
                            }
                        </div>
                        <div className={styles.formGroup}>
                            <strong>Sex:</strong> {
                                formData.demographics?.sexDoNotWish ? 'Prefer not to answer' :
                                    formData.demographics?.sexFemale ? 'Female' :
                                        formData.demographics?.sexMale ? 'Male' :
                                            'Not specified'
                            }
                        </div>
                    </div>
                </div>

                {/* Acknowledgements Summary */}
                <div className={styles.formTitle}>
                    <h3>Acknowledgements</h3>
                    <button
                        type="button"
                        className="editButton"
                        onClick={() => handleEdit('acknowledgments')}
                        style={{ float: 'right', fontSize: '12px', padding: '4px 8px' }}
                    >
                        Edit
                    </button>
                </div>
                <div className={styles.reviewSection}>
                    <div className={styles.formRow}>
                        <div className={styles.formGroup}>
                            <strong>Electronic Signature Intent:</strong> {formData.acknowledgments?.intendToSignElectronically ? 'Yes' : 'No'}
                        </div>
                        <div className={styles.formGroup}>
                            <strong>Electronic Records Agreement:</strong> {formData.acknowledgments?.agreeToElectronicRecords ? 'Yes' : 'No'}
                        </div>
                        <div className={styles.formGroup}>
                            <strong>Application Accuracy Acknowledged:</strong> {formData.acknowledgments?.acknowledgeApplicationAccuracy ? 'Yes' : 'No'}
                        </div>
                    </div>
                    <div className={styles.formRow}>
                        <div className={styles.formGroup}>
                            <strong>Borrower Signature:</strong> {getDisplayValue(formData.acknowledgments?.borrowerSignature)}
                        </div>
                        <div className={styles.formGroup}>
                            <strong>Signature Date:</strong> {getDisplayValue(formData.acknowledgments?.borrowerSignatureDate)}
                        </div>
                        {formData.acknowledgments?.additionalBorrowerSignature && (
                            <div className={styles.formGroup}>
                                <strong>Co-Borrower Signature:</strong> {getDisplayValue(formData.acknowledgments?.additionalBorrowerSignature)}
                            </div>
                        )}
                    </div>
                </div>

                {/* Final Submission */}
                <div className={styles.formTitle}>
                    <h3>Final Submission</h3>
                </div>
                <div className={styles.reviewSection}>
                    <div className={styles.formRow}>
                        <div className={styles.formGroup} style={{ width: '100%' }}>
                            <p><strong>Important:</strong> By completing the sections below and clicking "Submit Application", you are electronically signing and submitting your loan application. Please ensure all information is accurate and complete.</p>
                        </div>
                    </div>

                    <div className={styles.formRow}>
                        <div className={styles.formGroup} style={{ width: '100%' }}>
                            <label style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', marginBottom: '15px' }}>
                                <input
                                    type="checkbox"
                                    name="finalReview"
                                    checked={localData.finalReview || false}
                                    onChange={handleInputChange}
                                    style={{ marginTop: '2px' }}
                                />
                                <span>I have reviewed all sections of this application and confirm that all information provided is true and accurate to the best of my knowledge.</span>
                            </label>
                        </div>
                    </div>

                    <div className={styles.formRow}>
                        <div className={styles.formGroup} style={{ width: '100%' }}>
                            <label style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', marginBottom: '15px' }}>
                                <input
                                    type="checkbox"
                                    name="certificationAccepted"
                                    checked={localData.certificationAccepted || false}
                                    onChange={handleInputChange}
                                    style={{ marginTop: '2px' }}
                                />
                                <span>I understand that any misrepresentation may result in denial of my loan application or legal consequences, and I agree to all terms and conditions outlined in this application.</span>
                            </label>
                        </div>
                    </div>

                    <div className={styles.formRow}>
                        <div className={styles.formGroup} style={{ width: '60%' }}>
                            <label htmlFor="electronicSignature" style={{ fontWeight: 'bold', marginBottom: '5px', display: 'block' }}>
                                Electronic Signature (Type your full legal name):
                            </label>
                            <input
                                type="text"
                                name="electronicSignature"
                                value={localData.electronicSignature || ''}
                                onChange={handleInputChange}
                                placeholder="Type your full legal name here"
                                style={{
                                    borderBottom: '2px solid #000',
                                    borderTop: 'none',
                                    borderLeft: 'none',
                                    borderRight: 'none',
                                    backgroundColor: 'transparent',
                                    padding: '5px 0',
                                    fontSize: '16px',
                                    width: '100%'
                                }}
                                required
                            />
                        </div>
                        <div className={styles.formGroup} style={{ width: '30%' }}>
                            <label style={{ fontWeight: 'bold', marginBottom: '5px', display: 'block' }}>
                                Date:
                            </label>
                            <span style={{ fontSize: '16px' }}>
                                {formatPacificDateOrDateOnly(new Date(), {
                                    month: '2-digit',
                                    day: '2-digit',
                                    year: 'numeric',
                                })}
                            </span>
                        </div>
                    </div>
                </div>

                <div className={styles.formActions}>
                    <button className='actionButton' style={style} onClick={moveToPreviousPage}>
                        <FontAwesomeIcon icon='arrow-left-long' /> Previous
                    </button>
                    <button
                        className='actionButton'
                        onClick={handleSubmit}
                        style={{
                            backgroundColor: localData.finalReview && localData.certificationAccepted && localData.electronicSignature ? '#28a745' : '#6c757d',
                            fontWeight: 'bold',
                            cursor: localData.finalReview && localData.certificationAccepted && localData.electronicSignature ? 'pointer' : 'not-allowed'
                        }}
                        disabled={!localData.finalReview || !localData.certificationAccepted || !localData.electronicSignature}
                    >
                        Submit Application
                    </button>
                </div>
                <div className={styles.formActions}>
                    <button
                        className='actionButton'
                        onClick={() => setShowDeleteModal(true)}
                        style={{ backgroundColor: 'var(--danger)' }}
                    >
                        Reset Application
                    </button>
                </div>
            </div>
            {showDeleteModal && (
                <ConfirmModal
                    data={{
                        title: "Reset Application",
                        message: `Are you sure you want to reset this application?`
                    }}
                    onConfirm={() => {
                        resetForm();
                        setShowDeleteModal(false);
                    }}
                    onCancel={() => setShowDeleteModal(false)}
                />
            )}
        </>
    );
};

export default ReviewSubmit;
