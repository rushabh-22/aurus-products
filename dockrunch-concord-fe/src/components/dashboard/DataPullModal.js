import { useState, useEffect } from 'react';
import styles from '@/styles/dashboard.module.css';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCheck } from '@fortawesome/free-solid-svg-icons';
import { inter } from '@/utils/fonts';
import { AIfacts } from '@/utils/lib';

const DataPullModal = ({ dataSource, onClose, onAdd }) => {

    const [pulling, setPulling] = useState(true);

    useEffect(() => {
        const timer = setTimeout(() => {
            setPulling(false);
        }, Math.floor(Math.random() * 3000) + 3000); // Simulate a 6-second data pull

        return () => clearTimeout(timer);
    }, []);

    const handleClose = () => {
        onAdd();
        onClose();
    }

    const randomFact = AIfacts[Math.floor(Math.random() * AIfacts.length)]

    return (
        <div className={styles.modalBackdrop}>
            <div className={[styles.dataPullModal, inter.className].join(' ')}>
                {pulling
                    ? (
                        <>
                            <div className="flex justify-center mb-4">
                                <div className="animate-spin rounded-full h-16 w-16 border-t-4 border-b-4 border-blue-500"></div>
                            </div>
                            <h3 className="text-xl font-semibold mb-2 text-gray-600 dark:text-gray-300">Connecting to {dataSource}...</h3>
                            <p className="text-gray-600 dark:text-gray-300 mb-4 text-center">Please wait while we retrieve your loan applications.</p>
                            <div className="bg-blue-50 dark:bg-blue-900 p-3 rounded-lg">
                                <p className="text-sm text-blue-800 dark:text-blue-200 font-medium text-center">DoKrunch AI Fact:</p>
                                <p className="text-sm text-blue-700 dark:text-blue-300 mt-1 text-center">{randomFact}</p>
                            </div>
                        </>
                    ) : (
                        <>
                            <div className="rounded-full h-16 w-16 bg-green-100 flex items-center justify-center">
                                <FontAwesomeIcon icon={faCheck} className="text-green-500" size="2x" />
                            </div>
                            <h3 className="text-xl font-semibold mb-2 text-white">Success!</h3>
                            <p className="text-gray-600 dark:text-gray-300 text-center">
                                Successfully interfaced with {dataSource} and retrieved 14 new loan applications.
                            </p>
                            <button className='actionButton' onClick={() => handleClose()}>
                                <span className='font-medium text-lg'>Close and Refresh</span>
                            </button>
                        </>
                    )
                }
            </div>
        </div>
    )
}

export default DataPullModal