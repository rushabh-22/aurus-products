import { useEffect, useState } from 'react';
// import useFileDownloader from "@/hooks/useFileDownloader";
import styles from '@/styles/dashboard.module.css';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
    faDownload, faTimes, faFileAlt, faCalendarAlt, faEye
} from '@fortawesome/free-solid-svg-icons';
import p3idLogo from '@/assets/ScanBot-logo.png';
import googleDriveLogo from '@/assets/googleDrive.png';
import boxLogo from '@/assets/box-logo.png';
import sharePointLogo from '@/assets/sharepoint-logo.png';
import Image from 'next/image';
import Loading from '@/components/layout/Loading';
import UploadModal from './UploadModal';
import DraggableModal from '@/components/shared/DraggableModal';
import { inter } from '@/utils/fonts';
import { toast } from 'react-toastify';
import { formatPacificDateTime } from '@/utils/dates';

const downloadSources = [
    {
        name: "Google Drive",
        icon: googleDriveLogo,
    },
    {
        name: "Box Inc.",
        icon: boxLogo,
    },
    {
        name: "Scanbot",
        icon: p3idLogo,
    },
    {
        name: "Sharepoint",
        icon: sharePointLogo,
    }
];

const ScanPullModal = ({ loan, onClose }) => {

    const [selectedSource, setSelectedSource] = useState('Scanbot');
    const [documents, setDocuments] = useState([]);
    const [isLoading, setIsLoading] = useState(false);
    const [showUploadModal, setShowUploadModal] = useState(false);
    const [selectedDocuments, setSelectedDocuments] = useState([]);
    const [viewingDocument, setViewingDocument] = useState(null);
    const [documentUrl, setDocumentUrl] = useState(null);
    const [loadingDocument, setLoadingDocument] = useState(false);
    // const { handleZipDownload } = useFileDownloader();

    // Handle individual document selection
    const handleDocumentSelect = (documentId) => {
        setSelectedDocuments(prev => {
            if (prev.includes(documentId)) {
                return prev.filter(id => id !== documentId);
            } else {
                return [...prev, documentId];
            }
        });
    };

    const handleSelectAll = () => {
        if (selectedDocuments.length === documents.length) {
            setSelectedDocuments([]);
        } else {
            setSelectedDocuments(documents.map(doc => doc.id));
        }
    };

    const hadleBulkDownload = async () => {
        // TODO: Implement bulk download logic
        const filesToDownload = documents.filter(doc => selectedDocuments.includes(doc.id));
        // const filesToDownload = filteredResults
        //     .filter(doc => selectedFiles.includes(doc.id))
        //     .map(doc => ({ url: doc.file, name: doc.name }));
        // handleZipDownload(filesToDownload, 'downloads.zip');
    }

    const handleViewDocument = async (document) => {
        try {
            setLoadingDocument(true);
            // console.log('Fetching document:', document);
            // First get the document URL
            const response = await fetch(`/api/scanbot-pull/${document.id}`, {
                method: 'GET',
            });
            const docToShow = await response.json(); // Parse the JSON response
            const imageURI = docToShow.url[0];

            // Use the proxy endpoint instead of direct fetch to avoid CORS
            const proxyUrl = `/api/document-proxy?url=${encodeURIComponent(imageURI)}`;

            setViewingDocument(document);
            setDocumentUrl(proxyUrl);
        } catch (error) {
            console.error('Error fetching document:', error);
            toast.error('Failed to load document. Please try again.');
        } finally {
            setLoadingDocument(false);
        }
    };

    const handleCloseViewer = () => {
        setViewingDocument(null);
        setDocumentUrl(null);
    };

    // Format date
    const formatDate = (dateString) => {
        return formatPacificDateTime(dateString);
    };

    // Get status badge class
    const getStatusClass = (status) => {
        switch (status.toLowerCase()) {
            case 'completed':
                return styles.statusCompleted;
            case 'in progress':
                return styles.statusInProgress;
            case 'failed':
                return styles.statusFailed;
            default:
                return styles.statusDefault;
        }
    };

    useEffect(() => {
        let isActive = true;

        const loadDocuments = async () => {
            setSelectedDocuments([]);
            setViewingDocument(null);
            setDocumentUrl(null);

            if (selectedSource !== "Scanbot") {
                setDocuments([]);
                setIsLoading(false);
                return;
            }

            try {
                setIsLoading(true);
                const response = await fetch('api/scanbot-pull', {
                    method: 'GET',
                });
                const payload = await response.json(); // Parse the JSON response
                if (!isActive) return;
                setDocuments(Array.isArray(payload?.data) ? payload.data : []);
            } catch (error) {
                if (isActive) {
                    console.error('Error loading scanbot documents:', error);
                    toast.error('Failed to load documents. Please try again.');
                    setDocuments([]);
                }
            } finally {
                if (isActive) {
                    setIsLoading(false);
                }
            }
        };

        loadDocuments();

        return () => {
            isActive = false;
        };
    }, [selectedSource]);

    return (
        <>
            <DraggableModal
                title={'Pull Scans'}
                onClose={onClose}
                initialSize={{ width: 1250, height: 600 }}
                className={inter.className}
            >
                <div className={styles.scanPullLayout}>
                    <div className={styles.scanPullSourceRow}>
                        <span className={styles.scanPullSourceLabel}>Source</span>
                        <div className={styles.sourceSelector}>
                            {downloadSources.map(source => (
                                <label
                                    key={source.name}
                                    className={`${styles.sourceOption} ${selectedSource === source.name ? styles.sourceOptionActive : ''}`}
                                >
                                    <input
                                        type="radio"
                                        name="scanSource"
                                        value={source.name}
                                        checked={selectedSource === source.name}
                                        onChange={() => setSelectedSource(source.name)}
                                    />
                                    <span className={styles.sourceOptionIcon}>
                                        <Image
                                            src={source.icon}
                                            alt={`${source.name} logo`}
                                            width={18}
                                            height={18}
                                        />
                                    </span>
                                    <span>{source.name}</span>
                                </label>
                            ))}
                        </div>
                    </div>
                    {isLoading ? (
                        <div className={styles.scanPullLoading}>
                            <Loading />
                        </div>
                    ) : selectedSource === "Scanbot" ? (
                        <div className={styles.scanPullLibrary}>
                            <div className={styles.scanPullContentContainer}>
                                {/* Document List Section */}
                                <div className={`${styles.documentListSection} ${viewingDocument ? styles.documentListWithViewer : ''}`}>
                                    {/* Actions Bar */}
                                    <div className='flex items-center gap-2 justify-between mb-2 flex-col md:flex-row'>
                                        <div className={styles.selectAllContainer}>
                                            <input
                                                type="checkbox"
                                                id="selectAll"
                                                checked={selectedDocuments.length === documents.length && documents.length > 0}
                                                onChange={handleSelectAll}
                                                className={styles.selectAllCheckbox}
                                            />
                                            <label htmlFor="selectAll" className={styles.selectAllLabel}>
                                                Select All ({documents?.length || 0} documents)
                                            </label>
                                        </div>
                                        <button
                                            className={`${styles.uploadBtn} ${styles.uploadBtnPrimary}`}
                                            onClick={hadleBulkDownload}
                                            disabled={selectedDocuments.length === 0}
                                        >
                                            <FontAwesomeIcon icon={faDownload} />
                                            Download Selected ({selectedDocuments.length})
                                        </button>
                                    </div>
                                    {/* Documents List */}
                                    <div className={styles.documentsList}>
                                        {documents.map((document) => (
                                            <div key={document.id} className={`${styles.documentItem} ${viewingDocument?.id === document.id ? styles.documentItemActive : ''}`}>
                                                <div className={styles.documentCheckbox}>
                                                    <input
                                                        type="checkbox"
                                                        id={`doc-${document.id}`}
                                                        checked={selectedDocuments.includes(document.id)}
                                                        onChange={() => handleDocumentSelect(document.id)}
                                                        className={styles.documentCheckboxInput}
                                                    />
                                                </div>
                                                <div className={styles.documentIcon}>
                                                    <FontAwesomeIcon icon={faFileAlt} />
                                                </div>
                                                <div className={styles.documentInfo}>
                                                    <div className={styles.documentName}>
                                                        {document.name || 'Untitled Document'}
                                                    </div>
                                                    <div className={styles.documentMeta}>
                                                        <span className={styles.documentMetaItem}>
                                                            <FontAwesomeIcon icon={faCalendarAlt} />
                                                            {formatDate(document.createdAt)}
                                                        </span>
                                                        <span className={styles.documentMetaItem}>
                                                            <FontAwesomeIcon icon={faFileAlt} />
                                                            {document.pageCount} page{document.pageCount !== 1 ? 's' : ''}
                                                        </span>
                                                        {document.description && (
                                                            <span className={styles.documentDescription}>
                                                                {document.description}
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>
                                                <div className={styles.documentStatus}>
                                                    <span className={`${styles.statusBadge} ${getStatusClass(document.status)}`}>
                                                        {document.status}
                                                    </span>
                                                </div>
                                                <div className='flex items-center gap-1 x-col md:flex-row'>
                                                    {document.mergedURL && (
                                                        <button
                                                            className={`${styles.documentActionBtn} ${viewingDocument?.id === document.id ? styles.documentActionBtnActive : ''}`}
                                                            onClick={() => handleViewDocument(document)}
                                                            title="View Document"
                                                            disabled={loadingDocument}
                                                        >
                                                            <FontAwesomeIcon icon={faEye} />
                                                        </button>
                                                    )}
                                                    <button
                                                        className={styles.documentActionBtn}
                                                        // onClick={() => onDownload([document])}
                                                        title="Download Document"
                                                    >
                                                        <FontAwesomeIcon icon={faDownload} />
                                                    </button>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                                {/* Document Viewer Side Panel */}
                                {viewingDocument && (
                                    <div className={styles.documentSideViewer}>
                                        <div className={styles.sideViewerHeader}>
                                            <h3>{viewingDocument.name || 'Untitled Document'}</h3>
                                            <button
                                                className={styles.sideViewerClose}
                                                onClick={handleCloseViewer}
                                                title="Close Viewer"
                                            >
                                                <FontAwesomeIcon icon={faTimes} />
                                            </button>
                                        </div>
                                        <div className={styles.sideViewerContent}>
                                            {loadingDocument 
                                            ? (
                                                <div className={styles.sideViewerLoading}>
                                                    <Loading />
                                                    <p>Loading document...</p>
                                                </div>
                                            ) : documentUrl 
                                            ? (
                                                <iframe
                                                    src={documentUrl}
                                                    className={styles.sideViewerIframe}
                                                    title={viewingDocument.name || 'Document Viewer'}
                                                    frameBorder="0"
                                                    allowFullScreen
                                                />
                                            ) : (
                                                <div className={styles.sideViewerError}>
                                                    <p>Unable to load document preview</p>
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                )}
                            </div>
                            <div className={styles.modalFooter}>
                                <button
                                    className={`${styles.uploadBtn} ${styles.uploadBtnPrimary}`}
                                    onClick={() => setShowUploadModal(true)}
                                    disabled={selectedDocuments.length === 0}
                                >
                                    DoKrunch ({selectedDocuments.length})
                                </button>
                                <button
                                    className={`${styles.uploadBtn} ${styles.uploadBtnSecondary}`}
                                    onClick={onClose}
                                >
                                    Close
                                </button>
                            </div>
                        </div>
                    ) : (
                        <div className={styles.scanPullEmpty}>
                            {selectedSource} isn&apos;t connected yet. Please choose Scanbot to view documents.
                        </div>
                    )}
                </div>
            </DraggableModal>
            {showUploadModal && (
                <UploadModal
                    loan={loan}
                    onClose={() => setShowUploadModal(false)}
                    selectedDocuments={documents.filter(doc => selectedDocuments.includes(doc.id))}
                />
            )}
        </>
    )
}

export default ScanPullModal
