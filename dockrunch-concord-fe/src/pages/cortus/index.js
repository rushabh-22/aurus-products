import React, { useState, useRef, useEffect } from 'react';
import { useRouter } from 'next/router';
import Layout from '@/components/layout/Layout';
import DraggableModal from '@/components/shared/DraggableModal';
import styles from '@/styles/dashboard.module.css';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
    faCloudUploadAlt,
    faFilePdf,
    faFileAlt,
    faImage,
    faTimes,
    faUpload,
    faUser,
    faEnvelope,
    faBuilding,
    faPhone,
    faTrash,
    faPlus,
    faSearch,
    faFileExcel,
    faFileCode
} from '@fortawesome/free-solid-svg-icons';
import { inter } from '@/utils/fonts';
import { CortusAllowedTypes } from '@/utils/lib';
import { useAuth } from '@/context/AuthContext'
import { toast } from 'react-toastify';
import { getUserDisplayName } from '@/utils/userDisplay';

const CortusConfiguration = () => {
    const router = useRouter();
    const { user } = useAuth();
    const userDisplayName = getUserDisplayName(user);
    // Modal state
    const [showModal, setShowModal] = useState(false);

    // Form state
    const [formData, setFormData] = useState({
        minimum_access_level: 'junior',
        category: 'general'
    });

    // File upload state (using the same structure as UploadModal)
    const [files, setFiles] = useState([]);
    const [previews, setPreviews] = useState([]);
    const [isDragging, setIsDragging] = useState(false);
    const [uploading, setUploading] = useState(false);
    const [documentDetails, setDocumentDetails] = useState([]);
    const fileInputRef = useRef(null);

    console.log("Selected files:", files);

    // Cleanup preview URLs on unmount (same as UploadModal)
    useEffect(() => {
        return () => {
            Object.values(previews).forEach(preview => {
                if (preview.previewType === 'url') {
                    URL.revokeObjectURL(preview.previewValue);
                }
            });
        };
    }, []);

    // Handle form input changes
    const handleInputChange = (e) => {
        const { name, value } = e.target;
        setFormData(prev => ({
            ...prev,
            [name]: value
        }));
    };

    useEffect(() => {
        getDocumentDetails('all', 'all');
    }, []);

    const getDocumentDetails = async (min_access_level = 'all', category = 'all') => {
        try {
            const token = localStorage.getItem('accessToken');
            const response = await fetch(`/api/cortus/get-document-details/?min_access_level=${min_access_level}&category=${category}`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });

            if (!response.ok) {
                const errorData = await response.text();
                throw new Error(`Error from external API: ${errorData}`);
            }

            const data = await response.json();
            setDocumentDetails(data);

        } catch (error) {
            console.error("Error getting document details:", error);
        }
    }

    // Handle files (exact same logic as UploadModal)
    const handleFiles = (selectedfiles) => {
        // Filter files based on their types
        const files = Array.from(selectedfiles).filter(file =>
            CortusAllowedTypes.includes(file.type)
        );
        if (files.length !== selectedfiles.length) toast.warning('Some files are not supported. Please check the file types and convert them to pdf or image format.');

        if (files.length > 0) {
            // Update files - combine with existing files instead of replacing
            setFiles(prevFiles => {
                const prevFilesArray = prevFiles ? Array.from(prevFiles) : [];
                // Filter out new files that have duplicate names
                const existingFileNames = prevFilesArray.map(file => file.name);
                const newFilesArray = Array.from(files).filter(file =>
                    !existingFileNames.includes(file.name)
                );

                // If no new unique files, return the previous files array
                if (newFilesArray.length === 0) return prevFilesArray;

                return [...prevFilesArray, ...newFilesArray];
            });

            // Get current previews object for updating
            setPreviews(prevPreviews => {
                const existingPreviews = prevPreviews || {};
                const newPreviewsObj = {};

                // Get the starting index for new files
                const startIndex = Object.keys(existingPreviews).length;

                // Get existing file names from previews
                const existingFileNames = Object.values(existingPreviews).map(preview => preview.name);

                // Process each file
                let uniqueFileCount = 0;
                Array.from(files).forEach(file => {

                    // Skip files with duplicate names
                    if (existingFileNames.includes(file.name)) {
                        return;
                    }

                    // Current index for this unique file in the overall collection
                    const currentIndex = startIndex + uniqueFileCount;
                    uniqueFileCount++;

                    // Create a unique identifier for the file
                    const id = `${file.name}-${file.lastModified}`;

                    // Common file information to include in all previews
                    const fileInfo = {
                        id,
                        name: file.name,
                        size: file.size,
                        type: file.type,
                        status: 'pending',
                        progress: 0,
                        fileID: null,
                        taskID: null,
                        step: null
                    };

                    if (file.type.startsWith('image/')) {
                        // For images, create an object URL for preview
                        const previewUrl = URL.createObjectURL(file);
                        newPreviewsObj[currentIndex] = {
                            ...fileInfo,
                            previewType: 'url',
                            previewValue: previewUrl
                        };
                    } else {
                        // For non-image files, determine icon type
                        let fileType = 'default';
                        if (file.type === 'application/pdf') {
                            fileType = 'pdf';
                        } else if (file.type.includes('word')) {
                            fileType = 'word';
                        } else if (file.type.includes('sheet') || file.type.includes('excel')) {
                            fileType = 'excel';
                        } else if (file.type.includes('markdown') || file.type.includes('md')) {
                            fileType = 'markdown';
                        } else if (file.type === 'text/plain') {
                            fileType = 'text';
                        }

                        newPreviewsObj[currentIndex] = {
                            ...fileInfo,
                            previewType: 'icon',
                            previewValue: fileType
                        };
                    }
                });

                // If no new unique files, return the existing previews
                if (Object.keys(newPreviewsObj).length === 0) {
                    return existingPreviews;
                }

                // Return the updated previews object with both existing and new previews
                return { ...existingPreviews, ...newPreviewsObj };
            });
        }
    };

    // Trigger file input (same as UploadModal)
    const triggerFileInput = () => {
        if (fileInputRef.current) {
            fileInputRef.current.click();
        }
    };

    // Drag and drop handlers (same as UploadModal)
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
            const newFiles = e.dataTransfer.files;

            // Check for duplicates against existing files
            const existingFiles = files || [];
            const existingFileIds = Array.from(existingFiles).map(f => `${f.name}-${f.lastModified}`);

            // Filter out duplicates from new files
            const uniqueNewFiles = Array.from(newFiles).filter(file => {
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

    // Handle upload and process (updated to use Cloudinary and then the backend)
    const handleUploadAndProcess = async (e) => {
        e.preventDefault();
        if (files.length === 0) return;

        setUploading(true);

        try {
            // Step 1: Upload all files to Cloudinary
            const uploadPromises = files.map((file, index) => {
                return new Promise((resolve, reject) => {
                    setPreviews(prev => ({
                        ...prev,
                        [index]: { ...prev[index], status: 'uploading' }
                    }));

                    const reader = new FileReader();
                    reader.readAsDataURL(file);
                    reader.onload = async (event) => {
                        try {
                            const fileData = event.target.result;
                            const res = await fetch('/api/upload-to-cloudinary', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ data: fileData }),
                            });


                            if (!res.ok) {
                                throw new Error('Cloudinary upload failed');
                            }

                            const cloudinaryData = await res.json();
                            setPreviews(prev => ({
                                ...prev,
                                [index]: { ...prev[index], status: 'processing', progress: 50 }
                            }));
                            resolve({ file, url: cloudinaryData.url });
                        } catch (error) {
                            reject(error);
                        }
                    };
                    reader.onerror = (error) => {
                        setPreviews(prev => ({ ...prev, [index]: { ...prev[index], status: 'error', error: 'File read error' } }));
                        reject(error);
                    };
                });
            });

            const uploadResults = await Promise.allSettled(uploadPromises);
            const successfulUploads = uploadResults
                .filter(result => result.status === 'fulfilled')
                .map(result => result.value);

            if (successfulUploads.length === 0) {
                throw new Error("All file uploads failed. Please try again.");
            }

            // Step 2: Send file URLs and metadata to the backend
            const token = localStorage.getItem('accessToken');
            const payload = {
                documents: successfulUploads.map(result => ({
                    category: formData.category,
                    min_access_level: getAccessLevelNumber(formData.minimum_access_level),
                    file_url: result.url
                }))
            };

            const response = await fetch('/api/cortus/process-documents/', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify(payload)
            });

            if (!response.ok) {
                const errorData = await response.text();
                throw new Error(`Error from external API: ${errorData}`);
            }

            const data = await response.json();

            // Step 3: Poll for task status
            if (data.successful_creations && data.successful_creations.length > 0) {
                const pollingPromises = data.successful_creations.map(task => {
                    const upload = successfulUploads.find(u => u.url === task.file_url);
                    if (upload) {
                        const previewEntry = Object.entries(previews).find(([, p]) => p.id === `${upload.file.name}-${upload.file.lastModified}`);
                        if (previewEntry) {
                            const previewIndex = previewEntry[0];
                            setPreviews(prev => ({
                                ...prev,
                                [previewIndex]: {
                                    ...prev[previewIndex],
                                    taskID: task.task_id
                                }
                            }));
                            return pollTaskStatus(task.task_id, previewIndex);
                        }
                    }
                    return Promise.resolve();
                });
                await Promise.all(pollingPromises);
            }

        } catch (error) {
            console.error("Upload and process error:", error);
            toast.error(`An error occurred: ${error.message}`);
        } finally {
            setUploading(false);
        }
    };

    const pollTaskStatus = async (task_id, previewIndex) => {
        const token = localStorage.getItem('accessToken');
        const pollInterval = 1500;
        const maxAttempts = 100;
        let attempts = 0;
        let taskCompleted = false;

        while (attempts < maxAttempts && !taskCompleted) {
            try {
                const response = await fetch(`/api/cortus/check-task-status?task_id=${task_id}`, {
                    headers: { 'Authorization': `Bearer ${token}` }
                });

                if (response.status === 429) {
                    console.log(`Rate limited for task ${task_id}, waiting longer...`);
                    await new Promise(resolve => setTimeout(resolve, 5000));
                    continue;
                }

                if (!response.ok) {
                    throw new Error(`Status check failed with status: ${response.status}`);
                }

                const data = await response.json();
                const state = data.state;

                switch (state) {
                    case 'SUCCESS':
                        setPreviews(prev => ({
                            ...prev,
                            [previewIndex]: { ...prev[previewIndex], status: 'complete', progress: 100, step: data.step, result: data.result }
                        }));
                        taskCompleted = true;
                        break;
                    case 'FAILURE':
                        setPreviews(prev => ({
                            ...prev,
                            [previewIndex]: { ...prev[previewIndex], status: 'error', progress: data.progress, error: data.error || data.status, step: data.step }
                        }));
                        taskCompleted = true;
                        break;
                    case 'PROGRESS':
                        setPreviews(prev => ({
                            ...prev,
                            [previewIndex]: {
                                ...prev[previewIndex],
                                status: 'processing',
                                progress: data.progress,
                                step: data.step || data.status
                            }
                        }));
                        break;
                    case 'PENDING':
                        // Task is still pending, continue polling
                        break;
                    default:
                        console.error(`Unknown task state for task ${task_id}:`, state);
                        setPreviews(prev => ({
                            ...prev,
                            [previewIndex]: { ...prev[previewIndex], status: 'error', error: `Unknown state: ${state}` }
                        }));
                        taskCompleted = true;
                        break;
                }
            } catch (error) {
                console.error(`Error checking status for task ${task_id}:`, error);
                setPreviews(prev => ({
                    ...prev,
                    [previewIndex]: { ...prev[previewIndex], status: 'error', progress: 0, error: 'Status check failed' }
                }));
                taskCompleted = true;
            }

            if (!taskCompleted) {
                attempts++;
                await new Promise(resolve => setTimeout(resolve, pollInterval));
            }
        }

        if (!taskCompleted) {
            setPreviews(prev => ({
                ...prev,
                [previewIndex]: { ...prev[previewIndex], status: 'error', progress: 0, error: 'Processing timeout' }
            }));
        }
    };


    // Helper function to convert access level to number
    const getAccessLevelNumber = (level) => {
        switch (level) {
            case 'junior': return 1;
            case 'manager': return 2;
            case 'senior': return 3;
            default: return 1;
        }
    };

    // Helper function to get document type from MIME type
    const getDocumentType = (mimeType) => {
        if (mimeType === 'application/pdf') return 'PDF';
        if (mimeType.includes('word')) return 'DOCX';
        if (mimeType.includes('sheet') || mimeType.includes('excel')) return 'XLSX';
        if (mimeType.startsWith('image/')) return 'IMAGE';
        return 'OTHER';
    };

    // Handle remove file (same as UploadModal)
    const handleRemoveFile = (index) => {
        const preview = previews[index];
        // Remove the file from files array using the id from the preview
        setFiles(prev => prev.filter(f => `${f.name}-${f.lastModified}` !== preview.id));

        // Remove only the specific preview from the previews array
        setPreviews(prevPreviews => {
            const newPreviews = { ...prevPreviews };
            delete newPreviews[index];

            // Reindex the remaining previews to keep indices continuous
            const reindexedPreviews = {};
            Object.values(newPreviews).forEach((preview, idx) => {
                reindexedPreviews[idx] = preview;
            });

            return reindexedPreviews;
        });

        // If the removed file was an image, revoke the object URL to prevent memory leaks
        if (preview.previewType === 'url') {
            URL.revokeObjectURL(preview.previewValue);
        }
    };

    // Handle view details (adapted from UploadModal)
    const handleViewDetails = () => {
        setShowModal(false);
        // Navigate to processing history page or show results
        console.log('View details clicked');
    };

    // Clear all data
    const handleClearAll = () => {
        setFiles([]);
        setPreviews([]);
        setFormData({
            minimum_access_level: 'junior',
            category: 'general'
        });
    };

    // Close modal
    const handleCloseModal = () => {
        setShowModal(false);
        handleClearAll();
    };

    // Status checks (same as UploadModal)
    const isPending = (obj) => obj.status === 'pending';
    const isComplete = (obj) => obj.status === 'complete' || obj.status === 'error';
    const isProcessing = (
        Object.values(previews).length > 0 &&
        !Object.values(previews).every(isPending) && // Not all pending
        !Object.values(previews).every(isComplete)   // Not all complete
    );

    const isProcessingComplete = (
        Object.values(previews).length > 0 && Object.values(previews).every(obj => ['complete', 'error'].includes(obj.status))
    );

    const isUploadEnabled = (
        Object.values(previews).length > 0 && Object.values(previews).every(obj => obj.status === 'pending')
    ) || Object.values(previews).length === 0;

    // Get file icon
    const getFileIcon = (fileType) => {
        switch (fileType) {
            case 'pdf':
                return <FontAwesomeIcon icon={faFilePdf} className={styles.filePdf} />;
            case 'word':
                return <FontAwesomeIcon icon={faFileAlt} className={styles.fileWord} />;
            case 'excel':
                return <FontAwesomeIcon icon={faFileExcel} className={styles.fileExcel} />;
            case 'markdown':
                return <FontAwesomeIcon icon={faFileCode} className={styles.fileCode} />;
            case 'text':
                return <FontAwesomeIcon icon={faFileAlt} className={styles.fileText} />;
            default:
                return <FontAwesomeIcon icon={faFileAlt} className={styles.fileDefault} />;
        }
    };

    // Format file size
    const formatFileSize = (bytes) => {
        if (bytes === 0) return '0 Bytes';
        const k = 1024;
        const sizes = ['Bytes', 'KB', 'MB', 'GB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
    };

    const statusStyleNames = {
        pending: styles.statusNew,
        uploading: styles.statusInProgress,
        processing: styles.statusInProgress,
        complete: styles.statusCompleted,
        error: styles.statusFailed
    };

    return (
        <Layout title={'Cortus Configuration'}>
            <div className={`${styles.container} ${inter.className}`}>
                <div className={styles.header}>
                    <h2>Cortus Document Management</h2>
                    <div className={styles.notifications}>
                        <button
                            className={`${styles.uploadBtn} ${styles.uploadBtnPrimary}`}
                            onClick={() => setShowModal(true)}
                        >
                            <FontAwesomeIcon icon={faPlus} />
                            New Document Upload
                        </button>
                    </div>
                </div>

                {/* Welcome Section */}
                <div className={styles.formSection}>
                    {/* <div className={styles.formSectionTitle}>
                        Welcome to Cortus Configuration
                    </div> */}
                    <div className="px-4 py-2">
                        <p className="text-gray-600">
                            Use this interface to upload and manage your documents. Click the "New Document Upload" button to get started.
                        </p>
                        <div className={styles.metricRow}>
                            <div className={styles.metricCard}>
                                <h3 className={styles.metricTitle}>Total Documents</h3>
                                <p className={styles.metricValue}>{documentDetails.total ?? 0}</p>
                            </div>
                            <div className={styles.metricCard}>
                                <h3 className={styles.metricTitle}>Processed Today</h3>
                                <p className={styles.metricValue}>{documentDetails.processed_today ?? 0}</p>
                            </div>
                            <div className={styles.metricCard}>
                                <h3 className={styles.metricTitle}>Success Rate</h3>
                                <p className={styles.metricValue}>{Math.round(documentDetails.success_rate * 100, 2) ?? 0}%</p>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Upload Modal (using exact structure from UploadModal) */}
                {showModal && (
                    <DraggableModal
                        title="Upload Documents to Cortus"
                        onClose={handleCloseModal}
                        initialSize={{ width: 900, height: 600 }}
                        className={inter.className}
                    >
                        <div className={styles.uploadContent}>
                            {/* Basic Information Form */}
                            <div className={styles.formSection}>
                                <div className={styles.formSectionTitle}>
                                    <FontAwesomeIcon icon={faUser} className="mr-2" />
                                    Information About the Document
                                </div>

                                {/* <div className={styles.formRow}>
                                    <div className={styles.formGroup}>
                                        <label className={styles.formLabel}>
                                            <FontAwesomeIcon icon={faUser} className="mr-1" />
                                            Full Name *
                                        </label>
                                        <input
                                            type="text"
                                            name="name"
                                            value={formData.name}
                                            onChange={handleInputChange}
                                            className={styles.searchInput}
                                            required
                                            placeholder="Enter your full name"
                                        />
                                    </div>

                                    <div className={styles.formGroup}>
                                        <label className={styles.formLabel}>
                                            <FontAwesomeIcon icon={faEnvelope} className="mr-1" />
                                            Email Address *
                                        </label>
                                        <input
                                            type="email"
                                            name="email"
                                            value={formData.email}
                                            onChange={handleInputChange}
                                            className={styles.searchInput}
                                            required
                                            placeholder="Enter your email"
                                        />
                                    </div>
                                </div> */}

                                {/* <div className={styles.formRow}>
                                    <div className={styles.formGroup}>
                                        <label className={styles.formLabel}>
                                            <FontAwesomeIcon icon={faBuilding} className="mr-1" />
                                            Document Type
                                        </label>
                                        <input
                                            type="text"
                                            name="organization"
                                            value={formData.organization}
                                            onChange={handleInputChange}
                                            className={styles.searchInput}
                                            placeholder="Enter your organization"
                                        />
                                    </div>

                                    <div className={styles.formGroup}>
                                        <label className={styles.formLabel}>
                                            <FontAwesomeIcon icon={faPhone} className="mr-1" />
                                            Phone Number
                                        </label>
                                        <input
                                            type="tel"
                                            name="phone"
                                            value={formData.phone}
                                            onChange={handleInputChange}
                                            className={styles.searchInput}
                                            placeholder="Enter your phone number"
                                        />
                                    </div>
                                </div> */}

                                <div className={styles.formRow}>
                                    <div className={styles.formGroup}>
                                        <label className={styles.formLabel}>Category</label>
                                        <select
                                            name="category"
                                            value={formData.category}
                                            onChange={handleInputChange}
                                            className={styles.searchInput}
                                        >
                                            <option value="general">General</option>
                                            <option value="policy">Policy Documents</option>
                                            <option value="financial">Financial Documents</option>
                                        </select>
                                    </div>

                                    <div className={styles.formGroup}>
                                        <label className={styles.formLabel}>Minimum Access Level</label>
                                        <select
                                            name="minimum_access_level"
                                            value={formData.minimum_access_level}
                                            onChange={handleInputChange}
                                            className={styles.searchInput}
                                        >
                                            <option value="junior">Junior</option>
                                            <option value="manager">Manager</option>
                                            <option value="senior">Senior</option>
                                        </select>
                                    </div>
                                </div>
                            </div>

                            {/* File Upload Section - exact structure from UploadModal */}
                            {(uploading || isProcessing)
                                ? (
                                    <div className={styles.processingStatus}>
                                        <p>Uploading & Processing</p>
                                        <div className='spinner' />
                                    </div>
                                ) : isUploadEnabled && (
                                    <>
                                        <p className='m-0'>Please upload your documents - {userDisplayName}</p>
                                        <div
                                            className={`${styles.uploadArea} ${isDragging ? styles.dragging : ''}`}
                                            onDrop={handleDrop}
                                            onDragOver={handleDragOver}
                                            onDragLeave={handleDragLeave}
                                            onClick={triggerFileInput}
                                        >
                                            <input
                                                type="file"
                                                ref={fileInputRef}
                                                style={{ display: 'none' }}
                                                onChange={(e) => handleFiles(e.target.files)}
                                                multiple
                                            />
                                            <div className={styles.uploadIcon}>
                                                <FontAwesomeIcon icon={faCloudUploadAlt} />
                                            </div>
                                            <div className={styles.uploadText}>
                                                Drop files here or click to upload
                                            </div>
                                            <div className={styles.uploadSubtext}>
                                                Support for PDF, DOCX, XLSX, TXT, .MD, and other text file types.
                                            </div>
                                        </div>
                                    </>
                                )
                            }

                            {/* File Previews - using the same structure */}
                            {Object.keys(previews).length > 0 && (
                                <div className={styles.previews}>
                                    {Object.entries(previews).map(([index, preview]) => (
                                        <div key={index}>
                                            <div className={styles.imagePreview}>
                                                {preview.previewType === 'url' ? (
                                                    <img
                                                        src={preview.previewValue}
                                                        alt={preview.name}
                                                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                                                    />
                                                ) : (
                                                    <div className={styles.iconPreview}>
                                                        {getFileIcon(preview.previewValue)}
                                                    </div>
                                                )}
                                            </div>
                                            <div className={styles.fileInfo}>
                                                <div className={styles.fileName}>{preview.name}</div>
                                                <div className={styles.fileSize}>{formatFileSize(preview.size)}</div>
                                            </div>
                                            <div className={`${styles.status} ${statusStyleNames[preview.status] || styles.statusNew}`}>
                                                {preview.step || (preview.status.charAt(0).toUpperCase() + preview.status.slice(1))}
                                            </div>
                                            <button
                                                className={styles.removeFile}
                                                onClick={() => handleRemoveFile(index)}
                                                disabled={uploading || isProcessing}
                                            >
                                                <FontAwesomeIcon icon={faTrash} />
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>

                        {/* Modal Actions - same structure as UploadModal */}
                        <div className={styles.uploadActions}>
                            <button
                                className={`${styles.uploadBtn} ${styles.uploadBtnSecondary}`}
                                onClick={handleCloseModal}
                            >
                                Cancel
                            </button>
                            {isProcessingComplete
                                ? (
                                    <button
                                        className={`${styles.uploadBtn} ${styles.uploadBtnPrimary}`}
                                        onClick={() => handleViewDetails()}
                                    >
                                        <FontAwesomeIcon icon={faSearch} />
                                        View Details
                                    </button>
                                ) : (
                                    <button
                                        className={`${styles.uploadBtn} ${styles.uploadBtnPrimary}`}
                                        onClick={handleUploadAndProcess}
                                        disabled={!files.length || uploading || isProcessing}
                                    >
                                        Upload Document{files.length > 1 ? 's' : ''}
                                    </button>
                                )
                            }
                        </div>
                    </DraggableModal>
                )}
            </div>
        </Layout>
    );
};

export default CortusConfiguration;
