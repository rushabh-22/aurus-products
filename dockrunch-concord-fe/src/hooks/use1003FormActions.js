import { useMemo } from 'react';
import { FORM_ACTIONS } from '@/context/1003FormReducer';
import { ensureBorrowersInfo } from '@/utils/borrowerPages';

export const use1003FormActions = ({ state, dispatch, setNeedsAutoSave }) => (
    useMemo(() => ({
        addPrimaryBorrower: (borrower) => {
            const localData = state.formData['borrower-info'] || {};
            dispatch({
                type: FORM_ACTIONS.UPDATE_FORM_DATA,
                payload: {
                    pageId: 'borrower-info',
                    data: { ...localData, fullName: borrower },
                },
            });
            dispatch({
                type: FORM_ACTIONS.UPDATE_IDENTITIES,
                payload: [{ name: borrower, role: 'primary_borrower' }],
            });
        },
        updatePageStatus: (pageId, status) => {
            dispatch({
                type: FORM_ACTIONS.UPDATE_PAGE_STATUS,
                payload: { pageId, status },
            });
        },
        applyValidatedIdentities: (payload) => {
            const identities = Array.isArray(payload) ? payload : (payload?.identities || []);
            const borrowersInfo = Array.isArray(payload?.borrowersInfo)
                ? payload.borrowersInfo
                : state.borrowersInfo;
            dispatch({
                type: FORM_ACTIONS.APPLY_VALIDATED_IDENTITIES,
                payload: {
                    identities,
                    borrowersInfo: ensureBorrowersInfo(
                        borrowersInfo,
                        identities,
                        state.formData
                    ),
                    documentCandidates: payload?.documentCandidates || state.documentCandidates || [],
                },
            });
        },
        moveToNextPage: () => dispatch({ type: FORM_ACTIONS.MOVE_TO_NEXT_PAGE }),
        moveToPreviousPage: () => dispatch({ type: FORM_ACTIONS.MOVE_TO_PREVIOUS_PAGE }),
        setCurrentPage: (pageId) => {
            dispatch({
                type: FORM_ACTIONS.SET_CURRENT_PAGE,
                payload: { pageId },
            });
        },
        markPageCompleted: (pageId) => {
            dispatch({
                type: FORM_ACTIONS.MARK_PAGE_COMPLETED,
                payload: { pageId },
            });
        },
        batchUpdatePages: (updates) => {
            dispatch({
                type: FORM_ACTIONS.BATCH_UPDATE_PAGES,
                payload: { updates },
            });
        },
        updateExtractedData: (fileId, data) => {
            dispatch({
                type: FORM_ACTIONS.UPDATE_EXTRACTED_DATA,
                payload: { fileId, data },
            });
        },
        deleteExtractedData: (fileId, data) => {
            dispatch({
                type: FORM_ACTIONS.DELETE_EXTRACTED_DATA,
                payload: { fileId, data },
            });
        },
        updateFormData: (pageId, data) => {
            dispatch({
                type: FORM_ACTIONS.UPDATE_FORM_DATA,
                payload: { pageId, data },
            });
        },
        updateBorrower: (borrowerId, borrowerInfo) => {
            dispatch({
                type: FORM_ACTIONS.UPDATE_BORROWERS,
                payload: { borrowerId, borrowerInfo },
            });
        },
        updateBorrowerPage: (borrowerId, pageId, data) => {
            dispatch({
                type: FORM_ACTIONS.UPDATE_BORROWER_PAGE,
                payload: { borrowerId, pageId, data },
            });
        },
        updateInfoData: (borrowerId, borrowerInfo) => {
            dispatch({
                type: FORM_ACTIONS.UPDATE_INFO_DATA,
                payload: { borrowerId, borrowerInfo },
            });
        },
        resetForm: async () => {
            dispatch({
                type: FORM_ACTIONS.RESET_FORM,
                payload: state.loanID,
            });
            setNeedsAutoSave(true);
        },
    }), [dispatch, setNeedsAutoSave, state.borrowersInfo, state.documentCandidates, state.formData, state.loanID])
);
