import { useCallback } from 'react';
import { toast } from 'react-toastify';
import { API } from '@/utils/API';
import { FORM_ACTIONS } from '@/context/1003FormReducer';
import { buildLoanDataHydration } from '@/utils/loanDataHydration';
import { resolveReviewConflictApi } from '@/utils/reviewConflicts';
import {
    assignDocumentCategoryApi,
    buildAssignedFileUpdates,
} from '@/utils/documentWorkflow';
import { getUserDisplayName } from '@/utils/userDisplay';

export const use1003FormData = ({
    state,
    dispatch,
    categoryList,
    user,
    logout,
    setNeedsSave,
    setLoadingForm,
}) => {
    const saveFormData = useCallback(async () => {
        if (!state.loanID) {
            toast.error('Your mortgage application is not ready yet. Please refresh or contact your loan officer.');
            throw new Error('Missing loan application id.');
        }

        const cleanedBorrowers = (state.borrowersInfo || [])
            .filter((borrower) => borrower.role && borrower.role !== 'unknown');
        try {
            await API.post('/save-form-data/', {
                loan_id: state.loanID,
                all_borrowers: JSON.stringify(cleanedBorrowers),
                form_data: JSON.stringify(state.formData),
                extracted_data: JSON.stringify(state.extractedData),
                page_statuses: JSON.stringify(state.pageStatuses),
                identities: JSON.stringify(state.identities),
                files: JSON.stringify(state.files.map((file) => file.id)),
            });
            setNeedsSave(false);
        } catch (error) {
            console.error('Error saving form data:', error);
            toast.error('Failed to save form data. Please try again.');
        }
    }, [setNeedsSave, state]);

    const fetchLoanData = useCallback(async (loanID, hydrationOptions = {}) => {
        try {
            const response = await API.get('/get-loan/', { params: { loan_id: loanID } });
            const hydration = buildLoanDataHydration(response.data, hydrationOptions);

            if (state.loanID !== hydration.loadedLoanID) {
                dispatch({
                    type: FORM_ACTIONS.UPDATE_LOAN_DATA,
                    payload: hydration.loadedLoanID,
                });
            }

            dispatch({
                type: FORM_ACTIONS.LOAD_INIT_DATA,
                payload: hydration,
            });
        } catch (error) {
            console.error('Error fetching loan data:', error);
            const loanOfficer = user?.referred_by
                ? `your loan officer: ${getUserDisplayName(user.referred_by, 'your loan agent')}`
                : 'your loan agent';
            toast.info(`Your loan application has been archived. Please contact ${loanOfficer} for assistance.`);
            await logout();
        } finally {
            setLoadingForm(false);
        }
    }, [dispatch, logout, setLoadingForm, state.loanID, user]);

    const updateFileCategory = useCallback(async (fileId, categoryName, documentType = null) => {
        const responseData = await assignDocumentCategoryApi({
            fileId,
            category: categoryName,
            documentType,
        });
        dispatch({
            type: FORM_ACTIONS.UPDATE_FILE,
            payload: {
                file_id: fileId,
                updates: buildAssignedFileUpdates(categoryList, categoryName, responseData),
            },
        });
        return responseData;
    }, [categoryList, dispatch]);

    const resolveReviewConflict = useCallback(async (reviewId, decision) => {
        const data = await resolveReviewConflictApi({
            loanId: state.loanID,
            reviewId,
            decision,
        });
        await fetchLoanData(state.loanID);
        return data;
    }, [fetchLoanData, state.loanID]);

    const resetForm = useCallback(async () => {
        if (!state.loanID) {
            toast.error('Your mortgage application is not ready yet. Please refresh or contact your loan officer.');
            return false;
        }

        try {
            const response = await API.post('/reset-loan-application/', {
                loan_id: state.loanID,
            });
            const hydration = buildLoanDataHydration(response.data);

            dispatch({
                type: FORM_ACTIONS.RESET_FORM,
                payload: hydration.loadedLoanID || state.loanID,
            });
            dispatch({
                type: FORM_ACTIONS.LOAD_INIT_DATA,
                payload: hydration,
            });
            setNeedsSave(false);
            toast.success('Application reset successfully.');
            return true;
        } catch (error) {
            console.error('Error resetting loan application:', error);
            toast.error('Failed to reset application. Please try again.');
            return false;
        }
    }, [dispatch, setNeedsSave, state.loanID]);

    const deleteFileLoanData = useCallback(async (fileId, field) => {
        try {
            const response = await API.post('/delete-file-loan-data/', {
                loanID: state.loanID,
                fileId,
                field,
            });
            return response.data;
        } catch (error) {
            console.error('Error deleting file loan data:', error);
            return null;
        }
    }, [state.loanID]);

    return {
        saveFormData,
        fetchLoanData,
        updateFileCategory,
        resolveReviewConflict,
        resetForm,
        deleteFileLoanData,
    };
};
