import { useState } from 'react';
import styles from '@/styles/1003.module.css';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
    faFile, faFileWord, faFilePdf,
} from '@fortawesome/free-solid-svg-icons';
import useTruncateFilename from '@/hooks/useTruncateFilename';
import { useForm } from '@/context/1003FormContext';
import { useAuth } from '@/context/AuthContext';
import CategoryTabs from '@/components/documentVault/CategoryTabs';
import { isFallbackCategoryDocument } from '@/components/documentVault/FileStatusComponents';
import DocumentCategoryAssignment from '@/components/documentVault/DocumentCategoryAssignment';
// import { CategoryList } from '@/utils/lib';

const getPreviewInfo = (fileName, fileUrl) => {
    const extension = fileName.split('.').pop().toLowerCase();

    // For images, use the URL as preview
    if (['jpg', 'jpeg', 'png', 'gif', 'bmp', 'webp', 'jfif'].includes(extension)) {
        return {
            previewType: "url",
            previewValue: fileUrl
        };
    }

    // For PDFs, use icon preview
    if (extension === 'pdf') {
        return {
            previewType: "icon",
            previewValue: "pdf"
        };
    }

    // For other document types, use appropriate icons
    const iconMap = {
        'doc': 'doc',
        'docx': 'doc',
        'xls': 'excel',
        'xlsx': 'excel',
        'ppt': 'powerpoint',
        'pptx': 'powerpoint',
        'txt': 'text',
        'csv': 'csv'
    };

    return {
        previewType: "icon",
        previewValue: iconMap[extension] || "file"
    };
};

const convertProcessedToPreviewFormat = (processedFiles) => {
    const convertedFiles = {};

    processedFiles.forEach((file, index) => {
        // Determine preview type and value based on file extension/type
        const previewInfo = getPreviewInfo(file.name, file.file);

        convertedFiles[index.toString()] = {
            // type: getFileType(file.name), // Infer type from filename
            fileID: file.id, // Use the processed file ID
            previewType: previewInfo.previewType,
            previewValue: previewInfo.previewValue,
        };
    });

    return convertedFiles;
};

// Helper function to infer MIME type from filename
// const getFileType = (fileName) => {
//     const extension = fileName.split('.').pop().toLowerCase();

//     const mimeTypes = {
//         'pdf': 'application/pdf',
//         'jpg': 'image/jpeg',
//         'jpeg': 'image/jpeg',
//         'png': 'image/png',
//         'gif': 'image/gif',
//         'bmp': 'image/bmp',
//         'webp': 'image/webp',
//         'jfif': 'image/jpeg',
//         'doc': 'application/msword',
//         'docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
//         'xls': 'application/vnd.ms-excel',
//         'xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
//         'ppt': 'application/vnd.ms-powerpoint',
//         'pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
//         'txt': 'text/plain',
//         'csv': 'text/csv'
//     };

//     return mimeTypes[extension] || 'application/octet-stream';
// };

const ProcessedFilePreviews = ({ handleViewDocument }) => {

    const { CategoryList, canManageAiDocumentWorkflows } = useAuth();
    const truncateFileName = useTruncateFilename();
    const [selectedCategory, setSelectedCategory] = useState('All');
    const [assigningFileId, setAssigningFileId] = useState(null);
    const { files, updateFileCategory } = useForm();
    const canManageDocumentWorkflow = canManageAiDocumentWorkflows();
    // TODO: Simplfy this logic by removing unused preview fields. Take directly from files.
    const filteredFiles = selectedCategory === 'All'
        ? files
        : files.filter(doc =>
            doc.document_category &&
            doc.document_category.some(category => category.name === selectedCategory)
        );
    const previews = convertProcessedToPreviewFormat(filteredFiles);

    // TODO: add feature to delete file - cascade delete to extracted data using fileID

    const handleCategoryClick = (categoryName) => {
        setSelectedCategory(categoryName);
    }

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

    // const statusStyleNames = {
    //     pending: 'statusNew',
    //     uploading: 'statusInProgress',
    //     processing: 'statusInProgress',
    //     complete: 'statusCompleted',
    //     'processed': 'statusCompleted',
    //     'post_processed': 'statusCompleted',
    //     error: 'statusRejected'
    // }

    // console.log('FilePreviews', previews, files);

    const handleAssignCategory = async ({ categoryName, documentType }, fileId) => {
        setAssigningFileId(fileId);
        try {
            if (categoryName && fileId) {
                await updateFileCategory(fileId, categoryName, documentType);
            }
            return
        } catch (error) {
            console.error('Error assigning category:', error);
            throw error;
        } finally {
            setAssigningFileId(null);
        }
    };

    return (
        <div className=' flex flex-col gap-2   h-[500px] '>
            <div className={styles.categoryTabs}>
                <CategoryTabs
                    selectedCategory={selectedCategory}
                    handleClick={handleCategoryClick}
                    filter={['All', ...new Set(
                        files.flatMap(file =>
                            file.document_category.map(category => category.name)
                        )
                    )]}
                />
            </div>
            <div className="grid grid-cols-1 gap-3 w-full 
            transition-all duration-300 ease-in-out
    scroll-smooth

    animate-in fade-in zoom-in-95
            overflow-auto p-1 rounded-xl">

    {Object.entries(previews).map(([index, preview]) => {
        const file = files?.find(f => f.id === preview.fileID);
        const requiresCategoryAssignment = isFallbackCategoryDocument(file);

        return (
            <div
                key={index}
                onClick={() => handleViewDocument(file)}
                className=" border border-blue-200 cursor-pointer hover:bg-blue-100/6 transition rounded-lg p-3 flex items-center justify-between shadow-sm"
            >
                {/* LEFT SIDE */}
                <div
                    
                    className="flex items-center gap-3  cursor-pointer 0 p-0 rounded-md "
                >

                     {preview.previewType === 'url' ? (
                        <div className="w-28 h-20 rounded-md overflow-hidden">
                            <img
                                src={preview.previewValue}
                                className="w-full h-full object-cover"
                            />
                        </div>
                    ) : (
                        <div className="w-28 h-20 flex items-center justify-center text-4xl text-blue-700">
                            {getFileIcon(preview.previewValue)}
                        </div>
                    )}
                   <div className=' flex flex-col justify-between items-start gap-3 h-full '>
                    

                    <div className="flex flex-col  w-full flex-1">
                        <p className="font-semibold text-text-primary w-full text-md mb-0.5 break-words">
                            {/* {truncateFileName(file?.name,28)} */}
                            {file?.name}
                        </p>
                        <p className="text-sm text-gray-500">{file?.document_type_name}</p>
                    </div>

                          {/* RIGHT SIDE */}
                {requiresCategoryAssignment && canManageDocumentWorkflow ? (
                    <DocumentCategoryAssignment
                        categories={CategoryList}
                        loading={assigningFileId === file.id}
                        onAssign={(payload) => handleAssignCategory(payload, file.id)}
                        buttonClassName="h-8 rounded-md bg-blue-600 px-3 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                    />
                ) : requiresCategoryAssignment ? (
                    <span className="px-3 py-1 w-fit text-xs font-semibold rounded-lg bg-amber-100 text-amber-700">
                        Pending review
                    </span>
                ) : (
                    <span className="px-3 py-1 w-fit text-xs font-semibold rounded-lg bg-green-100 text-green-700">
                        Processed
                    </span>
                )}
                   </div>

               
                </div>

               
            </div>
        );
    })}

</div>

        </div>
    )
}

export default ProcessedFilePreviews
