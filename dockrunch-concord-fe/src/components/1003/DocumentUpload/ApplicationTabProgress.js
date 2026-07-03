// import { useState } from 'react';
import styles from '@/styles/ApplicationTabProgress.module.css';
import { useForm } from '@/context/1003FormContext';
import { Badge, RingProgress, Text } from '@mantine/core';
import { BadgeDollarSignIcon, BriefcaseBusiness, Check, CheckCheck, CreditCard, FilePenIcon, FileText, HomeIcon, Landmark, User } from 'lucide-react';
import { documentContributesToSection } from '@/utils/documentContribution';

const categoryData = [
    { category: 'borrower', icon: <User className=' w-6.5 h-6.5 rounded-full p-0.5  font-semibold' />, text: 'Borrower Info', status: 'not-provided' },
    { category: 'income', icon: <BadgeDollarSignIcon className=' w-6.5 h-6.5 rounded-full p-0.5  font-semibold' />, text: 'Income', status: 'not-provided' },
    { category: 'employment', icon: <BriefcaseBusiness className=' w-6.5 h-6.5 rounded-full p-0.5  font-semibold' />, text: 'Employment', status: 'not-provided' },
    { category: 'assets', icon: <Landmark className=' w-6.5 h-6.5 rounded-full p-0.5  font-semibold' />, text: 'Assets', status: 'not-provided' },
    { category: 'liabilities', icon: <CreditCard className=' w-6.5 h-6.5 rounded-full p-0.5  font-semibold' />, text: 'Liabilities', status: 'not-provided' },
    { category: 'property', icon: <HomeIcon className=' w-6.5 h-6.5 rounded-full p-0.5  font-semibold' />, text: 'Property', status: 'not-provided' },
    { category: 'loan', icon: <FileText className=' w-6.5 h-6.5 rounded-full p-0.5  font-semibold' />, text: 'Loan Details', status: 'not-provided' },
    { category: 'declarations', icon: <FilePenIcon className=' w-6.5 h-6.5 rounded-full p-0.5  font-semibold' />, text: 'Declarations', status: 'not-provided' },
    { category: 'agreements', icon: <FileText className=' w-6.5 h-6.5 rounded-full p-0.5  font-semibold' />, text: 'Agreements', status: 'not-provided' },
    { category: 'acknowledgments', icon: <CheckCheck className=' w-3.5 h-3.5 rounded-full  font-semibold' />, text: 'Acknowledgments', status: 'not-provided' },
];
// Split categories into two stacks
// const firstStack = categoryData.slice(0, 5);
// const secondStack = categoryData.slice(5);

const ApplicationTabProgress = ({ previews = [] }) => {

    const { files, extractedData } = useForm();
    // const { isFileProcessing } = useProcessing();

    const calculateProgress = () => {
        // If there are no files and no previews, return 0%
        if (files.length === 0 && previews.length === 0) return 0;

        // If there are files but no previews, return 100%
        if (files.length > 0 && previews.length === 0) return 100;

        // If there are previews, calculate progress based on completed previews
        if (previews.length > 0) {
            const completedCount = previews.filter(p => p.status?.toLowerCase() === 'complete').length;
            return Math.round((completedCount / previews.length) * 100);
        }

        // Fallback (shouldn't reach here based on the conditions above)
        return 0;
    };

    const progress = calculateProgress();

    // Calculate stroke dash offset for progress ring
    const strokeDashoffset = 314 - (314 * progress) / 100;

    const handleCategoryClick = (category) => {
        console.log(`Category clicked: ${category}`);
        // Add your category click logic here
    };

    const getCompletedDocumentCount = (item) => {
        return files.filter((file) => {
            if (file.status !== 'completed') {
                return false;
            }

            return documentContributesToSection(file, item.category, extractedData);
        }).length;
    };

    const checkFilesAvailable = (item) => {
        if (getCompletedDocumentCount(item) > 0) {
            return { backgroundColor: '#28a745', color: 'white' }
        }
    }

    return (
        <div className=' flex h-full flex-row items-center w-full bg-[var(--light)] p-4 rounded-md'>
            {/* <div className={styles.progressSection}>
                <div className={styles.progressCircle}>
                    <svg className={styles.progressRing}>
                        <circle
                            className={styles.progressRingBg}
                            cx="40"
                            cy="40"
                            r="30"
                        />
                        <circle
                            className={styles.progressRingFill}
                            cx="40"
                            cy="40"
                            r="30"
                            style={{ strokeDashoffset }}
                        />
                    </svg>
                    <div className={styles.progressText}>
                        {progress}%
                    </div>
                </div>
                <div className={styles.progressLabel}>Document Processing</div>
            </div> */}
             <div className="flex flex-col w-[27%] justify-center  items-center gap-1">
        <RingProgress
          size={90}
          thickness={8}
          roundCaps
          sections={[{ value: progress, color: progress === 100 ? "teal" : "green" }]}
          label={
            <div className="flex flex-col items-center justify-center">
              <Text fw={700} size="sm" c="dark">{progress}%</Text>
            </div>
          }
        />
        <div className=' flex flex-col justify-center items-center gap-2'>
            <div className="flex items-center w-full text-center gap-1.5 text-sm font-semibold text-text-primary">
          {/* <FileText size={15} /> */}
          <span>Document Processing</span>
        </div>
        <Badge
          size="md"
          variant="light"
          color={progress === 100 ? "teal" : progress > 50 ? "yellow" : "var(--newPBg)"}
          className="mt-0.5 font-bold"
        >
          {progress === 100 ? "Complete" : progress > 50 ? "In Progress" : "No processing"}
        </Badge>
        </div>
      </div>

            {/* <div className=' w-full grid grid-cols-2 gap-2'> */}
                <div className=' grid grid-cols-2 gap-2'>
                    {categoryData.map((item) => (
                        <button
                            key={item.category}
                            className={styles.categoryBtn}
                            data-category={item.category}
                            onClick={() => handleCategoryClick(item.category)}
                        >
                            <div className='flex gap-2 items-center'>
                                <div className={styles.categoryIcon}>{item.icon}</div>
                            <div className={styles.categoryText}>{item.text}</div>
                            </div>
                            <div className={styles.roundNumBox} style={checkFilesAvailable(item)}>
                                {getCompletedDocumentCount(item)}
                            </div>
                        </button>
                    ))}
                </div>
{/* 
                <div className={styles.categoryStack}>
                    {secondStack.map((item) => (
                        <button
                            key={item.category}
                            className={styles.categoryBtn}
                            data-category={item.category}
                            onClick={() => handleCategoryClick(item.category)}
                        >
                            <div className='flex gap-2 items-center'>
                                <div className={styles.categoryIcon}>{item.icon}</div>
                                <div className={styles.categoryText}>{item.text}</div>
                            </div>
                            <div className={styles.roundNumBox} style={checkFilesAvailable(item)}>
                                {files.filter(f => f.status === 'completed' && item.documentTypes.includes(f.document_type_name)).length}
                            </div>
                        </button>
                    ))}
                </div> */}
            {/* </div> */}
        </div>
    );
};

export default ApplicationTabProgress;
