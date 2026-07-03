import styles from '@/styles/dashboard.module.css';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
    faTimes, faFile,
    faFileWord, faFilePdf,
    // faFileExcel, faFileImage,
} from '@fortawesome/free-solid-svg-icons';
import useTruncateFilename from '@/hooks/useTruncateFilename';

const FilePreviews = ({ previews, uploading, handleRemoveFile, files = null, handleViewDocument = null }) => {

    const truncateFileName = useTruncateFilename();

    const getFileIcon = (fileType) => {
        switch (fileType) {
            case 'pdf':
                return <FontAwesomeIcon icon={faFilePdf} className={styles.filePdf} />;
            case 'word':
                return <FontAwesomeIcon icon={faFileWord} className={styles.fileWord} />;
            default:
                return <FontAwesomeIcon icon={faFile} className={styles.fileDefault} />;
        }
    };

    const statusStyleNames = {
        pending: 'statusNew',
        uploading: 'statusInProgress',
        processing: 'statusInProgress',
        complete: 'statusCompleted',
        error: 'statusRejected'
    }

    return (
        <div className={styles.previews}>
            {Object.entries(previews).map(([index, preview]) => {
                const file = files ? files.find(f => f.id === preview.fileID) : null;
                return (
                    <div
                        key={index}
                        onClick={handleViewDocument ? () => handleViewDocument(file) : null}
                        className={handleViewDocument ? 'cursor-pointer' : ''}
                    >
                        {preview.previewType === 'url' 
                        ? (
                            <div className={styles.imagePreview}>
                                <img src={preview.previewValue} alt={`Preview of ${preview.name}`} />
                            </div>
                        ) : (
                            <div className={styles.iconPreview}>
                                {getFileIcon(preview.previewValue)}
                            </div>
                        )}
                        <div className={styles.fileInfo}>
                            <p className={styles.fileName}>{truncateFileName(preview.name, 30)}</p>
                            {preview.size && <p className={styles.fileSize}>{(preview.size / 1024).toFixed(2)} KB</p>}
                        </div>
                        <div
                            className={['status', statusStyleNames[preview.status]].join(' ')}
                        >
                            {preview.status === 'processing'
                                ? (
                                    <span className='flex items-center gap-1'>
                                        Processing <FontAwesomeIcon icon='spinner' spin />
                                    </span>
                                ) : preview.status[0].toUpperCase() + preview.status.slice(1)
                            }
                        </div>
                        {preview.status === 'pending' && (
                            <button
                                className={styles.removeFile}
                                onClick={() => handleRemoveFile(index)}
                                disabled={uploading}
                            >
                                <FontAwesomeIcon icon={faTimes} />
                            </button>
                        )}
                    </div>
                )
            })}
        </div>
    )
}

export default FilePreviews