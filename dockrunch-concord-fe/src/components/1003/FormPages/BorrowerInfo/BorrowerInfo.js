import { useState, useEffect, useRef } from 'react';
import { useForm } from '@/context/1003FormContext';
import useDebouncedFormUpdate from '@/hooks/useDebouncedFormUpdate';
import NextBackButtons from '../../NextBackButtons';
import RequiredLabel from '../RequiredLabel';
import { US_StateNames } from '@/utils/lib';
import DatePicker from 'react-datepicker';
import useCurrencyFormat from '@/hooks/useCurrencyFormat';
import useSSNParser from '@/hooks/useSSNParser';
import MailingAddress from './MailingAddress';
import ContactInfo from './ContactInfo';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faTrash, faPlus, faChevronDown } from '@fortawesome/free-solid-svg-icons';
import { useMemo } from 'react';
import SaveButton from '../../SaveButton';
import styles from './BorrowerInfo.module.css';
import { Check, PanelTopClose, User2Icon } from 'lucide-react';
import stylesgeneral from '@/styles/1003.module.css';
import {
  User,
  CreditCard,
  Heart,
  Users,
  Phone,
  Home,
  Mail
} from 'lucide-react';
import { toast } from 'react-toastify';
import {
  formatDateOnlyForDisplay,
  formatDateOnlyForStorage,
  parseDateOnlyForPicker,
} from '@/utils/dates';

const BorrowerInfo = () => {
  const {
    borrowersInfo,
    updateBorrower,
    markPageCompleted,
    moveToNextPage,
    loadingForm,
    fetchLoanData,
    loanID,
  } = useForm();

  const borrowersList = useMemo(() => {
    if (!Array.isArray(borrowersInfo)) return [];
    const sorted = [...borrowersInfo].sort((a, b) => {
      if (a.role === 'primary_borrower') return -1;
      if (b.role === 'primary_borrower') return 1;

      const aNum = a.role?.match(/\d+/) ? parseInt(a.role.match(/\d+/)[0]) : Infinity;
      const bNum = b.role?.match(/\d+/) ? parseInt(b.role.match(/\d+/)[0]) : Infinity;
      return aNum - bNum;
    });
    return sorted;
  }, [borrowersInfo]);

  const { formatCurrency, parseCurrency } = useCurrencyFormat();
  const { validateSSN, formatSSNForDisplay } = useSSNParser();

  const [activeBorrowerIndex, setActiveBorrowerIndex] = useState(0);
  const [expandedSection, setExpandedSection] = useState('personal');
  const activeBorrower = borrowersList[activeBorrowerIndex];

  useEffect(() => {
    if (!borrowersList.length) return;
    if (activeBorrowerIndex >= borrowersList.length) {
      setActiveBorrowerIndex(0);
    }
  }, [borrowersList, activeBorrowerIndex]);

  const getBorrowerInfoPage = (borrower) => {
    const info = borrower?.borrower_info || borrower?.borrowerInfo;
    const pageInfo = info && typeof info === 'object' && !Array.isArray(info)
      ? (Object.prototype.hasOwnProperty.call(info, 'borrower-info') ? info['borrower-info'] : info)
      : {};
    const merged = { ...(pageInfo || {}) };
    if (!merged.fullName && borrower?.name) {
      merged.fullName = borrower.name;
    }
    return merged;
  };

  const [localData, setLocalData] = useState(getBorrowerInfoPage(activeBorrower));
  const [isValid, setIsValid] = useState(true);
  const [dobText, setDobText] = useState('');
  const [expandedAddressIndex, setExpandedAddressIndex] = useState(null);
  const didInitDobText = useRef(false);

  const debouncedUpdateBorrower = useDebouncedFormUpdate(
    (borrowerId, data) => {
      if (!borrowerId) return;
      updateBorrower(borrowerId, data);
    }
  );

  useEffect(() => {
    if (!activeBorrower) return;
    setLocalData(getBorrowerInfoPage(activeBorrower));
    didInitDobText.current = false;
  }, [activeBorrower]);

  useEffect(() => {
    if (!didInitDobText.current) {
      if (localData?.dob) {
        setDobText(formatDateOnlyForDisplay(localData.dob));
      } else {
        setDobText('');
      }
      didInitDobText.current = true;
    }
  }, [localData]);

  const updateField = (name, value) => {
    const newData = { ...localData, [name]: value };
    setLocalData(newData);
    debouncedUpdateBorrower(activeBorrower?.id, newData);
  };

  const handleInputChange = (e) => {
    const { name, type, value, checked } = e.target;
    const finalValue = type === 'checkbox' ? checked : name === 'monthlyRent' ? parseCurrency(value) : value;
    updateField(name, finalValue);
  };

  const handleSSNChange = (e) => {
    const digits = e.target.value.replace(/\D/g, '').slice(0, 9);
    const newData = { ...localData, ssn: digits };
    setLocalData(newData);
    debouncedUpdateBorrower(activeBorrower?.id, newData);
    if (digits.length === 9) setIsValid(validateSSN(digits));
    else setIsValid(true);
  };

  const handleDateChange = (date) => {
    const iso = formatDateOnlyForStorage(date);
    updateField('dob', iso);
    setDobText(date ? formatDateOnlyForDisplay(date) : '');
  };

  const formatPhoneNumber = (value) => {
    const digits = value.replace(/\D/g, '').slice(0, 10);
    if (digits.length <= 3) return digits;
    if (digits.length <= 6) return `(${digits.slice(0, 3)}) ${digits.slice(3)}`;
    return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
  };

  const handlePhoneChange = (fieldName) => (e) => {
    const formattedValue = formatPhoneNumber(e.target.value);
    const newData = { ...localData, [fieldName]: formattedValue };
    setLocalData(newData);
    debouncedUpdateBorrower(activeBorrower?.id, newData);
  };

  const handleAltNameAdd = () => {
    const newData = { ...localData, alternateNames: [...(localData.alternateNames || []), ''] };
    setLocalData(newData);
    debouncedUpdateBorrower(activeBorrower?.id, newData);
  };

  const handleAltNameChange = (index, value) => {
    const names = [...(localData.alternateNames || [])];
    names[index] = value;
    const newData = { ...localData, alternateNames: names };
    setLocalData(newData);
    debouncedUpdateBorrower(activeBorrower?.id, newData);
  };

  const handleAltNameRemove = (index) => {
    const newNames = localData.alternateNames.filter((_, i) => i !== index);
    const newData = { ...localData, alternateNames: newNames };
    setLocalData(newData);
    debouncedUpdateBorrower(activeBorrower?.id, newData);
  };

  const handleCoBorrowerAdd = () => {
    const newData = { ...localData, coBorrowerNames: [...(localData.coBorrowerNames || []), ''] };
    setLocalData(newData);
    debouncedUpdateBorrower(activeBorrower?.id, newData);
  };

  const handleCoBorrowerChange = (index, value) => {
    const names = [...(localData.coBorrowerNames || [])];
    names[index] = value;
    const newData = { ...localData, coBorrowerNames: names };
    setLocalData(newData);
    debouncedUpdateBorrower(activeBorrower?.id, newData);
  };

  const handleCoBorrowerRemove = (index) => {
    const newNames = localData.coBorrowerNames.filter((_, i) => i !== index);
    const newData = { ...localData, coBorrowerNames: newNames };
    setLocalData(newData);
    debouncedUpdateBorrower(activeBorrower?.id, newData);
  };

  const addDependent = () => {
    const newData = { ...localData, dependentAges: [...(localData.dependentAges || []), ''] };
    setLocalData(newData);
    debouncedUpdateBorrower(activeBorrower?.id, newData);
  };

  const handleDependentChange = (index, value) => {
    const newAges = [...(localData.dependentAges || [])];
    newAges[index] = value;
    const newData = { ...localData, dependentAges: newAges };
    setLocalData(newData);
    debouncedUpdateBorrower(activeBorrower?.id, newData);
  };

  const handleDependentRemove = (index) => {
    const newAges = localData.dependentAges.filter((_, i) => i !== index);
    const newData = { ...localData, dependentAges: newAges };
    setLocalData(newData);
    debouncedUpdateBorrower(activeBorrower?.id, newData);
  };

  const handleFormerAddressChange = (index, field, value) => {
    const list = [...(localData.formerAddresses || [])];
    if (!list[index]) {
      list[index] = {
        address: '', unit: '', city: '', state: '', zip: '', country: '',
        yearsAtAddress: 0, monthsAtAddress: 0, housingStatus: '', monthlyRent: 0
      };
    }
    list[index][field] = field === 'monthlyRent' ? parseCurrency(value) : value;
    const newData = { ...localData, formerAddresses: list };
    setLocalData(newData);
    debouncedUpdateBorrower(activeBorrower?.id, newData);
  };

  const handleFormerAddressRemove = (index) => {
    const newAddresses = localData.formerAddresses.filter((_, i) => i !== index);
    const newData = { ...localData, formerAddresses: newAddresses };
    setLocalData(newData);
    debouncedUpdateBorrower(activeBorrower?.id, newData);
  };

  const handleMailingSameAsCurrent = (e) => {
    const { checked } = e.target;
    let newData;
    if (checked) {
      newData = {
        ...localData,
        mailingAddress: localData.address,
        mailingUnit: localData.unit,
        mailingCity: localData.city,
        mailingState: localData.state,
        mailingZip: localData.zip,
        mailingCountry: localData.country,
        sameAsCurrent: true
      };
    } else {
      newData = {
        ...localData,
        mailingAddress: '',
        mailingUnit: '',
        mailingCity: '',
        mailingState: '',
        mailingZip: '',
        mailingCountry: '',
        sameAsCurrent: false
      };
    }
    setLocalData(newData);
    debouncedUpdateBorrower(activeBorrower?.id, newData);
  };

  const toMonths = (y = 0, m = 0) =>
  (Number(y) || 0) * 12 + (Number(m) || 0);

const formatMonths = (months) => {
  const y = Math.floor(months / 12);
  const m = months % 12;
  if (y && m) return `${y} years ${m} months`;
  if (y) return `${y} years`;
  return `${m} months`;
};

const currentMonths = toMonths(
  localData.yearsAtAddress,
  localData.monthsAtAddress
);

const formerMonthsTotal = (localData.formerAddresses || []).reduce(
  (sum, addr) =>
    sum + toMonths(addr.yearsAtAddress, addr.monthsAtAddress),
  0
);

const TOTAL_REQUIRED = 24;
const coveredMonths = currentMonths + formerMonthsTotal;
const remainingMonths = TOTAL_REQUIRED - coveredMonths;

const needsFormerAddresses = currentMonths < TOTAL_REQUIRED;

const isCoverageExact = coveredMonths === TOTAL_REQUIRED;
const isCoverageShort = coveredMonths < TOTAL_REQUIRED;
const isCoverageOver = coveredMonths > TOTAL_REQUIRED;

let addressCoverageWarning = '';

if (needsFormerAddresses) {
  if (isCoverageShort) {
    addressCoverageWarning = `Still ${formatMonths(
      remainingMonths
    )} of address history not added.`;
  }

  if (isCoverageOver) {
    addressCoverageWarning =
      'Total address history exceeds required 2 years. Please adjust durations.';
  }
}


  const getTotalMonthsAtAddress = (y, m) => (Number(y) || 0) * 12 + (Number(m) || 0);
  const totalMonthsAtCurrentAddress = getTotalMonthsAtAddress(localData.yearsAtAddress, localData.monthsAtAddress);
  const showFormerAddressForm = totalMonthsAtCurrentAddress < 24;
  const formerAddressCount = localData.formerAddresses?.length || 0;

const getBorrowerLabel = () => {
  if (!activeBorrower) return 'Borrower';
  if (activeBorrower.role === 'primary_borrower') return 'Primary Borrower';
  if (activeBorrower.role?.startsWith('co_borrower')) {
    const num = activeBorrower.role.match(/\d+/)?.[0] || '';
    return `Co-Borrower ${num}`;
  }
  return 'Borrower';
};

const validateAddressHistory = () => {
  if (!needsFormerAddresses) return true;

  if (!isCoverageExact) {
    const borrowerLabel = getBorrowerLabel();

    const message = isCoverageShort
      ? `${borrowerLabel}: Add ${formatMonths(remainingMonths)} of previous address history`
      : `${borrowerLabel}: Address history exceeds 2 years`;

    toast.warning(message, {
      toastId: `address-history-${activeBorrower?.id}`,
      autoClose: 4500,
    });

    return false;
  }

  return true;
};



  const handleAddFormerAddressFromCurrent = () => {
    
    const newFormerAddresses = [...(localData.formerAddresses || [])];
    newFormerAddresses.push({
      address: '', unit: '', city: '', state: '', zip: '', country: '',
      yearsAtAddress: 0, monthsAtAddress: 0, housingStatus: '', monthlyRent: 0
    });
    const newData = { ...localData, formerAddresses: newFormerAddresses };
    setLocalData(newData);
    debouncedUpdateBorrower(activeBorrower?.id, newData);
  };

  /* SECTION RENDERERS */
  const displaySex =
  localData.sex === 'F' ? 'Female' :
  localData.sex === 'M' ? 'Male' :
  localData.sex || '';

  const renderPersonalSection = () => (
    <div className={styles.nodeContentInner}>
      <div className={styles.inputGroup}>
        <label className={styles.inputLabel}>Full Name <span className={styles.required}>*</span></label>
        <input type="text" name="fullName" value={localData.fullName || ''} onChange={handleInputChange}
          placeholder="First, Middle, Last, Suffix" className={styles.modernInput} />
      </div>

      <div className={styles.inputGroup}>
        <div className={styles.groupHeader}>
          <label className={styles.inputLabel}>Alternate Names</label>
          <button type="button" onClick={handleAltNameAdd} className={styles.addBtn}>
            <FontAwesomeIcon icon={faPlus} size="sm" />
          </button>
        </div>
        {localData.alternateNames?.length > 0 && (
          <div className={styles.tagList}>
            {localData.alternateNames.map((name, idx) => (
              <div key={idx} className={styles.inputWithRemove}>
                <input type="text" value={name} onChange={(e) => handleAltNameChange(idx, e.target.value)}
                  placeholder="Alternate name" className={styles.modernInput} />
                <button type="button" onClick={() => handleAltNameRemove(idx)} className={styles.removeBtn}>
                  <FontAwesomeIcon icon={faTrash} size="sm" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className=' flex flex-row gap-6 w-full'>
        <div className={styles.inputGroup}>
          <label className={styles.inputLabel}>SSN <span className={styles.required}>*</span></label>
          <input type="text" name="ssn" value={formatSSNForDisplay(localData.ssn || '')}
            onChange={handleSSNChange} placeholder="XXX-XX-XXXX" className={styles.modernInput} />
          {!isValid && <p style={{ fontSize: '0.75rem', color: '#ef4444' }}>Invalid SSN</p>}
        </div>
        <div className={styles.inputGroup}>
          <label className={styles.inputLabel}>Date of Birth <span className={styles.required}>*</span></label>
          <DatePicker selected={parseDateOnlyForPicker(localData.dob)} onChange={handleDateChange}
            dateFormat="MM/dd/yyyy" maxDate={new Date()} placeholderText="mm/dd/yyyy"
            className={styles.modernInput} />
        </div>
        <div className={styles.inputGroup}>
          <label className={styles.inputLabel}>Sex/Gender <span className={styles.required}>*</span></label>
          <input type="text" name="sex" value={displaySex}
            onChange={handleInputChange} placeholder="Male/Female/Other" className={styles.modernInput} />
          {/* {!isValid && <p style={{ fontSize: '0.75rem', color: '#ef4444' }}>Invalid Input</p>} */}
        </div>
      </div>

      <div className={styles.inputGroup}>
        <label className={styles.inputLabel}>Citizenship <span className={styles.required}>*</span></label>
        <div className={styles.radioGroup}>
          {['U.S. Citizen', 'Permanent Resident Alien', 'Non-Permanent Resident Alien'].map(opt => (
            <label key={opt} className={styles.radioOption}>
              <input type="radio" name="citizenship" value={opt} checked={localData.citizenship === opt}
                onChange={handleInputChange} />
              <span>{opt}</span>
            </label>
          ))}
        </div>
      </div>
    </div>
  );

  const renderCreditSection = () => (
    <div className={styles.nodeContentInner}>
      <div className={styles.inputGroup}>
        <label className={styles.inputLabel}>Type of Credit Requested <span className={styles.required}>*</span></label>
        <div className={styles.radioGroup}>
          {['Individual', 'Joint'].map(opt => (
            <label key={opt} className={styles.radioOption}>
              <input type="radio" name="typeOfCredit" value={opt} checked={localData.typeOfCredit === opt}
                onChange={handleInputChange} />
              <span>{opt}</span>
            </label>
          ))}
        </div>
      </div>

      {localData.typeOfCredit === 'Joint' && (
        <div className={styles.inputGroup}>
          <div className={styles.groupHeader}>
            <label className={styles.inputLabel}>Co-Borrowers</label>
            <button type="button" onClick={handleCoBorrowerAdd} className={styles.addBtn}>
              <FontAwesomeIcon icon={faPlus} size="sm" />
            </button>
          </div>
          {localData.coBorrowerNames?.length > 0 && (
            <div className={styles.tagList}>
              {localData.coBorrowerNames.map((name, idx) => (
                <div key={idx} className={styles.inputWithRemove}>
                  <input type="text" value={name} onChange={(e) => handleCoBorrowerChange(idx, e.target.value)}
                    placeholder={`Co-Borrower ${idx + 1}`} className={styles.modernInput} />
                  <button type="button" onClick={() => handleCoBorrowerRemove(idx)} className={styles.removeBtn}>
                    <FontAwesomeIcon icon={faTrash} size="sm" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );

  const renderMaritalSection = () => (
    <div className={styles.nodeContentInner}>
      <label className={styles.inputLabel}>Marital Status <span className={styles.required}>*</span></label>
      <div className={styles.radioGroup}>
        {[{ value: 'Married', label: 'Married' }, { value: 'Separated', label: 'Separated' },
          { value: 'Unmarried', label: 'Unmarried (Single, Divorced, Widowed)' }
        ].map(opt => (
          <label key={opt.value} className={styles.radioOption}>
            <input type="radio" name="maritalStatus" value={opt.value} checked={localData.maritalStatus === opt.value}
              onChange={handleInputChange} />
            <span>{opt.label}</span>
          </label>
        ))}
      </div>
    </div>
  );

  const renderDependentsSection = () => (
    <div className={styles.nodeContentInner}>
      <div className={styles.inputGroup}>
        <div className={styles.groupHeader}>
          <label className={styles.inputLabel}>Number of Dependents <span className={styles.required}>*</span></label>
          <button type="button" onClick={addDependent} className={styles.addBtn}>
            <FontAwesomeIcon icon={faPlus} size="sm" />
          </button>
        </div>
        {localData.dependentAges?.length > 0 && (
          <div className={styles.dependentList}>
            {localData.dependentAges.map((age, idx) => (
              <div key={idx} className={styles.dependentItem}>
                
                <div>
                  <div className=' flex flex-row gap-4 items-center mb-1'>
                  <label className={styles.depLabel}>Dependent {idx + 1} Age</label>
                  <button type="button" onClick={() => handleDependentRemove(idx)} className={styles.removeBtn}>
                  <FontAwesomeIcon icon={faTrash} size="sm" />
                </button>
                </div>
                <input type="number" min="0" value={age || ''} onChange={(e) => handleDependentChange(idx, e.target.value)}
                  placeholder="Age" className={styles.modernInput} />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );

  const renderContactSection = () => (
    <div className={styles.nodeContentInner}>
      <ContactInfo localData={localData} handleInputChange={handleInputChange} handlePhoneChange={handlePhoneChange} />
    </div>
  );

const renderAddressSection = () => (
  <div className={styles.nodeContentInner}>

   <div className=' flex flex-col gap-6 w-full'>
     {/* Street + Unit */}
    <div className=' flex flex-row gap-3 w-full'>
      <div className={` w-1/2 ${styles.inputGroup}`}>
        <label className={styles.inputLabel}>Street Address</label>
        <input
          type="text"
          name="address"
          value={localData.address || ''}
          onChange={handleInputChange}
          placeholder="123 Main Street"
          className={styles.modernInput}
        />
      </div>

      <div className={` w-1/2 ${styles.inputGroup}`}>
        <label className={styles.inputLabel}>Unit #</label>
        <input
          type="text"
          name="unit"
          value={localData.unit || ''}
          onChange={handleInputChange}
          placeholder="Apt, Suite"
          className={styles.modernInput}
        />
      </div>

     
    </div>



    {/* Zip + Country */}
    <div className=' flex flex-row gap-3 w-full'>
 <div className=' flex flex-col gap-1 w-1/4'>
        <label className={styles.inputLabel}>City</label>
        <input
          type="text"
          name="city"
          value={localData.city || ''}
          onChange={handleInputChange}
          placeholder="San Francisco"
          className={` w-1/ ${styles.modernInput}`}
        />
      </div>

      <div className={` w-1/4 ${styles.inputGroup}`}>
        <label className={styles.inputLabel}>State</label>
        <select
          name="state"
          value={localData.state || ''}
          onChange={handleInputChange}
          className={` w-full ${styles.modernInput}`}
        >
          <option value="">Select State</option>
          {Object.entries(US_StateNames).map(([key, val]) => (
            <option key={key} value={key}>{val}</option>
          ))}
        </select>
      </div>


      <div className={` w-1/4 ${styles.inputGroup}`}>
        <label className={styles.inputLabel}>Zip Code</label>
        <input
          type="text"
          name="zip"
          value={localData.zip || ''}
          onChange={handleInputChange}
          placeholder="94107"
          className={` w-full ${styles.modernInput}`}
        />
      </div>

      <div className={` w-1/4 ${styles.inputGroup}`}>
        <label className={styles.inputLabel}>Country</label>
        <input
          type="text"
          name="country"
          value={localData.country || ''}
          onChange={handleInputChange}
          placeholder="USA"
          className={` w-full ${styles.modernInput}`}
        />
      </div>


    </div>

<div className=' flex relative flex-row w-full gap-3'>


     <div className={` w-1/2 flex flex-row gap-3`}>
 <div className={` w-1/2 ${styles.inputGroup}`}>
        <label className={styles.inputLabel}>Housing Status</label>
        <select
          name="housingStatus"
          value={localData.housingStatus || ''}
          onChange={handleInputChange}
          className={`  ${styles.modernInput}`}
        >
          <option value="">Select Status</option>
          <option value="NoExp">No Primary Housing Expense</option>
          <option value="Own">Own</option>
          <option value="Rent">Rent</option>
        </select>
      </div>

      <div className={` w-1/2 pr-3 ${styles.inputGroup}`}>
        <label className={styles.inputLabel}>Monthly Rent</label>
        <input
          type="text"
          name="monthlyRent"
          value={formatCurrency(localData.monthlyRent || 0)}
          onChange={handleInputChange}
          placeholder="$0.00"
          disabled={localData.housingStatus !== 'Rent'}
          className={` ${styles.modernInput} ${
            localData.housingStatus !== 'Rent' ? styles.disabledInput : ''
          }`}
        />
      </div>
     </div>
    

    <div className={` w-1/2  ${styles.inputGroup}`}>
      <label className={` ${styles.inputLabel}`}>How long at current address?</label>
      <div className=' flex flex-row gap-3'>
        <div className={styles.inputWithLabel}>
          <input
            type="number"
            min="0"
            name="yearsAtAddress"
            value={localData.yearsAtAddress || 0}
            onChange={handleInputChange}
            className={` w-16 ${styles.modernInput}`}
          />
          <span className={styles.inputUnit}>Years</span>
        </div>

        <div className={styles.inputWithLabel}>
          <input
            type="number"
            min="0"
            max="11"
            name="monthsAtAddress"
            value={localData.monthsAtAddress || 0}
            onChange={handleInputChange}
            className={` w-16 ${styles.modernInput}`}
          />
          <span className={styles.inputUnit}>Months</span>
        </div>
      </div>
    </div>

</div>

   </div>

    <MailingAddress localData={localData} handleInputChange={handleInputChange}
        handleMailingSameAsCurrent={handleMailingSameAsCurrent} />

   

    {/* Previous Addresses */}
    {showFormerAddressForm && (
      <div className={styles.formerAddressesSection}>
        <div className={` w-full flex flex-row justify-between items-center ${styles.groupHeader}`}>
          <label className={` font-semibold text-xl `}>
            Previous Addresses 
          </label>
          <span className={styles.counterBadge}>
            {addressCoverageWarning && (
  <div className={styles.warningBox}>
    {addressCoverageWarning}
  </div>
)}

          </span>
        </div>

        {formerAddressCount === 0 ? (
          <button
            type="button"
            onClick={handleAddFormerAddressFromCurrent}
            className={styles.btnPrimary}
          >
            <FontAwesomeIcon icon={faPlus} size="sm" />
            Add Address
          </button>
        ) : (
          <div className={styles.tagList}>
            {localData.formerAddresses?.map((addr, idx) => (
              <div key={idx} className={styles.formerAddressItem}>
               <div className={styles.formerAddressHeaderRow}>
  <button
    type="button"
    onClick={() =>
      setExpandedAddressIndex(
        expandedAddressIndex === idx ? null : idx
      )
    }
    className={` flex flex-row justify-between ${styles.formerAddressHeader}`}
  >
    <div className=' flex flex-row gap-3 items-center'>
      <span className={styles.addressNumber}>{idx + 1}</span>
    <span className={styles.addressPreview}>
      {addr.address || 'Address'}
      {addr.city && `, ${addr.city}` || ''}
      {addr.state && ` ${addr.state}` || ''}
      {(addr.yearsAtAddress || addr.monthsAtAddress) && (
        <> · {formatMonths(toMonths(addr.yearsAtAddress, addr.monthsAtAddress)) || ''}</>
      )  || ''}
    </span>
    </div>

    <FontAwesomeIcon
      icon={faChevronDown}
      size="sm"
      style={{
        transition: 'transform 0.3s',
        transform:
          expandedAddressIndex === idx
            ? 'rotate(180deg)'
            : 'rotate(0deg)',
      }}
    />
  </button>

  {/* DELETE BUTTON (RIGHT MOST) */}
  <button
    type="button"
    className={styles.headerDeleteBtn}
    onClick={() => {
      handleFormerAddressRemove(idx);
      setExpandedAddressIndex(null); // auto-close accordion
    }}
  >
    <FontAwesomeIcon icon={faTrash} size="sm" />
  </button>
              <button
                type="button"
                onClick={handleAddFormerAddressFromCurrent}
                className={styles.addBtn}
              >
                <FontAwesomeIcon icon={faPlus} size="sm" />
              </button>
               </div>

                {expandedAddressIndex === idx && (
                   <div className={` bg-bg-main ${styles.formerAddressContent}`}>
                      <div className={styles.grid2}>
                        <div className={styles.inputGroup}>
                          <label className={styles.inputLabel}>Street Address</label>
                          <input type="text" value={addr.address || ''} onChange={(e) => handleFormerAddressChange(idx, 'address', e.target.value)}
                            placeholder="Street Address" className={styles.modernInput} />
                        </div>
                        <div className={styles.inputGroup}>
                          <label className={styles.inputLabel}>Unit #</label>
                          <input type="text" value={addr.unit || ''} onChange={(e) => handleFormerAddressChange(idx, 'unit', e.target.value)}
                            placeholder="Unit, Apt, Suite" className={styles.modernInput} />
                        </div>
                      </div>

                      <div className=' flex flex-row gap-3 w-full'>
                        <div className={` w-[24%] ${styles.inputGroup}`}>
                          <label className={styles.inputLabel}>City</label>
                          <input type="text" value={addr.city || ''} onChange={(e) => handleFormerAddressChange(idx, 'city', e.target.value)}
                            placeholder="City" className={styles.modernInput} />
                        </div>
                        <div className={` w-[24%] ${styles.inputGroup}`}>
                          <label className={styles.inputLabel}>State</label>
                          <select value={addr.state || ''} onChange={(e) => handleFormerAddressChange(idx, 'state', e.target.value)}
                            className={styles.modernInput}>
                            <option value="">Select</option>
                            {Object.entries(US_StateNames).map(([key, val]) => (
                              <option key={key} value={key}>{val}</option>
                            ))}
                          </select>
                        </div>
                        <div className={` w-[24%] ${styles.inputGroup}`}>
                          <label className={styles.inputLabel}>Zip Code</label>
                          <input type="text" value={addr.zip || ''} onChange={(e) => handleFormerAddressChange(idx, 'zip', e.target.value)}
                            placeholder="Zip" className={styles.modernInput} />
                        </div>
                        <div className={` w-[24%] ${styles.inputGroup}`}>
                          <label className={styles.inputLabel}>Country</label>
                          <input type="text" value={addr.country || ''} onChange={(e) => handleFormerAddressChange(idx, 'country', e.target.value)}
                            placeholder="Country" className={styles.modernInput} />
                        </div>
                      </div>

                  

                      <div className=' flex flex-row gap-3 w-full'>

                        <div className=' w-1/2 flex flow-row gap-3'>
                           <div className={` w-1/2 ${styles.inputGroup}`}>
                          <label className={styles.inputLabel}>Housing Status</label>
                          <select value={addr.housingStatus || ''} onChange={(e) => handleFormerAddressChange(idx, 'housingStatus', e.target.value)}
                            className={styles.modernInput}>
                            <option value="">Select</option>
                            <option value="NoExp">No Primary Housing Expense</option>
                            <option value="Own">Own</option>
                            <option value="Rent">Rent</option>
                          </select>
                        </div>
                        {addr.housingStatus === 'Rent' && (
                          <div className={` w-1/2 pr-3 ${styles.inputGroup}`}>
                            <label className={styles.inputLabel}>Monthly Rent</label>
                            <input type="text" value={formatCurrency(addr.monthlyRent || 0)}
                              onChange={(e) => handleFormerAddressChange(idx, 'monthlyRent', e.target.value)}
                              placeholder="$0.00" className={styles.modernInput} />
                          </div>
                        )}
                        </div>

                         {/* <div className=' w-1/2 flex flow-row justify-center items-center '>
                                                                                     

                   
                             <label className={` whitespace-nowrap ${styles.inputLabel}`}>How long at current address?</label>
                             <div className={` w-32 flex flex-row gap-3 h-fit justify-center items-center`}>

                          <input type="number" min="0" value={addr.yearsAtAddress || 0}
                            onChange={(e) => handleFormerAddressChange(idx, 'yearsAtAddress', e.target.value)}
                            className={` w-16 ${styles.modernInput}`} />
                          <span className={styles.inputUnit}>Years</span>

                        
                        </div>
                        <div className={` w-32 flex flex-row gap-3 h-fit justify-center items-center`}>
                            <input type="number" min="0" max="11" value={addr.monthsAtAddress || 0}
                            onChange={(e) => handleFormerAddressChange(idx, 'monthsAtAddress', e.target.value)}
                            className={` w-16 ${styles.modernInput}`} />
                          <span className={styles.inputUnit}>Months</span>
                        </div>
                      
                          </div> */}

                          <div className={` w-1/2  ${styles.inputGroup}`}>
      <label className={` ${styles.inputLabel}`}>How long at current address?</label>
      <div className=' flex flex-row gap-3'>
        <div className={styles.inputWithLabel}>
          <input
            type="number"
            min="0"
            name="yearsAtAddress"
            value={addr.yearsAtAddress || 0}
            onChange={(e) => handleFormerAddressChange(idx, 'yearsAtAddress', e.target.value)}
            className={` w-16 ${styles.modernInput}`}
          />
          <span className={styles.inputUnit}>Years</span>
        </div>

        <div className={styles.inputWithLabel}>
          <input
            type="number"
            min="0"
            max="11"
            name="monthsAtAddress"
            value={addr.monthsAtAddress || 0}
            onChange={(e) => handleFormerAddressChange(idx, 'monthsAtAddress', e.target.value)}
            className={` w-16 ${styles.modernInput}`}
          />
          <span className={styles.inputUnit}>Months</span>
        </div>
      </div>
    </div>
                      </div>

                   

                      <div  className=' flex flex-row justify-start items-start '>
                        <button type="button" onClick={() => setExpandedAddressIndex(null)} className=' flex flex-row justify-center items-center bg-bg-secondary rounded-md text-md gap-2 px-4 py-2'>
                          <PanelTopClose className=' text-sm' size={18} />
                        Close
                        </button>
                      </div>
                    </div>
                )}
              </div>
            ))}

          </div>
        )}
      </div>
    )}
  </div>
);



  const renderMailingAddressSection = () => (
    <div className={styles.nodeContentInner}>
      
    </div>
  );

const sections = [
  {
    id: 'personal',
    title: 'Personal Information',
    icon: User,
    render: renderPersonalSection,
    status: 'info'
  },
  {
    id: 'credit',
    title: 'Credit & Type',
    icon: CreditCard,
    render: renderCreditSection,
    status: 'info'
  },
  {
    id: 'marital',
    title: 'Marital Status',
    icon: Heart,
    render: renderMaritalSection,
    status: 'info'
  },
  {
    id: 'dependents',
    title: 'Dependents',
    icon: Users,
    render: renderDependentsSection,
    status: 'info'
  },
  {
    id: 'contact',
    title: 'Contact Info',
    icon: Phone,
    render: renderContactSection,
    status: 'info'
  },
  {
    id: 'address',
    title: 'Address',
    icon: Home,
    render: renderAddressSection,
    status: 'info'
  },
  // {
  //   id: 'mailing',
  //   title: 'Mailing Address',
  //   icon: Mail,
  //   render: renderMailingAddressSection,
  //   status: 'info'
  // }
];


  const currentSectionIndex = sections.findIndex(s => s.id === expandedSection);

  const handleReload = () => {
    if (loanID) {
      fetchLoanData(loanID);
    }
  };

  if (loadingForm) {
    return (
      <div className={[styles.formPage, ' p-4'].join(' ')}>
        <div className={styles.loadingShell}>
          <div className={styles.loadingHeader}>
            <div className={styles.loadingTitle} />
            <div className={styles.loadingAction} />
          </div>
          <div className={styles.loadingTabs}>
            {[...Array(3)].map((_, idx) => (
              <div key={idx} className={styles.loadingTab} />
            ))}
          </div>
          <div className={styles.loadingGrid}>
            {[...Array(2)].map((_, idx) => (
              <div key={idx} className={styles.loadingCard}>
                <div className={styles.loadingSectionHeader} />
                <div className={styles.loadingBody}>
                  {[...Array(3)].map((__, row) => (
                    <div key={row} className={styles.loadingLine} />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (!activeBorrower) {
    return (
      <div className={[styles.formPage, ' p-4'].join(' ')}>
        <div className={styles.emptyState}>
          <h3>No borrower data available</h3>
          <p>We couldn&apos;t find borrower information for this loan yet. Check back later or refresh.</p>
          <button type="button" className={styles.emptyReload} onClick={handleReload}>
            Reload data
          </button>
        </div>
      </div>
    );
  }

  return (
    <div  className={[styles.formPage, ' p-4'].join(' ')}>
      {/* HEADER */}
      <div className={[stylesgeneral.formTitle, 'relative '].join(' ')}>
        
          <h2 className={styles.mainTitle}>
            {activeBorrower.role === 'primary_borrower' ? 'Primary Borrower' : 'Co-Borrower'} Information
          </h2>
          
       

        <div className='flex flex-row gap-2 '>
					 <div className=' flex flex-row-reverse  gap-2 mb-1'>
                        <SaveButton />
                    </div>
					<button
						className='actionButton h-fit'
						onClick={() => { 
              // if (validateAddressHistory()){
                markPageCompleted('borrower-info'); 
                moveToNextPage(); 
              // } 
            }}
					>
						Mark as Complete
					</button>
				</div>
      </div>

      {/* BORROWER SELECTOR */}
      <div className={styles.borrowerSelector}>
        <div className={styles.borrowerTabs}>
          {borrowersList.map((borrower, idx) => {
            let displayLabel = 'Borrower';
            if (borrower.role === 'primary_borrower') displayLabel = 'Primary';
            else if (borrower.role?.startsWith('co_borrower')) {
              const coBorrowerNum = borrower.role.match(/\d+/)?.[0] || idx;
              displayLabel = `Co-Borrower ${coBorrowerNum}`;
            }
            return (
              <button key={borrower.id ?? `${borrower.role}-${idx}`} onClick={() => setActiveBorrowerIndex(idx)}
                className={`${styles.tabButton} ${idx === activeBorrowerIndex ? styles.active : ''}`}>
                <div style={{ fontSize: '1rem' , fontWeight: 400}}><User2Icon /></div>
                <div className={styles.tabContent}>
                  <span className={styles.tabLabel}>{displayLabel}</span>
                  <span className={styles.tabName}>{borrower.name}</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* TWO-COLUMN LAYOUT: SECTIONS LIST + DETAIL PANEL */}
      <div className={styles.mainContainer}>
        {/* LEFT SIDE: SECTIONS LIST */}
        <div className={styles.sectionsPanel}>
          {sections.map((section, idx) => (
            <button key={section.id} onClick={() => setExpandedSection(section.id)}
              className={`${styles.sectionItem} ${expandedSection === section.id ? styles.active : ''}`}>
              <div className={styles.sectionItemHeader}>
                <span className={styles.sectionIcon}><section.icon size={18} strokeWidth={1.8} /></span>
                <div className={styles.sectionItemText}>
                  <span className={styles.sectionItemTitle}>{section.title}</span>
                  {idx < currentSectionIndex && <Check size={14} className={styles.completeBadge} />}
                </div>
              </div>
            </button>
          ))}
        </div>

        {/* RIGHT SIDE: DETAIL PANEL */}
        <div className={styles.detailPanel}>
          {sections.map(section => expandedSection === section.id && (
            <div key={section.id} className={styles.detailContent}>
              {/* <div className={styles.detailHeader}>
                <span className={styles.detailIcon}>{section.icon}</span>
                <h2 className={styles.detailTitle}>{section.title}</h2>
              </div> */}
              <div className={styles.detailBody}>
                {section.render()}
              </div>
            </div>
          ))}
        </div>
      </div>

      <NextBackButtons />
    </div>
  );
};

export default BorrowerInfo;
