import { useState, useEffect } from 'react';
import { useForm } from '@/context/1003FormContext';
import useDebouncedFormUpdate from '@/hooks/useDebouncedFormUpdate';
import styles from '@/styles/1003.module.css';
import NextBackButtons from '../NextBackButtons';
import SaveButton from '../SaveButton';
// import RequiredLabel from './RequiredLabel';

const Demographics = () => {
    const { formData, updateFormData, markPageCompleted,moveToNextPage } = useForm();
    const debouncedUpdate = useDebouncedFormUpdate(updateFormData);
    const pageID = 'demographics';

    // Local state for form fields
    const [localData, setLocalData] = useState(formData[pageID] || {
        // Ethnicity - Check one or more
        ethnicityHispanicLatino: false,
        ethnicityMexican: false,
        ethnicityPuertoRican: false,
        ethnicityCuban: false,
        ethnicityOtherHispanicLatino: false,
        ethnicityOtherHispanicLatinoText: '',
        ethnicityNotHispanicLatino: false,
        ethnicityDoNotWish: false,

        // Race - Check one or more
        raceAmericanIndianAlaskaNative: false,
        raceAmericanIndianAlaskaNativeText: '',
        raceAsian: false,
        raceAsianIndian: false,
        raceChinese: false,
        raceFilipino: false,
        raceJapanese: false,
        raceKorean: false,
        raceVietnamese: false,
        raceOtherAsian: false,
        raceOtherAsianText: '',
        raceBlackAfricanAmerican: false,
        raceNativeHawaiianPacificIslander: false,
        raceNativeHawaiian: false,
        raceGuamanianChamorro: false,
        raceSamoan: false,
        raceOtherPacificIslander: false,
        raceOtherPacificIslanderText: '',
        raceWhite: false,
        raceDoNotWish: false,

        // Sex
        sexFemale: false,
        sexMale: false,
        sexDoNotWish: false,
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

        // Clear text fields when their associated checkboxes are unchecked
        if (name === 'ethnicityOtherHispanicLatino' && !value) {
            newData.ethnicityOtherHispanicLatinoText = '';
        }
        if (name === 'raceAmericanIndianAlaskaNative' && !value) {
            newData.raceAmericanIndianAlaskaNativeText = '';
        }
        if (name === 'raceOtherAsian' && !value) {
            newData.raceOtherAsianText = '';
        }
        if (name === 'raceOtherPacificIslander' && !value) {
            newData.raceOtherPacificIslanderText = '';
        }

        // Update local state immediately for smooth UI
        setLocalData(newData);
        // Debounce context update
        debouncedUpdate(pageID, newData);
    };

    return (
        <div className={styles.formPage}>
            <div className={[styles.formTitle, 'relative'].join(' ')}>
                <h2>Demographic Information</h2>
                <div className=' flex flex-row gap-2'>
                    <SaveButton />
                    <button className='actionButton' onClick={() => { markPageCompleted(pageID); moveToNextPage() }}>
                    Mark as Complete
                </button>
                </div>
            </div>
            
            {/* Purpose Statement */}
            <div  >
                <div className={styles.formGroup} style={{ width: "100%" }}>
                    {/* <div style={{ padding: '15px', backgroundColor: 'primary', borderRadius: '5px', fontSize: '12px', lineHeight: '1.4' }}>
                        <p style={{ margin: 0 }}>
                            <strong>The purpose of collecting this information</strong> is to help ensure that all applicants are treated fairly and that the housing needs of communities
                            and neighborhoods are being fulfilled. For residential mortgage lending, Federal law requires that we ask applicants for their demographic
                            information (ethnicity, sex, and race) in order to monitor our compliance with equal credit opportunity, fair housing, and home mortgage
                            disclosure laws. You are not required to provide this information, but are encouraged to do so. You may select one or more designations for
                            "Ethnicity" and one or more designations for "Race." <strong>The law provides that we may not discriminate on the basis of this information, or on
                                whether you choose to provide it.</strong> However, if you choose not to provide the information and you have made this application in person, Federal
                            regulations require us to note your ethnicity, sex, and race on the basis of visual observation or surname. The law also provides that we may not
                            discriminate on the basis of age or marital status information you provide in this application. If you do not wish to provide some or all of this
                            information, please check below.
                        </p>
                    </div> */}
                    <div
  style={{
    width: '100%',
    padding: '12px 14px',
    backgroundColor: '#f7f9fc',
    border: '1px solid #e2e6ea',
    borderRadius: '6px',
    fontSize: '13px',
    lineHeight: '1.45',
    color: '#2e2e2e'
  }}
>
  <p style={{ margin: 0 }}>
    <strong>The purpose of collecting this information</strong> is to ensure fair
    treatment of all applicants and to help assess community housing needs.
    Federal law requires asking for demographic details (ethnicity, sex, race)
    to comply with equal credit opportunity, fair housing, and mortgage
    disclosure laws. You may provide one or more selections for "Ethnicity" and
    "Race," but doing so is optional. <strong>The law prohibits discrimination
    based on this information or on your choice to provide it.</strong> If this
    application is made in person and you decline to provide certain details,
    regulations require the lender to record them based on visual observation or
    surname. The law also prohibits discrimination based on age or marital
    status. If you prefer not to provide some information, you may check the
    option below.
  </p>
</div>

                </div>
            </div>

            {/* Ethnicity Section */}
            <div className={styles.formTitle}>
                <h3>Ethnicity</h3>
                <div className={styles.formTitleSubText}>
                    <em>Check one or more</em>
                </div>
            </div>
            
            <div className={styles.formRow}>
                <div className={styles.formGroup}>
                    <div className={styles.radioGroup}>
                        <div className={styles.radioOption}>
                            <input
                                type="checkbox"
                                id="ethnicityHispanicLatino"
                                name="ethnicityHispanicLatino"
                                checked={localData.ethnicityHispanicLatino || false}
                                onChange={handleInputChange}
                            />
                            <label htmlFor="ethnicityHispanicLatino">Hispanic or Latino</label>
                        </div>
                    </div>
                    
                    {/* Hispanic/Latino sub-options */}
                    <div style={{ marginLeft: '20px', marginTop: '10px' }}>
                        <div className={styles.radioGroup}>
                            <div className={styles.radioOption}>
                                <input
                                    type="checkbox"
                                    id="ethnicityMexican"
                                    name="ethnicityMexican"
                                    checked={localData.ethnicityMexican || false}
                                    onChange={handleInputChange}
                                />
                                <label htmlFor="ethnicityMexican">Mexican</label>
                            </div>
                            <div className={styles.radioOption}>
                                <input
                                    type="checkbox"
                                    id="ethnicityPuertoRican"
                                    name="ethnicityPuertoRican"
                                    checked={localData.ethnicityPuertoRican || false}
                                    onChange={handleInputChange}
                                />
                                <label htmlFor="ethnicityPuertoRican">Puerto Rican</label>
                            </div>
                            <div className={styles.radioOption}>
                                <input
                                    type="checkbox"
                                    id="ethnicityCuban"
                                    name="ethnicityCuban"
                                    checked={localData.ethnicityCuban || false}
                                    onChange={handleInputChange}
                                />
                                <label htmlFor="ethnicityCuban">Cuban</label>
                            </div>
                        </div>
                        
                        <div className={styles.radioOption}>
                            <input
                                type="checkbox"
                                id="ethnicityOtherHispanicLatino"
                                name="ethnicityOtherHispanicLatino"
                                checked={localData.ethnicityOtherHispanicLatino || false}
                                onChange={handleInputChange}
                            />
                            <label htmlFor="ethnicityOtherHispanicLatino">Other Hispanic or Latino – <em>Print origin:</em></label>
                        </div>
                        {localData.ethnicityOtherHispanicLatino && (
                            <div style={{ marginLeft: '20px', marginTop: '5px' }}>
                                <input
                                    type="text"
                                    name="ethnicityOtherHispanicLatinoText"
                                    value={localData.ethnicityOtherHispanicLatinoText || ''}
                                    onChange={handleInputChange}
                                    placeholder="Print origin"
                                />
                                <p style={{ fontSize: '10px', fontStyle: 'italic', margin: '5px 0 0 0', color: '#666' }}>
                                    For example: Argentinean, Colombian, Dominican, Nicaraguan, Salvadoran, Spaniard, and so on.
                                </p>
                            </div>
                        )}
                    </div>
                    
                    <div className={styles.radioGroup} style={{ marginTop: '15px' }}>
                        <div className={styles.radioOption}>
                            <input
                                type="checkbox"
                                id="ethnicityNotHispanicLatino"
                                name="ethnicityNotHispanicLatino"
                                checked={localData.ethnicityNotHispanicLatino || false}
                                onChange={handleInputChange}
                            />
                            <label htmlFor="ethnicityNotHispanicLatino">Not Hispanic or Latino</label>
                        </div>
                        <div className={styles.radioOption}>
                            <input
                                type="checkbox"
                                id="ethnicityDoNotWish"
                                name="ethnicityDoNotWish"
                                checked={localData.ethnicityDoNotWish || false}
                                onChange={handleInputChange}
                            />
                            <label htmlFor="ethnicityDoNotWish">I do not wish to provide this information</label>
                        </div>
                    </div>
                </div>
            </div>

            {/* Race Section */}
            <div className={styles.formTitle}>
                <h3>Race</h3>
                <div className={styles.formTitleSubText}>
                    <em>Check one or more</em>
                </div>
            </div>
            
            <div className={styles.formRow}>
                <div className={styles.formGroup}>
                    {/* American Indian or Alaska Native */}
                    <div className={styles.radioOption}>
                        <input
                            type="checkbox"
                            id="raceAmericanIndianAlaskaNative"
                            name="raceAmericanIndianAlaskaNative"
                            checked={localData.raceAmericanIndianAlaskaNative || false}
                            onChange={handleInputChange}
                        />
                        <label htmlFor="raceAmericanIndianAlaskaNative">American Indian or Alaska Native – <em>Print name of enrolled or principal tribe:</em></label>
                    </div>
                    {localData.raceAmericanIndianAlaskaNative && (
                        <div style={{ marginLeft: '20px', marginTop: '5px', marginBottom: '15px' }}>
                            <input
                                type="text"
                                name="raceAmericanIndianAlaskaNativeText"
                                value={localData.raceAmericanIndianAlaskaNativeText || ''}
                                onChange={handleInputChange}
                                placeholder="Print name of enrolled or principal tribe"
                            />
                        </div>
                    )}

                    {/* Asian */}
                    <div className={styles.radioOption}>
                        <input
                            type="checkbox"
                            id="raceAsian"
                            name="raceAsian"
                            checked={localData.raceAsian || false}
                            onChange={handleInputChange}
                        />
                        <label htmlFor="raceAsian">Asian</label>
                    </div>
                    
                    {/* Asian sub-options */}
                    <div style={{ marginLeft: '20px', marginTop: '10px', marginBottom: '15px' }}>
                        <div className={styles.formRow}>
                            <div className={styles.formGroup}>
                                <div className={styles.radioOption}>
                                    <input
                                        type="checkbox"
                                        id="raceAsianIndian"
                                        name="raceAsianIndian"
                                        checked={localData.raceAsianIndian || false}
                                        onChange={handleInputChange}
                                    />
                                    <label htmlFor="raceAsianIndian">Asian Indian</label>
                                </div>
                            </div>
                            <div className={styles.formGroup}>
                                <div className={styles.radioOption}>
                                    <input
                                        type="checkbox"
                                        id="raceChinese"
                                        name="raceChinese"
                                        checked={localData.raceChinese || false}
                                        onChange={handleInputChange}
                                    />
                                    <label htmlFor="raceChinese">Chinese</label>
                                </div>
                            </div>
                            <div className={styles.formGroup}>
                                <div className={styles.radioOption}>
                                    <input
                                        type="checkbox"
                                        id="raceFilipino"
                                        name="raceFilipino"
                                        checked={localData.raceFilipino || false}
                                        onChange={handleInputChange}
                                    />
                                    <label htmlFor="raceFilipino">Filipino</label>
                                </div>
                            </div>
                        </div>
                        <div className={styles.formRow}>
                            <div className={styles.formGroup}>
                                <div className={styles.radioOption}>
                                    <input
                                        type="checkbox"
                                        id="raceJapanese"
                                        name="raceJapanese"
                                        checked={localData.raceJapanese || false}
                                        onChange={handleInputChange}
                                    />
                                    <label htmlFor="raceJapanese">Japanese</label>
                                </div>
                            </div>
                            <div className={styles.formGroup}>
                                <div className={styles.radioOption}>
                                    <input
                                        type="checkbox"
                                        id="raceKorean"
                                        name="raceKorean"
                                        checked={localData.raceKorean || false}
                                        onChange={handleInputChange}
                                    />
                                    <label htmlFor="raceKorean">Korean</label>
                                </div>
                            </div>
                            <div className={styles.formGroup}>
                                <div className={styles.radioOption}>
                                    <input
                                        type="checkbox"
                                        id="raceVietnamese"
                                        name="raceVietnamese"
                                        checked={localData.raceVietnamese || false}
                                        onChange={handleInputChange}
                                    />
                                    <label htmlFor="raceVietnamese">Vietnamese</label>
                                </div>
                            </div>
                        </div>
                        
                        <div className={styles.radioOption}>
                            <input
                                type="checkbox"
                                id="raceOtherAsian"
                                name="raceOtherAsian"
                                checked={localData.raceOtherAsian || false}
                                onChange={handleInputChange}
                            />
                            <label htmlFor="raceOtherAsian">Other Asian – <em>Print race:</em></label>
                        </div>
                        {localData.raceOtherAsian && (
                            <div style={{ marginLeft: '20px', marginTop: '5px' }}>
                                <input
                                    type="text"
                                    name="raceOtherAsianText"
                                    value={localData.raceOtherAsianText || ''}
                                    onChange={handleInputChange}
                                    placeholder="Print race"
                                />
                                <p style={{ fontSize: '10px', fontStyle: 'italic', margin: '5px 0 0 0', color: '#666' }}>
                                    For example: Hmong, Laotian, Thai, Pakistani, Cambodian, and so on
                                </p>
                            </div>
                        )}
                    </div>

                    {/* Black or African American */}
                    <div className={styles.radioOption}>
                        <input
                            type="checkbox"
                            id="raceBlackAfricanAmerican"
                            name="raceBlackAfricanAmerican"
                            checked={localData.raceBlackAfricanAmerican || false}
                            onChange={handleInputChange}
                        />
                        <label htmlFor="raceBlackAfricanAmerican">Black or African American</label>
                    </div>

                    {/* Native Hawaiian or Other Pacific Islander */}
                    <div className={styles.radioOption} style={{ marginTop: '15px' }}>
                        <input
                            type="checkbox"
                            id="raceNativeHawaiianPacificIslander"
                            name="raceNativeHawaiianPacificIslander"
                            checked={localData.raceNativeHawaiianPacificIslander || false}
                            onChange={handleInputChange}
                        />
                        <label htmlFor="raceNativeHawaiianPacificIslander">Native Hawaiian or Other Pacific Islander</label>
                    </div>
                    
                    {/* Pacific Islander sub-options */}
                    <div style={{ marginLeft: '20px', marginTop: '10px', marginBottom: '15px' }}>
                        <div className={styles.formRow}>
                            <div className={styles.formGroup}>
                                <div className={styles.radioOption}>
                                    <input
                                        type="checkbox"
                                        id="raceNativeHawaiian"
                                        name="raceNativeHawaiian"
                                        checked={localData.raceNativeHawaiian || false}
                                        onChange={handleInputChange}
                                    />
                                    <label htmlFor="raceNativeHawaiian">Native Hawaiian</label>
                                </div>
                            </div>
                            <div className={styles.formGroup}>
                                <div className={styles.radioOption}>
                                    <input
                                        type="checkbox"
                                        id="raceGuamanianChamorro"
                                        name="raceGuamanianChamorro"
                                        checked={localData.raceGuamanianChamorro || false}
                                        onChange={handleInputChange}
                                    />
                                    <label htmlFor="raceGuamanianChamorro">Guamanian or Chamorro</label>
                                </div>
                            </div>
                            <div className={styles.formGroup}>
                                <div className={styles.radioOption}>
                                    <input
                                        type="checkbox"
                                        id="raceSamoan"
                                        name="raceSamoan"
                                        checked={localData.raceSamoan || false}
                                        onChange={handleInputChange}
                                    />
                                    <label htmlFor="raceSamoan">Samoan</label>
                                </div>
                            </div>
                        </div>
                        
                        <div className={styles.radioOption}>
                            <input
                                type="checkbox"
                                id="raceOtherPacificIslander"
                                name="raceOtherPacificIslander"
                                checked={localData.raceOtherPacificIslander || false}
                                onChange={handleInputChange}
                            />
                            <label htmlFor="raceOtherPacificIslander">Other Pacific Islander – <em>Print race:</em></label>
                        </div>
                        {localData.raceOtherPacificIslander && (
                            <div style={{ marginLeft: '20px', marginTop: '5px' }}>
                                <input
                                    type="text"
                                    name="raceOtherPacificIslanderText"
                                    value={localData.raceOtherPacificIslanderText || ''}
                                    onChange={handleInputChange}
                                    placeholder="Print race"
                                />
                                <p style={{ fontSize: '10px', fontStyle: 'italic', margin: '5px 0 0 0', color: '#666' }}>
                                    For example: Fijian, Tongan, and so on.
                                </p>
                            </div>
                        )}
                    </div>

                    {/* White */}
                    <div className={styles.radioOption}>
                        <input
                            type="checkbox"
                            id="raceWhite"
                            name="raceWhite"
                            checked={localData.raceWhite || false}
                            onChange={handleInputChange}
                        />
                        <label htmlFor="raceWhite">White</label>
                    </div>

                    {/* I do not wish to provide this information */}
                    <div className={styles.radioOption} style={{ marginTop: '15px' }}>
                        <input
                            type="checkbox"
                            id="raceDoNotWish"
                            name="raceDoNotWish"
                            checked={localData.raceDoNotWish || false}
                            onChange={handleInputChange}
                        />
                        <label htmlFor="raceDoNotWish">I do not wish to provide this information</label>
                    </div>
                </div>
            </div>

            {/* Sex Section */}
            <div className={styles.formTitle}>
                <h3>Sex</h3>
            </div>
            
            <div className={styles.formRow}>
                <div className={styles.formGroup}>
                    <div className={styles.radioGroup}>
                        <div className={styles.radioOption}>
                            <input
                                type="checkbox"
                                id="sexFemale"
                                name="sexFemale"
                                checked={localData.sexFemale || false}
                                onChange={handleInputChange}
                            />
                            <label htmlFor="sexFemale">Female</label>
                        </div>
                        <div className={styles.radioOption}>
                            <input
                                type="checkbox"
                                id="sexMale"
                                name="sexMale"
                                checked={localData.sexMale || false}
                                onChange={handleInputChange}
                            />
                            <label htmlFor="sexMale">Male</label>
                        </div>
                        <div className={styles.radioOption}>
                            <input
                                type="checkbox"
                                id="sexDoNotWish"
                                name="sexDoNotWish"
                                checked={localData.sexDoNotWish || false}
                                onChange={handleInputChange}
                            />
                            <label htmlFor="sexDoNotWish">I do not wish to provide this information</label>
                        </div>
                    </div>
                </div>
            </div>

            <NextBackButtons />
        </div>
    );
};

export default Demographics;