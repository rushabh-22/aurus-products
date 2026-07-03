import styles from '@/styles/popupModal.module.css';
import { useDraggableResizable } from '@/hooks/useDraggableResizable';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faTimes,
  faWindowMinimize,
  faExpandArrowsAlt,
  faCompressArrowsAlt
} from '@fortawesome/free-solid-svg-icons';

const DraggableModal = ({
  children,
  onClose,
  title,
  initialSize,
  isMinimized,
  isMaximized,
  handleMinimize,
  handleMaximize,
  className = '',
  ...props
}) => {
  const {
    modalRef,
    modalStyle,
    headerStyle,
    handleMouseDown,
    handleResizeStart,
    isDragging
  } = useDraggableResizable(initialSize);

  const modalClass = [
    styles.modal,
    className,
    isDragging ? styles.dragging : '',
    isMaximized ? styles.maximized : '',
    isMinimized ? styles.minimized : ''
  ].join(' ');

  // ✅ FORCE FULLSCREEN WHEN MAXIMIZED
  // const computedStyle = isMaximized
  //   ? {
  //       width: '83vw',
  //       height: '90vh',
  //       // top: 60,
  //       // left: 250,
  //       // right: 0,
  //       // bottom: 0,
  //       margin: 'auto',
  //       // transform: 'none',
  //       overflowY: 'scroll'
        
  //     }
  //   : {
  //       ...modalStyle,
  //     overflowY: 'scroll',
  //   };


    const computedStyle = {
  ...modalStyle,  

  ...(isMaximized && {
    width: '83vw',
    height: '90vh',
    margin: 'auto',
        //     top: 60,
        // left: 250,
        // bottom: 0,
        // right: 0,
        overflowY: 'scroll',
    
  }),

  // overflow: 'hidden'
  overflowY: 'scroll'
};

  const ResizeHandles = () =>
    !isMaximized && !isMinimized ? (
      <div className={styles.resizeHandles}>
        {['nw', 'n', 'ne', 'w', 'e', 'sw', 's', 'se'].map(handle => (
          <div
            key={handle}
            className={`${styles.resizeHandle} ${styles[handle]}`}
            onMouseDown={e => handleResizeStart(e, handle)}
          />
        ))}
      </div>
    ) : null;

  return (
    <div className={styles.modalBackdrop}>
      <div
        ref={modalRef}
        className={modalClass}
        style={computedStyle}
        {...props}
      >
        <ResizeHandles />

        <div
          className={`${styles.uploadHeader} ${styles.draggableHeader}`}
          // style={headerStyle}
          onMouseDown={handleMouseDown}
        >
          <div className={styles.uploadTitle}>{title}</div>
          

          <div className=' flex flex-row w-fit justify-center gap-4 text-primary-light'>
            <button onClick={handleMinimize} title="Minimize">
              <FontAwesomeIcon icon={faWindowMinimize} />
            </button>

            <button onClick={handleMaximize} title="Maximize">
              <FontAwesomeIcon
                icon={isMaximized ? faCompressArrowsAlt : faExpandArrowsAlt}
              />
            </button>

            <button onClick={onClose} title="Close">
              <FontAwesomeIcon icon={faTimes} />
            </button>
          </div>
        </div>

        {!isMinimized && (
          <div className={styles.modalContent}>
            {children}
          </div>
        )}
      </div>
    </div>
  );
};

export default DraggableModal;
