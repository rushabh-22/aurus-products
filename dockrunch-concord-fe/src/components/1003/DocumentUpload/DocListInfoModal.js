import DraggableModal from '@/components/shared/DraggableModal';
import { inter } from '@/utils/fonts';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import styles from '@/styles/1003.module.css';

const DocListInfoModal = ({ doc, onClose }) => {
    return (
        <DraggableModal
            title={'Required Documents'}
            onClose={onClose}
            initialSize={{ width: 400, height: 300 }}
            className={inter.className}
        >
            <div className='flex flex-col items-center justify-around gap-2 p-2 h-full'>
                <div className={styles.formRow}>
                    <div className={styles.formTitle}>
                        <FontAwesomeIcon icon={doc.icon} />
                        <h2 className={styles.label}>{doc.label}</h2>
                    </div>
                </div>
                <p className='text-center'>{doc.description}</p>
                {doc.status && (
                    <div className='flex items-center gap-2 text-green-600'>
                        <FontAwesomeIcon icon="check-circle" />
                        <span>Requirements Satisfied</span>
                    </div>
                )}
            </div>
        </DraggableModal>
    )
}

export default DocListInfoModal