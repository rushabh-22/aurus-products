// import { useState } from 'react';
// import styles from '@/styles/1003.module.css';
// import { useFormNavigation, useFormProgress, useForm, useProcessing } from '@/context/1003FormContext';
// import Legend from './Legend';
// import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
// import ConfirmModal from "@/components/shared/ConfirmModal";

// const ApplicationProgress = ({ toggleTheme, colorScheme }) => {
//     const { resetForm , LoanId} = useForm();
//     // console.log('Files in ApplicationProgress:', files);
//     const { isFileProcessing } = useProcessing();
//     const { currentPage, setCurrentPage } = useFormNavigation();
//     const { progress, formPages, pageStatuses } = useFormProgress();
//     const [showDeleteModal, setShowDeleteModal] = useState(false);
//     const pageStyles = {
//         Pending: styles.pending,
//         'In Progress': styles.inProgress,
//         Completed: styles.complete
//     }

//     const handleReset = () => {
//         resetForm();
//         setShowDeleteModal(false);
//     }

//     return (
//         <>
//             <div 
//             className={styles.appProgress}
//             // className={`${colorScheme === "light" ? " bg-slate-50" : " bg-black"}`}
//             >
//                 <div className={styles.progressHeader}>
                   
//                     <div className=' flex flex-col justify-center items-start gap-1'>
//                         <h2 className=' text-lg font-semibold '>Loan Number: <span className=' text-primary'>{LoanId}</span> </h2>
//                          <h2 className=' text-lg font-semibold'>Application Progress</h2>
//                     </div>
                    
//                     <div className='flex items-center gap-2 mb-2'>
//                         <button
//                         className=' text-white px-3 py-2 rounded-md flex items-center gap-2 hover:opacity-90 transition text-sm'
//                         onClick={() => setShowDeleteModal(true)}
//                         style={{ backgroundColor: 'var(--danger)' }}
//                     >
//                         <FontAwesomeIcon icon='rotate-backward' />
//                         Reset Application
//                     </button>
//                     <button className=' bg-primary text-white hover:bg-primary-dark transition-all text-sm px-3 py-2 rounded-md flex flex-row justify-center items-center gap-2'  onClick={() => setCurrentPage('document-upload')}>
//                             {/* <FontAwesomeIcon icon='shield-halved' /> */}
//                             <FontAwesomeIcon icon='cloud-upload-alt' />
//                             Document Upload
//                         </button>  
//                     </div>
//                 </div>
//                 <div className={styles.progressRow}>
                    
//                     <div className={styles.pagesList}>
//                         {formPages.filter(p => p.id !== 'document-upload').map((page, index) => (
//                             <button
//                                 key={page.id}
//                                 className={styles.progressStep}
//                                 onClick={() => setCurrentPage(page.id)}
//                                 disabled={isFileProcessing}
//                             >
//                                 <div
//                                     className={
//                                         [
//                                             currentPage.id === page.id && styles.active,
//                                             pageStyles[pageStatuses[page.id]]
//                                         ].join(' ')
//                                     }
//                                 >
//                                     {index + 1}
//                                 </div>
//                                 <span style={{ width: '100%' }}>
//                                     {page.title === 'Acknowledgments' ? 'Agreements' : page.title}
//                                 </span>
//                             </button>
//                         ))}
//                         <div className={styles.progressBar}>
//                             <div style={{ width: `calc(${progress}% + ${progress * 3.5}px)` }} />
//                         </div>
//                     </div>
//                 </div>
//                 <div className=' flex flex-row justify-end items-center w-full mt-2'>
//                     <div className=' flex h-full flex-row-reverse justify-center gap-2 items-center px-2 rounded-md bg-[var(--bg-secondary)]'>
//                         <Legend />
//                     <div className=' border-[1px] border-gray-800 h-[15px] '></div>
//                      <div className={styles.progressNumber}>
//                         <span>{progress}</span><div className=' whitespace-nowrap'>% Progress</div>
//                      </div>
//                     </div>
                   
//                 </div>
//             </div>
        
//             {showDeleteModal && (
//                 <ConfirmModal
//                     data={{
//                         title: "Reset Application",
//                         message: `Are you sure you want to reset this application?`
//                     }}
//                     onConfirm={() => handleReset()}
//                     onCancel={() => setShowDeleteModal(false)}
//                 />
//             )}
//         </>
//     )
// }

// export default ApplicationProgress
import { useState } from 'react';
import { useFormNavigation, useFormProgress, useForm, useProcessing } from '@/context/1003FormContext';
import Legend from './Legend';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import ConfirmModal from "@/components/shared/ConfirmModal";

const ApplicationProgress = ({ toggleTheme, colorScheme }) => {
    const { resetForm , LoanId} = useForm();
    const { isFileProcessing } = useProcessing();
    const { currentPage, setCurrentPage } = useFormNavigation();
    const { progress, formPages, pageStatuses } = useFormProgress();
    const [showDeleteModal, setShowDeleteModal] = useState(false);

    const getStatusStyle = (status, isActive) => {
        let base = "flex items-center justify-center w-9 h-9 rounded-full text-sm font-semibold transition-all";

        if (status === "Completed") base += " border-[3.5px] border-green-500 text-gray-800 bg-white";
        if (status === "In Progress") base += " border-[3.5px] border-yellow-500 text-gray-800 bg-white";
        if (status === "Pending") base += " border-[3.5px] border-red-500 text-gray-800 bg-white";

        if (isActive) base += " shadow-[0_0_8px_3px_rgba(37,99,235,0.4)]";

        return base;
    };

    const handleReset = () => {
        resetForm();
        setShowDeleteModal(false);
    }

    return (
        <>
            <div className="flex flex-col gap-2 w-full p-3  bg-[var(--bg-primary)] rounded-xl border border-[var(--border-color)]">
                
                {/* Header */}
                <div className="flex justify-between items-center w-full">
                    <div className="flex flex-col gap-2">
                        <div className="flex flex-row ">
                            <h2 className="text-xl font-semibold whitespace-nowrap">
                            Loan Number: <span className="text-primary">{LoanId}</span>
                        </h2>
                        </div>
                        
                        <div className=' flex flex-row justify-center items-center gap-2'>
                            <h2 className="text-md whitespace-nowrap font-medium">Application Progress: </h2>
                            <div className="flex justify-end w-full mt-0">
                    <div className="flex flex-row-reverse items-center gap-2 ">
                        
                        <Legend />

                        <div className="h-[15px] border border-gray-400"></div>

                        <div className="flex items-center gap-1 text-sm text-text-primary">
                            <span className="text-[16px] font-bold">{progress}</span>
                            <span>% Progress</span>
                        </div>
                    </div>
                            </div>
                        </div>
                    </div>

                    <div className="flex items-center gap-2">
                        <button
                            onClick={() => setShowDeleteModal(true)}
                            className="px-3 py-2 text-sm rounded-md flex items-center gap-2 text-white bg-red-500 hover:opacity-90"
                        >
                            <FontAwesomeIcon icon='rotate-backward' />
                            Reset Application
                        </button>

                        <button
                            onClick={() => setCurrentPage('document-upload')}
                            className="px-3 py-2 text-sm rounded-md flex items-center gap-2 text-white bg-primary hover:bg-primary-dark"
                        >
                            <FontAwesomeIcon icon='cloud-upload-alt' />
                            Document Upload
                        </button>
                    </div>
                </div>

                {/* Progress Steps */}
                <div className="w-full flex justify-center pb-4 items-center">
                    <div className="relative w-full max-w-[1200px] flex justify-between items-start">
                        
                        {/* Progress Bar */}
                        <div className="absolute top-5 left-[4.5%] w-[91%] h-[4px] bg-blue-100 rounded">
                            <div
                                className="h-full bg-green-500 rounded transition-all"
                                style={{ width: `calc(${progress}% + ${progress * 3.5}px)` }}
                            />
                        </div>

                        {formPages.filter(p => p.id !== 'document-upload').map((page, index) => (
                            <button
                                key={page.id}
                                onClick={() => setCurrentPage(page.id)}
                                disabled={isFileProcessing}
                                className="flex-1 flex flex-col items-center gap-3 pt-2 z-0 disabled:opacity-50"
                            >
                                <div className={getStatusStyle(pageStatuses[page.id], currentPage.id === page.id)}>
                                    {index + 1}
                                </div>

                                <span className="text-xs text-center text-gray-700 w-full">
                                    {page.title === 'Acknowledgments' ? 'Agreements' : page.title}
                                </span>
                            </button>
                        ))}
                    </div>
                </div>

                
            </div>

            {/* Modal */}
            {showDeleteModal && (
                <ConfirmModal
                    data={{
                        title: "Reset Application",
                        message: `Are you sure you want to reset this application?`
                    }}
                    onConfirm={handleReset}
                    onCancel={() => setShowDeleteModal(false)}
                />
            )}
        </>
    )
}

export default ApplicationProgress;