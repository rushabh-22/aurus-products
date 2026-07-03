import styles from './BorrowerInfo.module.css';

const ContactInfo = ({ localData, handlePhoneChange, handleInputChange }) => {

    // Email validation function
    const validateEmail = (email) => {
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        return emailRegex.test(email);
    };

    // Phone number validation function
    const validatePhoneNumber = (value) => {
        const digits = value.replace(/\D/g, '');
        return digits.length === 10 && !(/^(\d)\1{9}$/.test(digits)); // 10 digits and not all same
    };

    return (
         <>
      {/* HEADER */}
      {/* <div className={styles.detailHeader}>
        <h3 className={styles.detailTitle}>Contact Information</h3>
      </div> */}

      {/* PHONES */}
      <div className={styles.grid2}>
        <div className={styles.inputGroup}>
          <label className={styles.inputLabel}>Home Phone</label>
          <input
            type="text"
            name="homePhone"
            placeholder="(123) 456-7890"
            value={localData.homePhone || ''}
            onChange={handlePhoneChange('homePhone')}
            maxLength={14}
            className={`${styles.modernInput} ${
              localData.homePhone &&
              localData.homePhone.length === 14 &&
              !validatePhoneNumber(localData.homePhone)
                ? styles.inputInvalid
                : ''
            }`}
          />
          {localData.homePhone &&
            localData.homePhone.length === 14 &&
            !validatePhoneNumber(localData.homePhone) && (
              <span className={styles.fieldError}>
                Invalid phone number
              </span>
            )}
        </div>

        <div className={styles.inputGroup}>
          <label className={styles.inputLabel}>Cell Phone</label>
          <input
            type="text"
            name="cellPhone"
            placeholder="(123) 456-7890"
            value={localData.cellPhone || ''}
            onChange={handlePhoneChange('cellPhone')}
            maxLength={14}
            className={`${styles.modernInput} ${
              localData.cellPhone &&
              localData.cellPhone.length === 14 &&
              !validatePhoneNumber(localData.cellPhone)
                ? styles.inputInvalid
                : ''
            }`}
          />
          {localData.cellPhone &&
            localData.cellPhone.length === 14 &&
            !validatePhoneNumber(localData.cellPhone) && (
              <span className={styles.fieldError}>
                Invalid phone number
              </span>
            )}
        </div>
      </div>

      {/* WORK + EMAIL */}
      <div className={styles.grid2}>
        <div className={styles.inputGroup}>
          <label className={styles.inputLabel}>Work Phone</label>
          <input
            type="text"
            name="workPhone"
            placeholder="(123) 456-7890"
            value={localData.workPhone || ''}
            onChange={handlePhoneChange('workPhone')}
            maxLength={14}
            className={`${styles.modernInput} ${
              localData.workPhone &&
              localData.workPhone.length === 14 &&
              !validatePhoneNumber(localData.workPhone)
                ? styles.inputInvalid
                : ''
            }`}
          />
          {localData.workPhone &&
            localData.workPhone.length === 14 &&
            !validatePhoneNumber(localData.workPhone) && (
              <span className={styles.fieldError}>
                Invalid phone number
              </span>
            )}
        </div>

        <div className={styles.inputGroup}>
          <label className={styles.inputLabel}>Email</label>
          <input
            type="email"
            name="email"
            placeholder="example@email.com"
            value={localData.email || ''}
            onChange={handleInputChange}
            className={`${styles.modernInput} ${
              localData.email && !validateEmail(localData.email)
                ? styles.inputInvalid
                : ''
            }`}
          />
          {localData.email && !validateEmail(localData.email) && (
            <span className={styles.fieldError}>
              Invalid email address
            </span>
          )}
        </div>
      </div>
    </>
    )
}

export default ContactInfo