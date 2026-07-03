import { useEffect, useRef } from 'react';
import styles from '@/styles/dashboard.module.css';
import DraggableModal from '@/components/shared/DraggableModal';
import { inter } from '@/utils/fonts';

const ConfirmModal = ({ onConfirm, onCancel, data }) => {

    const modalRef = useRef(null);

    useEffect(() => {

        if (modalRef.current) {
            modalRef.current.focus();
        }

        const handleKeyDown = (event) => {
            switch (event.key) {
                case 'Enter':
                case ' ':
                    onConfirm();
                    break;
                case 'Delete':
                case 'Backspace':
                case 'Escape':
                    onCancel();
                    break;
                default:
                    break;
            }
        };

        document.addEventListener('keydown', handleKeyDown);

        return () => {
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [onConfirm, onCancel]);

    return (
        <DraggableModal
            title={data.title}
            onClose={onCancel}
            initialSize={{ width: 800, height: 200 }}
            className={inter.className}
        >
            <>
                <div className={styles.modalBody}>
                    <p>{data.message}</p>
                </div>
                <div className={styles.modalFooter} ref={modalRef}>
                    <button className={styles.cancelButton} onClick={onCancel}>Cancel</button>
                    <button className={styles.confirmButton} onClick={onConfirm}>Confirm</button>
                </div>
            </>
        </DraggableModal>
    )
}

export default ConfirmModal