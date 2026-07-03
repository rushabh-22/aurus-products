import { useState } from 'react';
import Image from 'next/image';
import styles from '@/styles/1003.module.css';
import check from '@/assets/circle-check.png';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useForm } from '@/context/1003FormContext';
import useTruncateFilename from '@/hooks/useTruncateFilename';

const StatusBox = ({ status }) => {

    const statusStyleNames = {
        pending: 'statusInProgress',
        validated: 'statusCompleted',
        error: 'statusRejected'
    }

    const cName = ['status', statusStyleNames[status]].join(' ');

    let statusText = status[0].toUpperCase() + status.slice(1);
    switch (status) {
        case 'error':
            statusText = 'Needs Review';
            break;
        case 'pending':
            statusText = 'Pending';
            break;
        case 'validated':
        default:
            statusText = 'Validated';
    }

    return (
        <span className={cName}>
            {status === 'validated'
                ? <Image src={check} alt={statusText} height={20} width={20} />
                : status === 'pending'
                    ? <FontAwesomeIcon icon='clock' />
                    : <FontAwesomeIcon icon='circle-exclamation' />
            }
            {statusText}
        </span>
    )
}

const SingleField = ({ field, display, status, fieldName }) => {

    // const [isEditable, setIsEditable] = useState(false);
    const [newValue, setNewValue] = useState(field.value);
    const { updateExtractedData } = useForm();
    const [showStatus, setShowStatus] = useState('pending');
    const truncateFileName = useTruncateFilename();

    const handleUpdateField = () => {
        setShowStatus('validated');
        // if (newValue !== field.value) {
        //     updateExtractedData(field.sourceID, { [fieldName]: newValue });
        // }
    }

    return (
        <div className={styles.fieldBox}>
            <div className={styles.fieldBoxHeader}>
                <span>{display}</span>
                <StatusBox status={showStatus} />
            </div>
            <div className={styles.fieldBoxContent}>
                <div className={styles.fieldInputBox}>
                    <input
                        type="text"
                        value={newValue}
                        onChange={(e) => setNewValue(e.target.value)}
                    />
                    <span className={styles.fieldSource}>{truncateFileName(field.source)}</span>
                </div>
            </div>
            {newValue !== field.value && (
                <div className={styles.fieldBoxActions}>
                    <button
                        className={[styles.fieldActionButton, 'actionButton'].join(' ')}
                        onClick={handleUpdateField}
                    >
                        <Image src={check} alt='validate' height={25} width={25} /> Validate
                    </button>
                </div>
            )}
        </div>
    )
}

const MultipleFields = ({ fields, display, status, fieldName }) => {

    const [selectedField, setSelectedField] = useState(null);
    const [newValue, setNewValue] = useState(null);
    const [showStatus, setShowStatus] = useState('pending');
    const { updateExtractedData } = useForm();
    const truncateFileName = useTruncateFilename();

    const handleSelectField = (idx) => {
        setSelectedField(idx);
        setNewValue(fields[idx].value);
    }

    const handleUpdateField = () => {
        setShowStatus('validated');
        // console.log('Updating field:', fieldName, 'with value:', newValue);
        // const field = fields[selectedField];
        // updateExtractedData(field.sourceID, { [fieldName]: newValue });
    }

    return (
        <div className={styles.fieldBox}>
            <div className={styles.fieldBoxHeader}>
                <span>{display}</span>
                <StatusBox status={showStatus} />
            </div>
            <div className={styles.fieldBoxContent}>
                {fields.map((field, idx) => (
                    <div key={idx} className={styles.fieldInputBox}>
                        {fields.length > 1 && (
                            <input
                                type="radio"
                                name="fieldSelection"
                                className={styles.fieldRadio}
                                checked={selectedField === idx}
                                onChange={() => handleSelectField(idx)}
                            />
                        )}
                        <input
                            type="text"
                            value={selectedField === idx ? newValue : field.value}
                            readOnly={selectedField !== idx}
                            style={{ paddingLeft: '2rem' }}
                            onChange={(e) => setNewValue(e.target.value)}
                        />
                        <span className={styles.fieldSource}>{truncateFileName(field.source)}</span>
                    </div>
                ))}
            </div>
            <div className={styles.fieldBoxActions}>
                <button
                    className={[styles.fieldActionButton, 'actionButton'].join(' ')}
                    // disabled={true}
                    onClick={handleUpdateField}
                >
                    <Image src={check} alt='validate' height={25} width={25} /> Validate
                </button>
            </div>
        </div>
    )
}

const FieldBox = ({ display, fields, fieldName, status = null }) => {

    // On clicking validate - remove all other fields except the one selected. (automatically change status to validated as only one field).
    // if only one field, keep input enabled. on editing state (onFocus), set status to pending and and show validate button.
    // onBlur - if value changed from original value, keep staatus as pending and validate button shown.
    // on clicking validate, set status to validated and remove validate button. 
    // for error status - add option to upload other document or re-process document.
    // for multiple fields with the same value, use singleField with source value as multiple.

    // console.log(fields);

    if (fields.length === 1) {
        return <SingleField field={fields[0]} display={display} status={status ? status : 'validated'} fieldName={fieldName} />;
    } else if (fields.length > 1) {
        return <MultipleFields fields={fields} display={display} status={status ? status : 'pending'} fieldName={fieldName} />;
    }
}

export default FieldBox