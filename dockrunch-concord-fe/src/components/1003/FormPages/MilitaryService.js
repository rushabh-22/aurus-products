import { useState, useEffect } from 'react';
import { useForm } from '@/context/1003FormContext';
import useDebouncedFormUpdate from '@/hooks/useDebouncedFormUpdate';
import styles from '@/styles/1003.module.css';
import NextBackButtons from '../NextBackButtons';
import SaveButton from '../SaveButton';

const MilitaryService = () => {
    const { formData, updateFormData, markPageCompleted,moveToNextPage } = useForm();
    const debouncedUpdate = useDebouncedFormUpdate(updateFormData);
    const pageID = 'military-service';

    // Local state for form fields
    const [localData, setLocalData] = useState(formData[pageID] || {
        // Military Service Question
        everServedInMilitary: '',

        // Follow-up checkboxes (if YES is selected)
        currentlyServingActiveDuty: false,
        projectedExpirationDate: '',
        currentlyRetiredDischarged: false,
        nonActivatedReserveService: false,
        survivingSpouse: false,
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

        const newData = { ...localData, [name]: value };

        // Clear follow-up fields when main question changes to NO
        if (name === 'everServedInMilitary' && value === 'NO') {
            newData.currentlyServingActiveDuty = false;
            newData.projectedExpirationDate = '';
            newData.currentlyRetiredDischarged = false;
            newData.nonActivatedReserveService = false;
            newData.survivingSpouse = false;
        }

        // Clear projected expiration date if "currently serving" is unchecked
        if (name === 'currentlyServingActiveDuty' && !value) {
            newData.projectedExpirationDate = '';
        }

        // Update local state immediately for smooth UI
        setLocalData(newData);
        // Debounce context update
        debouncedUpdate(pageID, newData);
    };

    return (
        <div className={styles.formPage}>
            <div className={[styles.formTitle, 'relative'].join(' ')}>
                <h2>Military Service</h2>
                <div className=' flex flex-row gap-2'>
                    <SaveButton />
                    <button className='actionButton' onClick={() => { markPageCompleted(pageID); moveToNextPage() }}>
                    Mark as Complete
                </button>
                </div>
            </div>
            <p>This section asks questions about your (or your deceased spouse's) military service.</p>
            {/* Main Military Service Question */}
            <div className={styles.formRow} style={{ alignItems: 'flex-start', padding: '15px 0', borderBottom: '1px solid #eee' }}>
                <div className={styles.formGroup} style={{ width: '70%', marginRight: '20px' }}>
                    <label style={{ fontWeight: 'bold', marginBottom: '5px', display: 'block' }}>
                        Military Service – Did you (or your deceased spouse) ever serve, or are you currently serving, in the United States Armed Forces?
                    </label>
                </div>
                <div className={styles.formGroup} style={{ width: '30%', display: 'flex', gap: '20px', alignItems: 'center' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                        <input
                            type="radio"
                            name="everServedInMilitary"
                            value="NO"
                            checked={localData.everServedInMilitary === 'NO'}
                            onChange={handleInputChange}
                        />
                        NO
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                        <input
                            type="radio"
                            name="everServedInMilitary"
                            value="YES"
                            checked={localData.everServedInMilitary === 'YES'}
                            onChange={handleInputChange}
                        />
                        YES
                    </label>
                </div>
            </div>

            {/* Follow-up Checkboxes (shown when YES is selected) */}
            {localData.everServedInMilitary === 'YES' && (
                <div style={{ marginTop: '20px', padding: '20px', backgroundColor: '#f9f9f9', borderRadius: '5px' }}>
                    <p style={{ fontWeight: 'bold', marginBottom: '15px', fontStyle: 'italic' }}>
                        If YES, check all that apply:
                    </p>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
                        {/* Currently serving on active duty */}
                        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
                            <label style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', flex: 1 }}>
                                <input
                                    type="checkbox"
                                    name="currentlyServingActiveDuty"
                                    checked={localData.currentlyServingActiveDuty || false}
                                    onChange={handleInputChange}
                                    style={{ marginTop: '2px' }}
                                />
                                <span>Currently serving on active duty with projected expiration date of service/tour</span>
                            </label>
                            {localData.currentlyServingActiveDuty && (
                                <div className={styles.formGroup} style={{ width: '200px', marginLeft: '10px' }}>
                                    <input
                                        type="date"
                                        name="projectedExpirationDate"
                                        value={localData.projectedExpirationDate || ''}
                                        onChange={handleInputChange}
                                        placeholder="mm/dd/yyyy"
                                        style={{ width: '100%' }}
                                    />
                                    <small style={{ fontSize: '10px', color: '#666' }}>(mm/dd/yyyy)</small>
                                </div>
                            )}
                        </div>

                        {/* Currently retired, discharged, or separated */}
                        <label style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
                            <input
                                type="checkbox"
                                name="currentlyRetiredDischarged"
                                checked={localData.currentlyRetiredDischarged || false}
                                onChange={handleInputChange}
                                style={{ marginTop: '2px' }}
                            />
                            <span>Currently retired, discharged, or separated from service</span>
                        </label>

                        {/* Non-activated Reserve or National Guard */}
                        <label style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
                            <input
                                type="checkbox"
                                name="nonActivatedReserveService"
                                checked={localData.nonActivatedReserveService || false}
                                onChange={handleInputChange}
                                style={{ marginTop: '2px' }}
                            />
                            <span>Only period of service was as a non-activated member of the Reserve or National Guard</span>
                        </label>

                        {/* Surviving spouse */}
                        <label style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
                            <input
                                type="checkbox"
                                name="survivingSpouse"
                                checked={localData.survivingSpouse || false}
                                onChange={handleInputChange}
                                style={{ marginTop: '2px' }}
                            />
                            <span>Surviving spouse</span>
                        </label>
                    </div>
                </div>
            )}

            <NextBackButtons />
        </div>
    );
};

export default MilitaryService;