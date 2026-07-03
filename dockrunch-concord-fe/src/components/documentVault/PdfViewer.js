import { useState, useEffect, useRef } from 'react';

import styles from '@/styles/pdfviewer.module.css';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faArrowLeft, faArrowRight, faSearch, faDownload, faTimes } from '@fortawesome/free-solid-svg-icons';


const PdfViewer = ({
    file,
    onClose = () => { },
    showControls = false,
    allowDownload = true,
    initialPage = 1
}) => {
    const [numPages, setNumPages] = useState(null);
    const [pageNumber, setPageNumber] = useState(initialPage);
    const [scale, setScale] = useState(1);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [useIframe, setUseIframe] = useState(true);
    const iframeRef = useRef(null);


    useEffect(() => {
        // Reset state when file changes
        setPageNumber(initialPage);
        setScale(1);
        setError(null);
        setLoading(true);
    }, [file, initialPage]);

    const onDocumentLoadSuccess = ({ numPages }) => {
        setNumPages(numPages);
        setLoading(false);
    };

    const onDocumentLoadError = (error) => {
        console.error('Error loading PDF in Document component:', error);
        setError('Failed to load PDF document using PDF.js. Trying iframe fallback.');
        setLoading(false);
        // Fall back to iframe
        setUseIframe(true);
    };

    const changePage = (offset) => {
        if (useIframe) return; // Pagination not available in iframe mode

        setPageNumber(prevPageNumber => {
            const newPageNumber = prevPageNumber + offset;
            return newPageNumber >= 1 && newPageNumber <= numPages ? newPageNumber : prevPageNumber;
        });
    };

    const previousPage = () => changePage(-1);
    const nextPage = () => changePage(1);

    const zoomIn = () => {
        if (useIframe && iframeRef.current) {
            // Apply zoom to iframe using transform scale
            iframeRef.current.style.transform = `scale(${Math.min((scale + 0.2), 3)})`;
            setScale(prevScale => Math.min(prevScale + 0.2, 3));
        } else {
            setScale(prevScale => Math.min(prevScale + 0.2, 3));
        }
    };

    const zoomOut = () => {
        if (useIframe && iframeRef.current) {
            // Apply zoom to iframe using transform scale
            iframeRef.current.style.transform = `scale(${Math.max((scale - 0.2), 0.5)})`;
            setScale(prevScale => Math.max(prevScale - 0.2, 0.5));
        } else {
            setScale(prevScale => Math.max(prevScale - 0.2, 0.5));
        }
    };

    const downloadPdf = () => {
        if (file && typeof file === 'string') {
            const link = document.createElement('a');
            link.href = file;
            link.download = file.split('/').pop() || 'document.pdf';
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
        }
    };

    // If we're in server-side rendering, return a placeholder
    if (typeof window === 'undefined') {
        return <div className={styles.loading}>Loading PDF viewer...</div>;
    }

    return (
        <div className={styles.pdfContainer}>
            {showControls && (
                <div className={styles.pdfControls}>
                    <div className={styles.pageControls}>
                        <button
                            onClick={previousPage}
                            disabled={pageNumber <= 1 || useIframe}
                            aria-label="Previous page"
                        >
                            <FontAwesomeIcon icon={faArrowLeft} />
                        </button>
                        <span>
                            {!useIframe ? `Page ${pageNumber} of ${numPages || '--'}` : 'Using iframe viewer'}
                        </span>
                        <button
                            onClick={nextPage}
                            disabled={pageNumber >= numPages || useIframe}
                            aria-label="Next page"
                        >
                            <FontAwesomeIcon icon={faArrowRight} />
                        </button>
                    </div>

                    <div className={styles.zoomControls}>
                        <button onClick={zoomOut} aria-label="Zoom out">
                            <FontAwesomeIcon icon={faSearch} /> -
                        </button>
                        <span>{Math.round(scale * 100)}%</span>
                        <button onClick={zoomIn} aria-label="Zoom in">
                            <FontAwesomeIcon icon={faSearch} /> +
                        </button>
                    </div>

                    <div className={styles.actions}>
                        {allowDownload && (
                            <button onClick={downloadPdf} aria-label="Download PDF">
                                <FontAwesomeIcon icon={faDownload} />
                            </button>
                        )}
                        <button onClick={onClose} aria-label="Close viewer">
                            <FontAwesomeIcon icon={faTimes} />
                        </button>
                    </div>
                </div>
            )}
            <div className={styles.documentContainer}>
                {loading && !useIframe && <div className={styles.loading}>Loading PDF...</div>}
                {error && !useIframe && <div className={styles.error}>{error}</div>}

                <div className={styles.iframeContainer} style={{
                    display: 'flex',
                    justifyContent: 'center',
                    width: '100%',
                    height: '100%',
                    overflow: 'auto'
                }}>
                    <iframe
                        ref={iframeRef}
                        src={file}
                        title="PDF Viewer"
                        width="100%"
                        height="100%"
                        style={{
                            border: 'none',
                            transformOrigin: 'center center',
                            transition: 'transform 0.2s ease'
                        }}
                    />
                </div>
            </div>
        </div>
    );
};

export default PdfViewer;
