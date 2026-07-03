import styles from '@/styles/1003.module.css';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
    faTimes, faFile,
    faFileWord, faFilePdf,
    // faFileExcel, faFileImage,
} from '@fortawesome/free-solid-svg-icons';
import useTruncateFilename from '@/hooks/useTruncateFilename';
import { CrossIcon, RemoveFormattingIcon, X } from 'lucide-react';

const FilePreviews = ({ previews, uploading, handleRemoveFile }) => {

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
            <div 
      className={`
      grid grid-cols-1 gap-3 w-full max-h-[400px] overflow-auto p-1 rounded-xl
      ${previews.status === "pending" ? "bg-gray-50" : ""}
  `}
            
            >
            {Object.entries(previews).map(([index, preview]) => (
                <div
                    key={index}
                    className={`
           border border-blue-200 rounded-lg p-3 flex items-center justify-between shadow-sm 
          transition cursor-pointer hover:bg-blue-100/60
        `}
                    title={preview.name}
                >
                    <div  className="flex items-center gap-3 w-full cursor-pointer 0 p-0 rounded-md ">
                        {preview.previewType === 'url'
                        ? (
                            // Image preview
                            <div className={styles.imagePreview}>
                                <img src={preview.previewValue} alt={`Preview of ${preview.name}`} />
                            </div>
                        ) : (
                            <div className={styles.iconPreview}>
                                {getFileIcon(preview.previewValue)}
                            </div>
                        )}
                   <div className=' flex flex-row justify-between items-center w-full gap-3 h-full '>
                    <div>
                         <div className={styles.fileTextInfo}>
                        <p className='font-semibold text-gray-800 w-full text-md mb-0.5 break-words'>{truncateFileName(preview.name, 30)}</p> 
                    </div>
                    <div className=' flex flex-col gap-2 justify-between items-start'>
                        {preview.size && <p className='text-sm font-medium text-gray-500'>{(preview.size / 1024).toFixed(2)} KB</p>}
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
                    </div>
                    </div>
                    {preview.status === 'pending' && (
                        <button
                             className=" text-text-primary hover:text-red-500 transition mr-4 text-lg font-bold"
                            onClick={() => handleRemoveFile(index)}
                            disabled={uploading}
                        >
                            <X className=' font-bold' />
                        </button>
                    )}
                   </div>
                    </div>
                </div>
            )
            )}
        </div>
    )
}

export default FilePreviews