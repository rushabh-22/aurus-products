import { useState, useRef, useEffect } from 'react';
import Image from 'next/image';
import { useForm, useProcessing } from '@/context/1003FormContext';
import useFileUploader from '@/hooks/useFileUploader';
import useFileUploadManager from '@/hooks/useFileUploadManager';
import styles from '@/styles/1003.module.css';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCloudUploadAlt, faShieldAlt } from '@fortawesome/free-solid-svg-icons';
import FilePreviews from './FilePreviews';
import ProcessedFilePreviews from './ProcessedFilePreviews';
import DocumentViewModal from "@/components/documentVault/documentViewModal";
import DataValidation from '../DataValidation/DataValidation';
import UploadsTitle from '../../shared/UploadsTitle';
import ApplicationTabProgress from './ApplicationTabProgress';
import ProcessingPopup from './ProcessingPopup';
import { toast } from 'react-toastify';
// import DOBField from '../DataValidation/DOBField';
// import SexField from '../DataValidation/SexField';
// import SSNField from '../DataValidation/SSNField';
// import CitizenshipField from '../DataValidation/CitizenshipField';
// import AddressField from '../DataValidation/AddressField';
import SidebarFormNav from './SidebarValidationPage';
import { CheckCircle, Clock } from 'lucide-react';

const DocumentUpload = () => {

	const { loanID, files, fetchLoanData, saveFormData } = useForm();
	const { setIsFileProcessing } = useProcessing();
	const { uploadPoller, uploadInitiator } = useFileUploader();
	const {
		newFiles,
		previews,
		uploading,
		estimatedCredits,
		estimatingCredits,
		estimateError,
		handleFiles, handleRemoveFile,
		processUploads, clearAll
	} = useFileUploadManager();
	const [isDragging, setIsDragging] = useState(false);
	const [selectedDocument, setSelectedDocument] = useState(null);
	const [showDocumentViewModal, setShowDocumentViewModal] = useState(false);
	const fileInputRef = useRef(null);
	const [activeSection, setActiveSection] = useState('dob');

// const FIELD_MAP = {
//   dob: <DOBField />,
//   sex: <SexField />,
//   ssn: <SSNField />,
//   citizenship: <CitizenshipField />,
//   address: <AddressField />,
// };

	const pendingCount = Object.keys(previews).length;

  const [activeTab, setActiveTab] = useState("processed");

  // Auto-switch to Pending if new files are dropped
  useEffect(() => {
    if (pendingCount > 0) setActiveTab("pending");
    else setActiveTab("processed");
  }, [pendingCount]);

	useEffect(() => {
		// Clean up preview URLs when component unmounts or previews change
		return () => {
			// Check if previews is an object and not null/undefined
			Object.values(previews).forEach(preview => {
				if (preview.previewType === 'url') {
					URL.revokeObjectURL(preview.previewValue);
				}
			});
		};
	}, []);

	const triggerFileInput = () => {
		if (fileInputRef.current) {
			fileInputRef.current.click();
		}
	};

	const handleDragOver = (e) => {
		e.preventDefault();
		setIsDragging(true);
	};

	const handleDragLeave = (e) => {
		e.preventDefault();
		setIsDragging(false);
	};

	const handleDrop = (e) => {
		e.preventDefault();
		setIsDragging(false);

		if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
			// Get the newly dropped files
			const droppedFiles = e.dataTransfer.files;

			// Check for duplicates against existing files
			const existingFiles = newFiles || [];
			const existingFileIds = Array.from(existingFiles).map(f => `${f.name}-${f.lastModified}`);

			// Filter out duplicates from new files
			const uniqueNewFiles = Array.from(droppedFiles).filter(file => {
				const fileId = `${file.name}-${file.lastModified}`;
				return !existingFileIds.includes(fileId);
			});

			// If there are new unique files, process them through handleFiles
			if (uniqueNewFiles.length > 0) {
				// Convert uniqueNewFiles array back to a FileList-like object
				const fileList = {
					length: uniqueNewFiles.length,
					item: (index) => uniqueNewFiles[index],
					...uniqueNewFiles
				};

				// Pass the new files to handleFiles for processing
				handleFiles(fileList);
			}
		}
	};

	const handleUploadAndProcess = async (e) => {
		e.preventDefault();
		try {
			setIsFileProcessing(true);
			await processUploads(
				loanID,
				saveFormData,
				() => fetchLoanData(loanID),
				uploadInitiator,
				uploadPoller
			);
			// Ensure freshest identities after backend post-processing completes
			setTimeout(() => fetchLoanData(loanID), 1200);

			// Show success message after processing completes
			toast.success("Document processing complete. Please validate borrower identities.", {
				autoClose: 5000, // Longer duration since it's an instruction
				hideProgressBar: false,
				closeOnClick: true,
				pauseOnHover: true,
				draggable: true,
			});

		} catch (error) {
			console.error("Upload failed:", error);
			toast.error(error?.message || 'File processing failed. Please try again.');
		} finally {
			setIsFileProcessing(false);
		}
	};

	const handleViewDocument = (doc) => {
		setSelectedDocument(doc);
		setShowDocumentViewModal(true);
	};

	const handleShowNextDocument = (isNext) => {
		const currentIndex = files.findIndex(doc => doc.id === selectedDocument.id);
		const nextIndex = isNext
			? (currentIndex + 1) % files.length
			: (currentIndex - 1 + files.length) % files.length;
		if (nextIndex < 0 || nextIndex >= files.length) {
			return; // No next document available
		}
		setSelectedDocument(files[nextIndex]);
	};

	let previewLength = Object.keys(previews).length;

	

	console.log("TEXT")

	return (
		<div className=' h-auto w-full'>
		<div className={styles.formPage}>
			{/* <div className={styles.formTitle}>
				<h2>Document Upload</h2>
			</div>
			<div className='font-semibold text-gray-700 text-xl'>Upload Your Documents</div> */}
			
			<div className=' flex flex-row  gap-6 w-full  h-fit '>
				<div className=' w-[55%] '>
					<div
					className={`${styles.uploadArea} ${isDragging ? styles.dragging : ''}`}
					onDrop={handleDrop}
					onDragOver={handleDragOver}
					onDragLeave={handleDragLeave}
					onClick={triggerFileInput}
					style={uploading ? { pointerEvents: 'none', opacity: 0.5, cursor: 'not-allowed' } : {}}
				>
					<input
						type="file"
						ref={fileInputRef}
						style={{ display: 'none' }}
						onChange={(e) => handleFiles(e.target.files)}
						// accept=".pdf,.jpg,.jpeg,.png,.bmp,.tiff,.doc,.docx"
						multiple
					/>
					<div className=' flex flex-col h-full justify-center text-center items-center'>
					<div className={styles.uploadIcon}>
						<FontAwesomeIcon icon={faCloudUploadAlt} />
					<div className={styles.uploadText}>
						Drop files here or click to upload
					</div>
					<p className={styles.uploadSubtext}>
						Support for PDF, JPG, PNG and other image file types.
					</p>
					</div>
					<div className={styles.securityNotice}>
  <FontAwesomeIcon icon={faShieldAlt}  />
  <span>Your documents are protected with 256-bit AES encryption and processed by Azure AI Forms Recognizer.</span>
                    </div>
					</div>
					
				</div>
				</div>
				<div className=' w-[45%]'>
					<ApplicationTabProgress previews={Object.values(previews)} />
				</div>
			</div>
			
			
			<div className={styles.fileInfoContainer}>
				 <div className="w-[55%] space-y-5">
					<div className=' flex flex-row justify-between items-center text-center'>
						<h1 className=' text-2xl font-bold whitespace-nowrap text-text-primary'>Documents Processor</h1>
						{/* <h3 className=' text-xs font-medium text-text-secondary'>Manage your pending and processed files</h3> */}
						<div className="flex items-center bg-[var(--primary-light)] p-0.5 rounded-lg w-[50%] gap-2">
        <button
          onClick={() => setActiveTab("pending")}
          className={`flex flex-row gap-1.5 justify-center w-[50%] items-center text-center p-2 rounded-lg border border-border-color text-sm font-semibold 
            ${activeTab === "pending" 
              ? "bg-white text-primary " 
              : "bg-inherit text-text-tertiary "}`}
        >
        <span className=' flex flex-row text-center mt-0.5 justify-center items-center'><Clock className=' text-sm w-4 h-4 ' /></span> <span>Pending {previewLength > 0 ? `(${previewLength})` : ''}</span>
        </button>

        <button
          onClick={() => setActiveTab("processed")}
          className={`flex flex-row gap-1.5 justify-center w-[50%] items-center text-center p-2 rounded-lg border border-border-color text-sm font-semibold 
            ${activeTab === "processed" 
              ? "bg-white text-primary" 
              : "bg-inherit text-text-tertiary"}`}
        >
          <span className=' flex flex-row text-center mt-0.5 justify-center items-center'><CheckCircle className=' text-sm w-4 h-4' /></span> <span>Processed {files.length > 0 ? `(${files.length})` : ''}</span>
        </button>
      </div>
					</div>
      {/* Tabs */}
      
      {/* Content Area */}
      <div className="w-full space-y-4">

        {/* PENDING */}
        {activeTab === "pending" && (
          <>
            {pendingCount === 0 ? (
              <div className="text-gray-400 h-[350px] text-center text-sm py-10">
                No pending uploads
              </div>
            ) : (
              <div className=' h-[500px] overflow-hidden'>
				<UploadsTitle
					previews={Object.values(previews)}
					uploading={uploading}
					handleClearAll={clearAll}
					handleUploadAndProcess={handleUploadAndProcess}
					estimatedCredits={estimatedCredits}
					estimatingCredits={estimatingCredits}
					estimateError={estimateError}
				/>
				<FilePreviews
                previews={previews}
                uploading={uploading}
                handleRemoveFile={handleRemoveFile}
              />
			  </div>
            )}
          </>
        )}

        {/* PROCESSED */}
        {activeTab === "processed" && (
          <div>
            {/* <h2 className="text-gray-700 font-semibold mb-2">
              Processed Files ({files.length})
            </h2> */}

            <ProcessedFilePreviews handleViewDocument={handleViewDocument} />
          </div>
        )}
      </div>
                </div>
				<div className=' w-[45%]'>
					<DataValidation />
				</div>
			</div>
<div>
	<SidebarFormNav />
</div>


			{showDocumentViewModal && selectedDocument && (
				<DocumentViewModal
					document={selectedDocument}
					multipleFiles={files.length > 1}
					onClose={() => setShowDocumentViewModal(false)}
					handleShowNextDocument={handleShowNextDocument}
				/>
			)}
		
			
			
		</div>
			<div className=' flex flex-col w-full  h-full '>
					{Object.keys(previews).length > 0 && Object.values(previews).filter(p => p.status !== 'pending').length > 0 && (
				<ProcessingPopup previews={Object.values(previews)} />
			)}
			</div>
		</div>
	)
}

export default DocumentUpload
