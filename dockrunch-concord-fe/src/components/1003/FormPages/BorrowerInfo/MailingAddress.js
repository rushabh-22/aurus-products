import styles from './BorrowerInfo.module.css';
import { US_StateNames } from '@/utils/lib';

const MailingAddress = ({ localData, handleInputChange, handleMailingSameAsCurrent }) => {
    return (
         <div className=' border p-4 rounded-md shadow-sm bg-bg-secondary flex flex-col gap-3'>
  {/* HEADER */}
  <div className=' flex flex-row justify-between items-center'>
    <div>
      <h1 className=' text-xl font-semibold text-text-primary'>Mailing Address</h1>
    </div>
    <div className={` mb-0  flex flex-row items-center gap-4`}>
      <label className={styles.radioOption}>
        <input
          type="checkbox"
          name="sameAsCurrent"
          checked={!!localData.sameAsCurrent}
          onChange={handleMailingSameAsCurrent}
        />
        <span className=' text-xl'>Same as Current Address</span>
      </label>
    </div>
  </div>

  {/* FORM BODY */}
  <div className="flex flex-col gap-4 mt-3">

    {/* Street + Unit + City + State */}
    <div className="flex w-full flex-row gap-3">
      <div className={` w-1/2 ${styles.inputGroup}`}>
        <label className={styles.inputLabel}>Street Address</label>
        <input
          type="text"
          name="mailingAddress"
          value={localData.mailingAddress || ''}
          onChange={handleInputChange}
          placeholder="Street Address"
          className={styles.modernInput}
        />
      </div>

      <div className={` w-1/2 ${styles.inputGroup}`}>
        <label className={styles.inputLabel}>Unit #</label>
        <input
          type="text"
          name="mailingUnit"
          value={localData.mailingUnit || ''}
          onChange={handleInputChange}
          placeholder="Apt, Suite"
          className={styles.modernInput}
        />
      </div>

      
    </div>

    {/* Zip + Country */}
    <div className="flex w-full flex-row gap-3">
      <div className="flex w-[24%] flex-col gap-1 ">
        <label className={styles.inputLabel}>City</label>
        <input
          type="text"
          name="mailingCity"
          value={localData.mailingCity || ''}
          onChange={handleInputChange}
          placeholder="City"
          className={` ${styles.modernInput}`}
        />
      </div>

      <div className={` w-[24%] ${styles.inputGroup}`}>
        <label className={styles.inputLabel}>State</label>
        <select
          name="mailingState"
          value={localData.mailingState || ''}
          onChange={handleInputChange}
          className={` ${styles.modernInput}`}
        >
          <option value="">Select State</option>
          {Object.entries(US_StateNames).map(([state, name]) => (
            <option key={state} value={state}>
              {name}
            </option>
          ))}
        </select>
      </div>
      <div className={` w-[24%] ${styles.inputGroup}`}>
        <label className={styles.inputLabel}>Zip Code</label>
        <input
          type="text"
          name="mailingZip"
          value={localData.mailingZip || ''}
          onChange={handleInputChange}
          placeholder="Zip Code"
          className={` ${styles.modernInput}`}
        />
      </div>

      <div className={` w-[24%] ${styles.inputGroup}`}>
        <label className={styles.inputLabel}>Country</label>
        <input
          type="text"
          name="mailingCountry"
          value={localData.mailingCountry || ''}
          onChange={handleInputChange}
          placeholder="Country"
          className={` ${styles.modernInput}`}
        />
      </div>
    </div>

  </div>
</div>

    )
}

export default MailingAddress
