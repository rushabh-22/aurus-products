
import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { Calendar, Users, Lock, Globe, MapPin, CheckCircle, Trophy, AlertCircle, Info } from 'lucide-react';
import { useForm, useFormNavigation } from '@/context/1003FormContext';
import DOBField from '../DataValidation/DOBField';
import SexField from '../DataValidation/SexField';
import SSNField from '../DataValidation/SSNField';
import CitizenshipField from '../DataValidation/CitizenshipField';
import AddressField from '../DataValidation/AddressField';
import styles from '@/styles/1003.module.css';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faArrowRightLong } from '@fortawesome/free-solid-svg-icons';
import { isIdentifyingDocumentFile } from '@/utils/borrowerIdentitySelection';
import { getPendingReviewConflicts } from '@/utils/reviewConflicts';
import { findBorrowerForReviewItem, normalizeReviewFieldName } from '@/utils/reviewDataConflictOptions';
import { isBorrowerRole, normalizeBorrowerRole } from '@/utils/borrowerNames';
import { findBorrowerForExtractedData } from '@/utils/reviewBorrowerMatching';

const allSections = [
  { id: 'dob', label: 'Date of Birth', icon: Calendar, description: 'Your birth date', dataKey: 'dob' },
  { id: 'sex', label: 'Sex/Gender', icon: Users, description: 'Gender identity', dataKey: 'sex' },
  { id: 'ssn', label: 'Social Security', icon: Lock, description: 'SSN information', dataKey: 'ssn' },
  { id: 'citizenship', label: 'Citizenship', icon: Globe, description: 'Citizenship status', dataKey: 'citizenship' },
  { id: 'address', label: 'Address', icon: MapPin, description: 'Residential address', dataKey: 'address' }
];

const DOB_FIELD_NAMES = [
  'dob',
  'dateOfBirth',
  'DateOfBirth',
  'Date of Birth',
  'DOB',
  'BirthDate',
  'Birth Date',
  'Birthdate',
];

const SSN_FIELD_NAMES = [
  'ssn',
  'SSN',
  'socialSecurityNumber',
  'SocialSecurityNumber',
  'Social Security Number',
  'EmployeeSSN',
  'Employee SSN',
];

export default function SidebarFormNav() {
  const {
    extractedData,
    loanID,
    borrowersInfo,
    files,
    formData,
    pageStatuses,
    batchUpdatePages,
  } = useForm();
  const [activeSection, setActiveSection] = useState('');
  const [validatedSections, setValidatedSections] = useState({});
  const [validationComplete, setValidationComplete] = useState(false);
  const [showValidationWarning, setShowValidationWarning] = useState(false);
  const [activeBorrower, setActiveBorrower] = useState(null);
  const reviewBorrowers = useMemo(
    () => (borrowersInfo || [])
      .map((borrower) => ({
        ...borrower,
        name: String(borrower?.name || '').trim(),
        role: normalizeBorrowerRole(borrower?.role),
      }))
      .filter((borrower) => borrower.name && isBorrowerRole(borrower.role)),
    [borrowersInfo]
  );

      const { setCurrentPage } = useFormNavigation();
  const validationStorageKey = useMemo(
    () => loanID ? `validationState:v1:${loanID}` : 'validationState:v1',
    [loanID]
  );
  const borrowerLocksKey = useMemo(
    () => `validationLocksByBorrower:v1:${loanID || 'unknown-loan'}`,
    [loanID]
  );
  const identitySignature = useMemo(() => {
    if (!reviewBorrowers || reviewBorrowers.length === 0) return 'none';
    return JSON.stringify(
      [...reviewBorrowers]
        .map(({ name = '', role = 'unknown' }) => ({
          name: name.trim().toLowerCase(),
          role,
        }))
        .sort((a, b) => (a.name.localeCompare(b.name) || a.role.localeCompare(b.role)))
    );
  }, [reviewBorrowers]);

  const defaultBorrower = useMemo(() => {
    if (!reviewBorrowers?.length) return null;
    const primaryBorrower = reviewBorrowers.find((borrower) => borrower.role === 'primary_borrower');
    return primaryBorrower?.name || reviewBorrowers[0].name;
  }, [reviewBorrowers]);

  const hasSubmittedIdentifyingDocuments = useMemo(() => {
    return (files || []).some(
      (file) => file?.status === 'completed' && isIdentifyingDocumentFile(file)
    );
  }, [files]);

  useEffect(() => {
    if (!reviewBorrowers?.length) {
      if (activeBorrower !== null) setActiveBorrower(null);
      return;
    }

    const activeBorrowerExists = reviewBorrowers.some((borrower) => borrower.name === activeBorrower);
    if (!activeBorrower || !activeBorrowerExists) {
      setActiveBorrower(defaultBorrower);
    }
  }, [reviewBorrowers, activeBorrower, defaultBorrower]);

  
  // Load validation state from localStorage on mount
  useEffect(() => {
    try {
      const savedState = localStorage.getItem(validationStorageKey);
      if (savedState) {
        const parsedState = JSON.parse(savedState);
        if (!parsedState.identitySignature || parsedState.identitySignature === identitySignature) {
          const { validatedSections: saved, isComplete } = parsedState;
          setValidatedSections(saved || {});
          setValidationComplete(!!isComplete);
          return;
        }
      }
      setValidatedSections({});
      setValidationComplete(false);
      setActiveSection('');
    } catch (error) {
      console.error('Error loading validation state:', error);
      setValidatedSections({});
      setValidationComplete(false);
      setActiveSection('');
    }
  }, [validationStorageKey, identitySignature]);

  // Save validation state to localStorage whenever it changes
  useEffect(() => {
    try {
      localStorage.setItem(validationStorageKey, JSON.stringify({
        validatedSections,
        isComplete: validationComplete,
        identitySignature
      }));
    } catch (error) {
      console.error('Error saving validation state:', error);
    }
  }, [validatedSections, validationComplete, validationStorageKey, identitySignature]);

  // Per-borrower per-section validation locks (persisted)
  // Shape: { [sectionId]: { [borrowerIdentity]: true } }
  const [validatedBorrowersBySection, setValidatedBorrowersBySection] = useState({});

  useEffect(() => {
    try {
      const savedPageLocks = pageStatuses?.validationLocks;
      if (savedPageLocks && typeof savedPageLocks === 'object') {
        setValidatedBorrowersBySection(savedPageLocks);
        return;
      }

      const saved = localStorage.getItem(borrowerLocksKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        const locks = parsed?.locks ?? parsed;
        if (!parsed?.identitySignature || parsed.identitySignature === identitySignature) {
          setValidatedBorrowersBySection(locks || {});
          return;
        }
      }
      setValidatedBorrowersBySection({});
    } catch (e) {
      console.error('Error loading borrower validation locks:', e);
      setValidatedBorrowersBySection({});
    }
  }, [borrowerLocksKey, identitySignature, pageStatuses?.validationLocks]);

  useEffect(() => {
    try {
      localStorage.setItem(borrowerLocksKey, JSON.stringify({
        identitySignature,
        locks: validatedBorrowersBySection
      }));
    } catch (e) {
      console.error('Error saving borrower validation locks:', e);
    }
  }, [validatedBorrowersBySection, borrowerLocksKey, identitySignature]);

  const setBorrowerValidated = useCallback((sectionId, borrowerIdentity) => {
    setValidatedBorrowersBySection(prev => {
      const next = {
        ...prev,
        [sectionId]: {
          ...(prev?.[sectionId] || {}),
          [borrowerIdentity]: true
        }
      };
      if (typeof batchUpdatePages === 'function') {
        batchUpdatePages({ validationLocks: next });
      }
      return next;
    });
  }, [batchUpdatePages]);

    const sectionsWithData = useMemo(() => {
    if (!extractedData && !formData?.['review-submit']) return [];
    
    const dataKeyMap = {
      dob: DOB_FIELD_NAMES,
      sex: 'sex',
      ssn: SSN_FIELD_NAMES,
      citizenship: 'citizenship',
      address: [
        'address',
        'Address',
        'borrower_address',
        'BorrowerAddress',
        'AccountHolderAddress',
        'account_holder_address',
        'EmployeeAddress',
        'employee_address',
        'EmployerAddress',
        'mailingAddress',
        'MailingAddress'
      ]
    };
    const reviewFieldMap = {
      dob: DOB_FIELD_NAMES,
      sex: ['sex', 'gender'],
      ssn: SSN_FIELD_NAMES,
      citizenship: ['citizenship'],
      address: dataKeyMap.address,
    };
    const pendingReviewFields = new Set(
      getPendingReviewConflicts(formData?.['review-submit'])
        .filter((item) => findBorrowerForReviewItem(item, reviewBorrowers))
        .map((item) => normalizeReviewFieldName(item?.apply?.field || item?.field))
    );

    return allSections.filter(section => {
      const keyToCheck = dataKeyMap[section.id];
      const reviewFieldMatch = (reviewFieldMap[section.id] || [])
        .some((fieldName) => pendingReviewFields.has(normalizeReviewFieldName(fieldName)));
      if (reviewFieldMatch) return true;
      
      return Object.entries(extractedData || {}).some(([fileId, data]) => {
        const matchesReviewBorrower = Boolean(
          findBorrowerForExtractedData(reviewBorrowers, fileId, data)
        );

        if (!matchesReviewBorrower) return false;

        if (Array.isArray(keyToCheck)) {
          return keyToCheck.some(key => data[key] && String(data[key]).trim() !== '');
        }
        // Allow manual entry sections even when extracted docs are missing.
        if (section.id === 'citizenship' || section.id === 'sex') return true;
        return data[keyToCheck] && String(data[keyToCheck]).trim() !== '';
      });
    });
  }, [extractedData, formData, reviewBorrowers]);

  const markSectionValidated = useCallback((sectionId) => {
  setValidatedSections(prev => {
    const next = { ...prev, [sectionId]: true };

    // only consider sections that actually have data
    const requiredSectionIds = sectionsWithData.map(s => s.id);

    const isComplete = requiredSectionIds.every(id => next[id]);

    setValidationComplete(isComplete);
    return next;
  });
}, [sectionsWithData]);


   const allValidated = sectionsWithData.every(
  section => validatedSections[section.id]
);

  // Memoized callbacks for each section to prevent infinite renders
  const handleDOBBorrowerValidated = useCallback((borrowerIdentity) => {
    setBorrowerValidated('dob', borrowerIdentity);
  }, [setBorrowerValidated]);

  const handleDOBSectionValidated = useCallback(() => {
    markSectionValidated('dob');
  }, [markSectionValidated]);

  const handleSexBorrowerValidated = useCallback((borrowerIdentity) => {
    setBorrowerValidated('sex', borrowerIdentity);
  }, [setBorrowerValidated]);

  const handleSexSectionValidated = useCallback(() => {
    markSectionValidated('sex');
  }, [markSectionValidated]);

  const handleSSNBorrowerValidated = useCallback((borrowerIdentity) => {
    setBorrowerValidated('ssn', borrowerIdentity);
  }, [setBorrowerValidated]);

  const handleSSNSectionValidated = useCallback(() => {
    markSectionValidated('ssn');
  }, [markSectionValidated]);

  const handleCitizenshipBorrowerValidated = useCallback((borrowerIdentity) => {
    setBorrowerValidated('citizenship', borrowerIdentity);
  }, [setBorrowerValidated]);

  const handleCitizenshipSectionValidated = useCallback(() => {
    markSectionValidated('citizenship');
  }, [markSectionValidated]);

  const handleAddressBorrowerValidated = useCallback((borrowerIdentity) => {
    setBorrowerValidated('address', borrowerIdentity);
  }, [setBorrowerValidated]);

  const handleAddressSectionValidated = useCallback(() => {
    markSectionValidated('address');
  }, [markSectionValidated]);

  
  // Check which sections have data in extractedData


  // Set active section to first section with data on mount if validation not complete
  useEffect(() => {
    if (!validationComplete && sectionsWithData.length > 0 && !activeSection) {
      setActiveSection(sectionsWithData[0].id);
    }
  }, [sectionsWithData, activeSection, validationComplete]);
  
  
  // Field map with validated state passed to each field
  const FIELD_MAP = {
    dob: (
      <DOBField 
        validatedSections={validatedSections}
        validatedBorrowers={validatedBorrowersBySection?.dob || {}}
        onBorrowerValidated={handleDOBBorrowerValidated}
        onSectionValidated={handleDOBSectionValidated}
         activeBorrower={activeBorrower}
  onBorrowerChange={setActiveBorrower}
      />
    ),
    sex: (
      <SexField 
        validatedSections={validatedSections}
        validatedBorrowers={validatedBorrowersBySection?.sex || {}}
        onBorrowerValidated={handleSexBorrowerValidated}
        onSectionValidated={handleSexSectionValidated}
        activeBorrower={activeBorrower}
  onBorrowerChange={setActiveBorrower}
      />
    ),
    ssn: (
      <SSNField 
        validatedSections={validatedSections}
        validatedBorrowers={validatedBorrowersBySection?.ssn || {}}
        onBorrowerValidated={handleSSNBorrowerValidated}
        onSectionValidated={handleSSNSectionValidated}
        activeBorrower={activeBorrower}
  onBorrowerChange={setActiveBorrower}
      />
    ),
    citizenship: (
      <CitizenshipField 
        validatedSections={validatedSections}
        validatedBorrowers={validatedBorrowersBySection?.citizenship || {}}
        onBorrowerValidated={handleCitizenshipBorrowerValidated}
        onSectionValidated={handleCitizenshipSectionValidated}
         activeBorrower={activeBorrower}
  onBorrowerChange={setActiveBorrower}
      />
    ),
    address: (
      <AddressField 
        validatedSections={validatedSections}
        validatedBorrowers={validatedBorrowersBySection?.address || {}}
        onBorrowerValidated={handleAddressBorrowerValidated}
        onSectionValidated={handleAddressSectionValidated}
         activeBorrower={activeBorrower}
  onBorrowerChange={setActiveBorrower}
      />
    )
  };


  const sectionStatus = (sectionId) => {
    if (validatedSections[sectionId]) return 'validated';
    if (sectionsWithData.some(s => s.id === sectionId)) return 'pending';
    return 'missing';
  };

  if (!hasSubmittedIdentifyingDocuments) {
    return (
      <div className={`${styles.fileInfoContainer} flex w-full [&>*]:flex-1`}>
        <div className='flex flex-col h-full'>
          <div className="pl-6 pt-4 text-text-primary border-b border-slate-700/50 relative">
            <h2 className={styles.formTitle}>Review Data</h2>
          </div>
          <div className="flex-1 flex flex-col items-center justify-center p-8 bg-bg-primary">
            <div className="text-center animate-fadeIn max-w-md">
              <div className="mb-4 flex justify-center">
                <div className="bg-amber-100 p-4 rounded-full">
                  <AlertCircle size={40} className="text-amber-600" />
                </div>
              </div>
              <h3 className="text-xl font-bold text-text-primary mb-2">
                Identifying Document Required
              </h3>
              <p className="text-teritary mb-4 text-sm">
                Please upload an identification document (e.g. driver&apos;s license, passport) before we can proceed with the other documents.
              </p>
              <div className="bg-bg-secondary border-l-4 border-primary p-4 rounded mb-4 text-left">
                <p className="text-sm text-text-primary mb-2">
                  <span className="font-semibold text-teritary">Action Required:</span>
                </p>
                <ul className="text-sm text-text-primary space-y-1 ml-4 list-disc">
                  <li>Upload at least one identifying document for the borrower</li>
                  <li>Process the uploaded files so identity data can be extracted</li>
                  <li>Return to validation after the identifying document appears in processed files</li>
                </ul>
              </div>
              <p className="text-xs text-slate-500">
                Validation is blocked until an identifying document is submitted.
              </p>
            </div>
          </div>
        </div>
        <style jsx>{`
          @keyframes fadeIn {
            from {
              opacity: 0;
              transform: translateY(8px);
            }
            to {
              opacity: 1;
              transform: translateY(0);
            }
          }

          .animate-fadeIn {
            animation: fadeIn 300ms ease-out;
          }
        `}</style>
      </div>
    );
  }

  return (
<div className={`${styles.fileInfoContainer} flex w-full [&>*]:flex-1`}>  
     <div className=' flex flex-col h-full'>
        <div className="pl-6 pt-4 text-text-primary border-b border-slate-700/50 relative">
          <h2 className={styles.formTitle}>Review Data</h2>
          
          {/* One-time validation warning icon */}
          {!validationComplete && (
            <div 
              className="absolute right-4 top-4 cursor-help"
              onMouseEnter={() => setShowValidationWarning(true)}
              onMouseLeave={() => setShowValidationWarning(false)}
            >
              <Info size={20} className="text-amber-500 hover:text-amber-600 transition-colors" />
              
              {/* Tooltip */}
              {showValidationWarning && (
                <div className="absolute right-0 top-8 z-50 w-64 bg-amber-50 border border-amber-200 rounded-lg shadow-lg p-3 animate-fadeIn">
                  <div className="flex items-start gap-2">
                    <AlertCircle size={16} className="text-amber-600 flex-shrink-0 mt-0.5" />
                    <div>
                      <p className="text-xs font-semibold text-amber-800">One-Time Validation</p>
                      <p className="text-xs text-amber-700 mt-1">
                        Validation can only be done once. Please review all information carefully before confirming.
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
        <div className='flex flex-row w-full h-full'>
           <div
        className={` w-64 transition-all  flex rounded-bl-lg flex-col duration-300 ease-in-out overflow-hidden text-primary-dark `}
      >
        {/* Sidebar Navigation - Show all sections */}
        {!validationComplete ? (
          <>
            <nav className="flex flex-col overflow-y-auto py-4 px-4 space-y-2 scrollbar-hide">
              {allSections.map((section) => {
                const Icon = section.icon;
                const isActive = activeSection === section.id;
                const status = sectionStatus(section.id);
                const isValidated = status === 'validated';
                const isMissing = status === 'missing';

                return (
                  <button
                    key={section.id}
                    onClick={() => {
                      if (!isMissing || isValidated) {
                        setActiveSection(section.id);
                      }
                    }}
                    disabled={isMissing && !isValidated}
                    className={`w-full text-left px-4 py-3 rounded-xl transition-all duration-200 group relative ${
                      isActive
                        ? 'bg-slate-700/10 text-slate-900 shadow-lg shadow-white/10'
                        : isMissing && !isValidated
                        ? 'text-slate-400 cursor-not-allowed opacity-60'
                        : 'text-white hover:bg-slate-700/10 hover:text-white cursor-pointer'
                    }`}
                  >
                    <div className="flex items-center gap-3 flex-row justify-center">
                      <div className="relative">
                        <Icon
                          size={22}
                          className={`mt-0.5 flex-shrink-0 transition-transform duration-200 ${
                            isActive ? 'text-primary scale-110' : isMissing && !isValidated ? 'text-slate-400' : 'text-text-secondary group-hover:scale-110'
                          }`}
                        />
                        {isValidated && (
                          <CheckCircle 
                            size={14} 
                            className="absolute -bottom-1 -right-1 text-green-500 bg-white rounded-full"
                          />
                        )}
                        {isMissing && !isValidated && (
                          <AlertCircle 
                            size={14} 
                            className="absolute -bottom-1 -right-1 text-amber-500 bg-white rounded-full"
                          />
                        )}
                      </div>
                      <div className="flex-1">
                        <p className={`font-semibold text-sm ${isActive ? 'text-primary' : isMissing && !isValidated ? 'text-slate-400' : ' text-text-secondary'}`}>
                          {section.label}
                        </p>
                        {!validationComplete && (
                          <p className={`text-[10px] ${isValidated ? 'text-green-600' : isMissing ? 'text-amber-500' : 'text-slate-500'}`}>
                            {isValidated ? 'Validated' : isMissing ? 'Missing' : 'Pending'}
                          </p>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </nav>
          </>
        ) : (
          <div className="flex flex-col h-full border-r-2  items-center justify-center py-8 px-4 text-center">
            <CheckCircle size={40} className=" text-primary mb-3" />
            <div className="text-text-primary  font-semibold text-sm">Validation Complete</div>
            <div className="text-xs text-text-secondary mt-1">All fields confirmed</div>
          </div>
        )}
      </div>

      {/* Main Content */}
      <div className="flex-1 flex flex-col overflow-hidden ">
        <div className="flex-1 overflow-y-auto scrollbar-hide">
          {validationComplete ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8">
              <div className="text-center animate-fadeIn">
                <h3 className="text-2xl font-bold text-text-primary mb-2">
                  Loan Info, User Verified !!
                </h3>
                <p className="text-text-secondary mb-6 text-sm">
                  All sections have been successfully verified
                </p>
                <div className="flex flex-wrap gap-2 justify-center mb-8">
                  {allSections.map(section => (
                    <div key={section.id} className="flex items-center gap-1.5 bg-bg-newP  px-3 py-1.5 rounded-lg">
                      <CheckCircle size={14} className="text-bg-main flex-shrink-0" />
                      <span className="text-xs font-medium text-bg-main">{section.label}</span>
                    </div>
                  ))}
                </div>
            
                {reviewBorrowers.length > 0 && (
                <div className=' flex flex-row justify-center items-center'>
                    {/* {!visibleIdentities.filter(item => item.role === 'unknown').length && 
                        ( */}
                                <button
                                    className='actionButton mt-2'
                                    onClick={() => setCurrentPage('borrower-info')}
                                >
                                    Proceed to Borrower Info Section
                                    <FontAwesomeIcon icon={faArrowRightLong} />
                                </button>
                        {/* )
                    } */}
                </div>
            )}
              </div>
            </div>
          ) : activeSection ? (
            <>
              {sectionStatus(activeSection) === 'missing' ? (
                <div className="flex-1 flex flex-col items-center justify-center p-8 bg-bg-primary">
                  <div className="text-center animate-fadeIn max-w-md">
                    <div className="mb-4 flex justify-center">
                      <div className="bg-amber-100 p-4 rounded-full">
                        <AlertCircle size={40} className="text-amber-600" />
                      </div>
                    </div>
                    <h3 className="text-xl font-bold text-text-primary mb-2">
                      Missing Document
                    </h3>
                    <p className="text-teritary mb-4 text-sm">
                      No data found for <span className="font-semibold">{allSections.find(s => s.id === activeSection)?.label}</span>
                    </p>
                    <div className="bg-bg-secondary border-l-4 border-primary p-4 rounded mb-4 text-left">
                      <p className="text-sm text-text-primary mb-2">
                        <span className="font-semibold text-teritary">Action Required:</span>
                      </p>
                      <ul className="text-sm text-text-primary space-y-1 ml-4 list-disc">
                        <li>Upload relevant documents containing {allSections.find(s => s.id === activeSection)?.label.toLowerCase()}</li>
                        <li>Ensure the document is clear and readable</li>
                        <li>Our system will extract and validate the information</li>
                      </ul>
                    </div>
                    <p className="text-xs whitespace-nowrap text-slate-500">
                      Once you upload the required documents, this field will be available for validation
                    </p>
                  </div>
                </div>
              ) : (
                <div className="flex-1 overflow-auto scrollbar-hide">
                  <div className="animate-fadeIn w-full p-4">
                    <div className=" max-w-4xl w-full">
                      {FIELD_MAP[activeSection]}
                    </div>
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="flex-1 flex flex-col bg-bg-primary h-full items-center justify-center p-8">
              <div className="text-center animate-fadeIn">
                <div className="mb-4 flex justify-center">
                  <div className="bg-bg-tertiary p-4 rounded-full">
                    <AlertCircle size={40} className="text-text-primary" />
                  </div>
                </div>
                <h3 className="text-lg font-bold text-text-primary mb-2">
                  No Documents to Validate
                </h3>
                <p className="text-slate-600 text-sm">
                  Upload documents to begin validation
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
        </div>
     </div>

      <style jsx>{`
        @keyframes fadeIn {
          from {
            opacity: 0;
            transform: translateY(8px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }

        .animate-fadeIn {
          animation: fadeIn 300ms ease-out;
        }

        .scrollbar-hide::-webkit-scrollbar {
          display: none;
        }
        .scrollbar-hide {
          -ms-overflow-style: none;
          scrollbar-width: none;
        }
      `}</style>
    </div>
  );
}
