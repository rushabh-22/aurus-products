import styles from '@/styles/document-vault.module.css';
import { useState, useEffect } from 'react';
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
    faExclamationTriangle, faAngleDoubleUp,
    faAngleDoubleDown, faArrowLeftLong, faArrowRightLong
} from "@fortawesome/free-solid-svg-icons";
import FilePreview from './FilePreview';
import ResultDetails from './ResultDetails';
import useTruncateFilename from '@/hooks/useTruncateFilename';
import { API } from '@/utils/API';
import { useResults } from '@/context/ResultsContext';
import DraggableModal from '@/components/shared/DraggableModal';
import { inter } from '@/utils/fonts';

const DocumentViewModal = ({ document, multipleFiles, onClose, handleShowNextDocument }) => {

    const [results, setResults] = useState(null); // Initialize with null
    const [loading, setLoading] = useState(true); // Add loading state
    const [error, setError] = useState(null);
    const [showValidations, setShowValidations] = useState(false);
    const [isMinimized, setIsMinimized] = useState(false);
    const [isMaximized, setIsMaximized] = useState(true);
    const { fetchData } = useResults();
    const truncateFileName = useTruncateFilename();

    const fetchFileData = async () => {
        setLoading(true); // Set loading to true before fetching
        try {
            const response = await API.get('/get-results/', { params: { fileID: document.id } });
            setResults(response.data);
        } catch (err) {
            console.error(err);
            setError({ statusCode: err.status, err: err.message });
        } finally {
            setLoading(false); // Set loading to false after fetching
        }
    };

    useEffect(() => {
        if (document?.id) { // Only fetch if there's a document ID
            fetchFileData();
        }
    }, [document]);

    const displayErrors = results?.extracted_data?.validation_errors; //.filter(e => e.type !== 'invalid_value');

    const fetchAndUpdate = async () => {
        await fetchFileData();
        await fetchData(document.loan_application.loan_id, true);
    }

    // Use a temporary title while loading
    const modalTitle = results
        ? `${truncateFileName(results.name)} (${results.document_type_name || results.document_type})`
        : 'Loading Document...';

    const handleMinimize = () => {
        setIsMinimized(!isMinimized);
    };

    const handleMaximize = () => {
        setIsMaximized(!isMaximized);
    };

    return (
        <DraggableModal
            title={modalTitle}
            onClose={onClose}
            isMinimized={isMinimized}
            isMaximized={isMaximized}
            handleMinimize={handleMinimize}
            handleMaximize={handleMaximize}
            className={inter.className}
            // className=" flex flex-row "
            // className={`${inter.className} ${styles.viewModal} ${isMaximized ? styles.maximized : ''} ${isMinimized ? styles.minimized : ''}`}
        >
            {multipleFiles && (
                <div className={styles.modelNextPrevDoc}>
                    <button onClick={() => handleShowNextDocument(false)}>
                        <FontAwesomeIcon icon={faArrowLeftLong} /> Prev
                    </button>
                    <button onClick={() => handleShowNextDocument(true)}>
                        Next <FontAwesomeIcon icon={faArrowRightLong} />
                    </button>
                </div>
            )}
            <div className={styles.modalBody}>
                <div className={styles.documentPreview}>
                    {loading ? (
                        <div>Loading preview...</div>
                    ) : results ? (
                        <>
                            <FilePreview results={results} />
                            {displayErrors && displayErrors.length > 0 && (
                                <div
                                    className={styles.validationErrors}
                                    style={{
                                        bottom: showValidations ? 0 : '-5px',
                                    }}
                                    onClick={() => setShowValidations(prev => !prev)}
                                >
                                    <h3>
                                        <FontAwesomeIcon
                                            icon={showValidations ? faAngleDoubleDown : faAngleDoubleUp}
                                            style={{ color: showValidations ? 'red' : 'var(--warning)' }}
                                        />
                                        Review Validation Errors ({displayErrors.length})
                                        <FontAwesomeIcon
                                            icon={faExclamationTriangle}
                                            className={styles.validationIcon}
                                        />
                                    </h3>
                                    {showValidations && (
                                        <ul>
                                            {displayErrors.map((error, index) => (
                                                <li key={index}>{error.data}</li>
                                            ))}
                                        </ul>
                                    )}
                                </div>
                            )}
                        </>
                    ) : (
                        <div>No preview available.</div>
                    )}
                </div>
                <div className={styles.documentForm} id="document-form">
                    {loading
                        ? (
                            <div>Loading details...</div> // Show a loading indicator
                        ) : results
                            ? (
                                <ResultDetails
                                    results={results}
                                    fetchDataAndUpdate={fetchAndUpdate}
                                />
                            ) : <div>No details to display.</div>
                    }
                </div>
            </div>
        </DraggableModal>
    )
}


export default DocumentViewModal;