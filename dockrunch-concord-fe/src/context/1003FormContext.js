import { createContext, useContext, useEffect, useMemo, useReducer, useState } from 'react';
import { formReducer, initialFormState } from './1003FormReducer';
import { useAuth } from './AuthContext';
import { use1003FormActions } from '@/hooks/use1003FormActions';
import { use1003FormData } from '@/hooks/use1003FormData';
import { use1003FormSelectors } from '@/hooks/use1003FormSelectors';
import { useIdentityVerification } from '@/hooks/useIdentityVerification';
export { ProcessingProvider, useProcessing } from './ProcessingContext';

const FormContext = createContext();

export const useForm = () => useContext(FormContext);

export function FormProvider({ children }) {
    const { user, CategoryList, logout } = useAuth();
    const [state, dispatch] = useReducer(formReducer, initialFormState);
    const [needsAutoSave, setNeedsAutoSave] = useState(false);
    const [needsSave, setNeedsSave] = useState(false);
    const [loadingForm, setLoadingForm] = useState(true);
    const [missingLoanApplication, setMissingLoanApplication] = useState(false);

    const selectors = use1003FormSelectors(state);
    const actions = use1003FormActions({ state, dispatch, setNeedsAutoSave });
    const formDataApi = use1003FormData({
        state,
        dispatch,
        categoryList: CategoryList,
        user,
        logout,
        setNeedsSave,
        setLoadingForm,
    });
    const identityApi = useIdentityVerification({
        loanID: state.loanID,
        fetchLoanData: formDataApi.fetchLoanData,
        applyValidatedIdentities: actions.applyValidatedIdentities,
    });

    useEffect(() => {
        if (!user) return;
        if (!user?.loan_application?.loan_id) {
            setMissingLoanApplication(true);
            setLoadingForm(false);
            return;
        }
        setMissingLoanApplication(false);
        formDataApi.fetchLoanData(user.loan_application.loan_id);
    }, [formDataApi.fetchLoanData, user]);

    useEffect(() => {
        if (!needsAutoSave) return;

        const autoSave = async () => {
            try {
                await formDataApi.saveFormData();
            } catch (error) {
                console.error('Error auto-saving form data:', error);
            } finally {
                setNeedsSave(false);
                setNeedsAutoSave(false);
            }
        };

        autoSave();
    }, [formDataApi.saveFormData, needsAutoSave]);

    const value = useMemo(() => ({
        ...state,
        ...selectors,
        ...actions,
        ...formDataApi,
        ...identityApi,
        needsSave,
        loadingForm,
        missingLoanApplication,
    }), [
        actions,
        formDataApi,
        identityApi,
        loadingForm,
        missingLoanApplication,
        needsSave,
        selectors,
        state,
    ]);

    return (
        <FormContext.Provider value={value}>
            {children}
        </FormContext.Provider>
    );
}

export function useFormNavigation() {
    const {
        currentPage,
        nextPage,
        previousPage,
        moveToNextPage,
        moveToPreviousPage,
        setCurrentPage,
        markPageCompleted,
    } = useForm();
    return {
        currentPage,
        nextPage,
        previousPage,
        moveToNextPage,
        moveToPreviousPage,
        setCurrentPage,
        markPageCompleted,
    };
}

export function useFormProgress() {
    const {
        progress,
        completedPagesCount,
        isFormComplete,
        formPages,
        pageStatuses,
    } = useForm();
    return {
        progress,
        completedPagesCount,
        isFormComplete,
        totalPages: formPages.length,
        pageStatuses,
        formPages,
    };
}
