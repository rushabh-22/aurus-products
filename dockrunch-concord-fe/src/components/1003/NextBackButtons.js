import styles from '@/styles/1003.module.css';
import { useFormNavigation } from '@/context/1003FormContext';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';

const NextBackButtons = () => {

    const { moveToNextPage, moveToPreviousPage, currentPage, markPageCompleted } = useFormNavigation();
    const style = { width: '115px', justifyContent: 'center' };

    const handleNext = () => {
        moveToNextPage();
        // onSave();
    }

    const handlePrevious = () => {
        moveToPreviousPage();
        // onSave();
    }

    return (
        <div className={styles.formActions}>
            <button className='actionButton' style={style} onClick={handlePrevious}>
                <FontAwesomeIcon icon='arrow-left-long' />Previous
            </button>
            <button className='actionButton' onClick={() => { markPageCompleted(currentPage.id); handleNext(); }}>
                Mark as Complete
            </button>
            <button className='actionButton' style={style} onClick={handleNext}>
                Next<FontAwesomeIcon icon='arrow-right-long' />
            </button>
        </div>
    )
}

export default NextBackButtons