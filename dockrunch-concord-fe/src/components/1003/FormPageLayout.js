import { useEffect } from 'react';
import { useForm, useFormNavigation } from '@/context/1003FormContext';
import styles from '@/styles/1003.module.css';
import DocumetUpload from './DocumentUpload/DocumentUpload';
import BorrowerInfo from './FormPages/BorrowerInfo/BorrowerInfo';
import Income from './FormPages/Income/Income';
import AssetsLiabilities from './FormPages/AssetsLiabilities';
import RealEstate from './FormPages/RealEstate';
import LoanProperty from './FormPages/LoanProperty';
import Declarations from './FormPages/Declarations';
import Acknowledgments from './FormPages/Acknowledgments';
import MilitaryService from './FormPages/MilitaryService';
import Demographics from './FormPages/Demographics';
import ReviewSubmit from './FormPages/ReviewSubmit';
import Loading from '../layout/Loading';

const FormPageLayout = () => {

    const { currentPage } = useFormNavigation();
    const { loadingForm, missingLoanApplication } = useForm();

    // Scroll to top whenever currentPage changes
    useEffect(() => {
        setTimeout(() => {
            const mainContainer = document.querySelector('main');
            if (mainContainer) {
                mainContainer.scrollTo({ top: 0, behavior: 'smooth' });
            } else {
                // Fallback to window scroll
                window.scrollTo({ top: 0, behavior: 'smooth' });
            }
        }, 100);
    }, [currentPage.id]);

    // Publish current 1003 page context for global consumers (e.g., bug reports)
    useEffect(() => {
        if (typeof window !== 'undefined') {
            window.__DOKRUNCH_PAGE_CONTEXT__ = {
                section: '1003-form',
                pageId: currentPage.id,
                pageTitle: currentPage.title
            };
        }
    }, [currentPage.id, currentPage.title]);

    if (loadingForm) {
        return (
            <div className="flex items-center justify-center h-screen">
                <Loading />
            </div>
        );
    }

    if (missingLoanApplication) {
        return (
            <div className={styles.error}>
                <h2>Application setup is not complete</h2>
                <p>Your mortgage application record was not created yet. Please refresh once, or contact your loan officer if this message remains.</p>
            </div>
        );
    }

    switch (currentPage.id) {
        case 'document-upload':
            return <DocumetUpload />;
        case 'borrower-info':
            return <BorrowerInfo />;
        case 'income':
            return <Income />;
        case 'assets-liabilities':
            return <AssetsLiabilities />;
        case 'real-estate':
            return <RealEstate />;
        case 'loan-property':
            return <LoanProperty />;
        case 'declarations':
            return <Declarations />;
        case 'acknowledgments':
            return <Acknowledgments />;
        case 'military-service':
            return <MilitaryService />;
        case 'demographics':
            return <Demographics />;
        case 'review-submit':
            return <ReviewSubmit />;
        default:
            return (
                <div className={styles.error}>
                    <h2>Error: Page not found</h2>
                    <p>The requested page does not exist.</p>
                </div>
            );
    }
}

export default FormPageLayout
