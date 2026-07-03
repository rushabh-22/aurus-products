import Layout from "@/components/layout/Layout";
import { useRouter } from 'next/router';
import { useResults } from "@/context/ResultsContext";
import { useState, useEffect } from 'react';
import { API } from "@/utils/API";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faList, faFilter, faThLarge, faVault, faPlus, faDownload } from "@fortawesome/free-solid-svg-icons";
import styles from '@/styles/document-vault.module.css';
import CardView from "@/components/documentVault/cardView";
import DocumentViewModal from "@/components/documentVault/documentViewModal";
import VaultLayout from "@/components/documentVault/VaultLayout";
import { inter } from "@/utils/fonts";
import Loading from "@/components/layout/Loading";
import LoanInfo from "@/components/documentVault/LoanInfo";
import ListView from "@/components/documentVault/listView";
import ConfirmModal from "@/components/shared/ConfirmModal";
import CategoryTabs from "@/components/documentVault/CategoryTabs";
import FileActions from "@/components/documentVault/FileActions";
import Metrics from "@/components/documentVault/metrics";
import FixedMetricsBar from "@/components/documentVault/FixedMetricsBar";
import UploadModal from "@/components/dashboard/UploadModal";
import { useAuth } from "@/context/AuthContext";
import { toast } from "react-toastify";
import { dispatchSubscriptionUsageRefresh } from "@/utils/subscriptionUsage";
import styled from '@/styles/document-vault.module.css';

const LoanDocVault = () => {

    const router = useRouter();
    const { loan_id } = router.query;
    const { selectedLoan, loanFiles, loading, fetchData, viewMode, setViewMode } = useResults();
    const [selectedCategory, setSelectedCategory] = useState('All');
    const [selectedDocument, setSelectedDocument] = useState(null);
    const [selectedFiles, setSelectedFiles] = useState([]);
    const [lastSelectedIndex, setLastSelectedIndex] = useState(null);
    const [showDocumentViewModal, setShowDocumentViewModal] = useState(false);
    const [showUploadModal, setShowUploadModal] = useState(false);
    const [showDeleteModal, setShowDeleteModal] = useState(false);
    const [documentToDelete, setDocumentToDelete] = useState(null);
    const [sortOrder, setSortOrder] = useState('recent');
    const { isChartsVisible } = useAuth();

    const handleCategoryClick = (categoryName) => {
        setSelectedCategory(categoryName);
        // Reset selected files when changing category
        setSelectedFiles([]);
    }

    useEffect(() => {
        if (showDocumentViewModal) return; // Prevent fetching data if modal is open
        // Force refresh when returning to vault page
        (async () => await fetchData(loan_id, true))();
    }, [loan_id]);

    useEffect(() => {
        const run = async () => {
            if (loanFiles.length === 0) {
                await fetchData(loan_id, true)
            }
        }
        run()
    }, [loanFiles, selectedLoan]);

    const handleDeleteFile = async (fileID) => {
        try {
            // console.log('deleting file', fileID);
            await API.delete(`/delete-file/${fileID}/`);
            dispatchSubscriptionUsageRefresh();
            await fetchData(loan_id, true); // Refresh the data after deletion
            setShowDeleteModal(false); // Close the modal
        } catch (error) {
            console.error('Error deleting file:', error);
            if (error.response) {
                const errorMessage = error.response.data?.error || 'Failed to delete file';
                toast.error(errorMessage);
            } else {
                toast.error('Failed to delete file');
            }
        }
    }

    const handleMultipleDocumentStatusUpdate = async () => {
        console.log('selectedFiles', selectedFiles);
    }

    // const filteredResults = selectedCategory === 'All'
    //     ? loanFiles.filter(doc => doc.status === 'completed')
    //     : loanFiles.filter(doc =>
    //         doc.status === 'completed' &&
    //         doc.document_category &&
    //         doc.document_category.some(category => category.name === selectedCategory)
    //     );
    const filteredResults = (
    selectedCategory === 'All'
        ? loanFiles.filter(doc => doc.status === 'completed')
        : loanFiles.filter(doc =>
            doc.status === 'completed' &&
            doc.document_category &&
            doc.document_category.some(category => category.name === selectedCategory)
        )
).sort((a, b) => {
    const dateA = new Date(a?.uploaded_at).getTime();
    const dateB = new Date(b?.uploaded_at).getTime();

    return sortOrder === 'recent'
        ? dateB - dateA
        : dateA - dateB;
});

    const handleFilesSelect = (id, index, event) => {
        if (event.nativeEvent?.shiftKey && lastSelectedIndex !== null) {
            // Shift+click: select range
            const startIndex = Math.min(lastSelectedIndex, index);
            const endIndex = Math.max(lastSelectedIndex, index);

            const rangeIds = filteredResults
                .slice(startIndex, endIndex + 1)
                .map(file => file.id);

            setSelectedFiles(prev => {
                const newSelected = new Set(prev);
                rangeIds.forEach(id => newSelected.add(id));
                return Array.from(newSelected);
            });
        } else {
            // Regular click: toggle single item
            if (selectedFiles.includes(id)) {
                setSelectedFiles(selectedFiles.filter(f => f !== id));
            } else {
                setSelectedFiles([...selectedFiles, id]);
            }

            // Update last selected index for future shift-clicks
            setLastSelectedIndex(index);
        }
    };

    const handleShowNextDocument = (isNext) => {
        const currentIndex = filteredResults.findIndex(doc => doc.id === selectedDocument.id);
        const nextIndex = isNext
            ? (currentIndex + 1) % filteredResults.length
            : (currentIndex - 1 + filteredResults.length) % filteredResults.length;
        if (nextIndex < 0 || nextIndex >= filteredResults.length) {
            return; // No next document available
        }
        setSelectedDocument(filteredResults[nextIndex]);
    };

    const handleViewDocument = (doc) => {
        setSelectedDocument(doc);
        setShowDocumentViewModal(true);
    };

    const { metricsData } = useResults();

    const downloadMismoFile = async () => {

        try {
            // Make API call to generate and download XML
            const response = await API.post('/generate-loan-xml/',
                { loan_id },
                {
                    responseType: 'blob', // Important: tells axios to handle binary data
                    headers: {
                        'Content-Type': 'application/json',
                    }
                }
            );

            // Create blob URL and trigger download
            const blob = new Blob([response.data], { type: 'application/xml' });
            const url = window.URL.createObjectURL(blob);

            // Create temporary download link
            const link = document.createElement('a');
            link.href = url;
            link.download = `${loan_id}_mismo34.xml`;

            // Trigger download
            document.body.appendChild(link);
            link.click();

            // Cleanup
            document.body.removeChild(link);
            window.URL.revokeObjectURL(url);

            // console.log('XML file downloaded successfully');
            return true;

        } catch (error) {
            console.error('Error downloading XML:', error);

            // Handle specific error cases
            if (error.response) {
                // Server responded with error status
                if (error.response.status === 404) {
                    throw new Error('Loan application data not found');
                } else if (error.response.status === 400) {
                    throw new Error('Invalid loan ID provided');
                } else if (error.response.status === 500) {
                    throw new Error('Server error while generating XML');
                } else {
                    throw new Error(`Server error: ${error.response.status}`);
                }
            } else if (error.request) {
                // Network error
                throw new Error('Network error - please check your connection');
            } else {
                // Other error
                throw new Error('An unexpected error occurred');
            }
        }
    }

    if (loading || !selectedLoan) {
        return <Loading />
    } else {
        return (
            <Layout title={`Document Vault`} backButton={true}>
                {isChartsVisible == false ?
                    <FixedMetricsBar selectedLoan={selectedLoan} metrics={metricsData} /> :
                    <div className="w-full flex flex-row items-stretch gap-3 px-2 py-2 overflow-x-auto">
                        <div className=" w-[30%] shrink-0">
                            <LoanInfo selectedLoan={selectedLoan} />
                        </div>
                        <div className="flex-1 min-w-0">
                            <Metrics />
                        </div>
                    </div>
                }
                <VaultLayout>
                    {selectedLoan
                        ? (
                            <div className={["content", inter.className].join(' ')}>
                                <div className={styles.documentMain}>
                                    <div className={styles.documentsHeader}>
                                        <div className="flex items-center gap-2">
                                            <CategoryTabs
                                                selectedCategory={selectedCategory}
                                                handleClick={handleCategoryClick}
                                                filter={['All', ...new Set(
                                                    loanFiles.flatMap(file =>
                                                        file.document_category.map(category => category.name)
                                                    )
                                                )]}
                                            />
                                        </div>
                                        <div className={styles.documentsActions}>
                                            <button
                                                className={styles.btnPrimary}
                                                onClick={downloadMismoFile}
                                            >
                                                <FontAwesomeIcon icon={faDownload} />
                                                Export MISMO 3.4 (XML)
                                            </button>
                                            <button
                                                className={styles.btnPrimary}
                                                onClick={() => setShowUploadModal(true)}
                                            >
                                                <FontAwesomeIcon icon={faPlus} />
                                                Add Documents
                                            </button>
                                            <button
                                                className={`${styles.viewBtn} ${viewMode === 'grid' ? styles.active : ''}`}
                                                title="Grid View"
                                                onClick={() => setViewMode('grid')}
                                            >
                                                <FontAwesomeIcon icon={faThLarge} />
                                            </button>
                                            <button
                                                className={`${styles.viewBtn} ${viewMode === 'list' ? styles.active : ''}`}
                                                title="List View"
                                                onClick={() => setViewMode('list')}
                                            >
                                                <FontAwesomeIcon icon={faList} />
                                            </button>
                                      <select
    value={sortOrder}
    onChange={(e) => setSortOrder(e.target.value)}
    className="h-[38px] px-3 rounded-md border border-gray-300 bg-white text-sm cursor-pointer outline-none"
>
    <option value="recent">Recent First</option>
    <option value="oldest">Oldest First</option>
</select>
                                        </div>
                                    </div>
                                    <div className='flex items-center justify-end mb-4 gap-4'>
                                        <FileActions
                                            selectedFiles={selectedFiles}
                                            setSelectedFiles={setSelectedFiles}
                                            filteredResults={filteredResults}
                                            refetchData={() => fetchData(loan_id, true)}
                                        />
                                    </div>
                                    {viewMode === 'grid'
                                        ? (
                                            <div className={styles.documentsGrid}>
                                                {filteredResults.length
                                                    ? filteredResults.map((doc, idx) => (
                                                        <CardView
                                                            key={idx}
                                                            doc={doc}
                                                            isSelected={selectedFiles.includes(doc.id)}
                                                            onSelectFile={(e) => handleFilesSelect(doc.id, idx, e)}
                                                            onViewDocument={handleViewDocument}
                                                            setShowDeleteModal={setShowDeleteModal}
                                                            setDocumentToDelete={() => setDocumentToDelete(doc)}
                                                        />
                                                    )) : (
                                                        <p>No documents to display.</p>
                                                    )}
                                            </div>
                                        ) : (
                                            <div className={styles.documentsList}>
                                                <div  className={`
        relative grid items-center gap-4
        px-2 py-2 rounded-t-xl
        hover:bg-[var(--light)]
        bg-[var(--bg-tertiary)]
        transition-all duration-200
        cursor-pointer
        border border-transparent
    `}
                                                 style={{
            gridTemplateColumns:
                '40px minmax(220px,2fr) minmax(110px,0.2fr) minmax(80px,1.3fr) minmax(170px,1fr) minmax(100px,0.7fr) 80px  120px'
        }}
                                                >
                                                     <div></div>

    <div className=" text-center">File Name</div>

    <div className=" text-left">Upload Date</div>

    <div className=" text-center">Document Category</div>

    <div className=" text-center">Document Status</div>

    <div className="flex flex-col text-right gap-2 leading-tight">
        <span>Audit</span>
        <span className="text-[12px] text-left normal-case font-medium">
            Created By
        </span>
    </div>

    <div className="flex flex-col gap-2 leading-tight">
        <span>&nbsp;</span>
        <span className="text-[12px] normal-case font-medium">
            Updated By
        </span>
    </div>

    <div className="text-center">Actions</div>
                                                </div>
                                                {filteredResults.length
                                                    ? filteredResults.map((doc, idx) => (
                                                        <ListView
                                                            key={idx}
                                                            doc={doc}
                                                            isSelected={selectedFiles.includes(doc.id)}
                                                            onSelectFile={(e) => handleFilesSelect(doc.id, idx, e)}
                                                            onViewDocument={handleViewDocument}
                                                            setShowDeleteModal={setShowDeleteModal}
                                                            setDocumentToDelete={() => setDocumentToDelete(doc)}
                                                        />
                                                    )) : (
                                                        <p>No documents to display.</p>
                                                    )}
                                            </div>
                                        )
                                    }
                                </div>
                                {showDocumentViewModal && selectedDocument && (
                                    <DocumentViewModal
                                        document={selectedDocument}
                                        multipleFiles={filteredResults.length > 1}
                                        onClose={() => setShowDocumentViewModal(false)}
                                        handleShowNextDocument={handleShowNextDocument}
                                    />
                                )}
                                {showDeleteModal && (
                                    <ConfirmModal
                                        data={{
                                            title: "Delete File",
                                            message: `Are you sure you want to delete the file ${documentToDelete.name}?`
                                        }}
                                        onConfirm={() => handleDeleteFile(documentToDelete.id)}
                                        onCancel={() => {
                                            setShowDeleteModal(false);
                                            setDocumentToDelete(null);
                                        }}
                                    />
                                )}
                                {showUploadModal && selectedLoan && (
                                    <UploadModal
                                        loan={selectedLoan}
                                        onClose={() => setShowUploadModal(false)}
                                        isAlreadyinDocVault={true}
                                    />
                                )}
                            </div>
                        ) : (
                            <div className={["content", inter.className].join(' ')}>
                                <h3>Fetching Data</h3>
                                <div className="spinner" />
                            </div>
                        )}
                </VaultLayout>
            </Layout>
        )
    }
}

export default LoanDocVault
