import { INITIAL_FORM_DATA, FORM_PAGES_CONFIG } from '@/utils/lib';
import {
    buildFormIncomeFromBorrowers,
    getBorrowerPage,
    getPrimaryBorrowerInfoFromBorrowers,
    setBorrowerPage,
} from '@/utils/borrowerProfiles';

// Initial State
export const initialFormState = {
    pageStatuses: FORM_PAGES_CONFIG.reduce((acc, page, index) => ({
        ...acc,
        [page.id]: index === 0 ? 'Completed' : index === 1 ? 'In Progress' : 'Pending'
    }), {}),
    currentPageId: FORM_PAGES_CONFIG[0].id,
    formData: { ...INITIAL_FORM_DATA },
    borrowers: [],   
    borrowersInfo: [],
    documentCandidates: [],
    loanID: null,
    files: [],
    identities: [],
    extractedData: {},
    errors: {},
    documentsRevision: 0,

};

const FORM_ACTIONS = {
    UPDATE_LOAN_DATA: 'UPDATE_LOAN_DATA',
    UPDATE_PAGE_STATUS: 'UPDATE_PAGE_STATUS',
    MOVE_TO_NEXT_PAGE: 'MOVE_TO_NEXT_PAGE',
    MOVE_TO_PREVIOUS_PAGE: 'MOVE_TO_PREVIOUS_PAGE',
    SET_CURRENT_PAGE: 'SET_CURRENT_PAGE',
    MARK_PAGE_COMPLETED: 'MARK_PAGE_COMPLETED',
    BATCH_UPDATE_PAGES: 'BATCH_UPDATE_PAGES',
    LOAD_INIT_DATA: 'LOAD_INIT_DATA',
    UPDATE_IDENTITIES: 'UPDATE_IDENTITIES',
    APPLY_VALIDATED_IDENTITIES: 'APPLY_VALIDATED_IDENTITIES',
    ADD_FILES: 'ADD_FILES',
    UPDATE_FILE: 'UPDATE_FILE',
    UPDATE_BORROWERS: 'UPDATE_BORROWERS',
    UPDATE_BORROWER_PAGE: 'UPDATE_BORROWER_PAGE',
    UPDATE_INFO_DATA: 'UPDATE_INFO_DATA',
    UPDATE_EXTRACTED_DATA: 'UPDATE_EXTRACTED_DATA',
    DELETE_EXTRACTED_DATA: 'DELETE_EXTRACTED_DATA',
    UPDATE_FORM_DATA: 'UPDATE_FORM_DATA',
    SET_PAGE_ERROR: 'SET_PAGE_ERROR',
    CLEAR_PAGE_ERROR: 'CLEAR_PAGE_ERROR',
    RESET_FORM: 'RESET_FORM',
};

// Reducer
export function formReducer(state, action) {
    switch (action.type) {

        case FORM_ACTIONS.UPDATE_LOAN_DATA:
            return {
                ...state,
                loanID: action.payload
            };

        case FORM_ACTIONS.UPDATE_PAGE_STATUS:
            return {
                ...state,
                pageStatuses: {
                    ...state.pageStatuses,
                    [action.payload.pageId]: action.payload.status
                }
            };

        case FORM_ACTIONS.MOVE_TO_NEXT_PAGE: {
            const currentIndex = FORM_PAGES_CONFIG.findIndex(
                page => page.id === state.currentPageId
            );

            if (currentIndex < FORM_PAGES_CONFIG.length - 1) {
                const nextPageId = FORM_PAGES_CONFIG[currentIndex + 1].id;

                return {
                    ...state,
                    currentPageId: nextPageId
                };
            }
            return state;
        }

        case FORM_ACTIONS.MOVE_TO_PREVIOUS_PAGE: {
            const currentIndex = FORM_PAGES_CONFIG.findIndex(
                page => page.id === state.currentPageId
            );

            if (currentIndex > 0) {
                const prevPageId = FORM_PAGES_CONFIG[currentIndex - 1].id;

                return {
                    ...state,
                    currentPageId: prevPageId
                };
            }
            return state;
        }

        case FORM_ACTIONS.SET_CURRENT_PAGE:
            return {
                ...state,
                currentPageId: action.payload.pageId
            };

        case FORM_ACTIONS.MARK_PAGE_COMPLETED:
            return {
                ...state,
                pageStatuses: {
                    ...state.pageStatuses,
                    [action.payload.pageId]: 'Completed'
                }
            };

        case FORM_ACTIONS.BATCH_UPDATE_PAGES:
            return {
                ...state,
                pageStatuses: {
                    ...state.pageStatuses,
                    ...action.payload.updates
                }
            };

        case FORM_ACTIONS.LOAD_INIT_DATA:
            const {
                loanID,
                LoanId,
                files,
                extractedData,
                formData,
                pageStatuses,
                identities,
                borrowersInfo,
                documentCandidates,
                documentsRevision,
            } = action.payload;

            return {
                ...state,
                files,
                loanID: loanID ?? LoanId ?? state.loanID,
                extractedData,
                formData,
                pageStatuses,
                identities,
                borrowersInfo: borrowersInfo || [],
                documentCandidates: documentCandidates || [],
                documentsRevision
            };

        case FORM_ACTIONS.UPDATE_IDENTITIES:
            // console.log('Updating identities:', action.payload);
            const ids = action.payload;

            return {
                ...state,
                identities: ids
            };

        case FORM_ACTIONS.APPLY_VALIDATED_IDENTITIES:
            return {
                ...state,
                identities: action.payload.identities || [],
                borrowersInfo: action.payload.borrowersInfo || [],
                documentCandidates: action.payload.documentCandidates || [],
            };

        case FORM_ACTIONS.ADD_FILES:

            return {
                ...state,
                files: [...state.files, ...action.payload],
            };

        case FORM_ACTIONS.UPDATE_FILE:
            return {
                ...state,
                files: state.files.map(file =>
                    file.id === action.payload.file_id
                        ? { ...file, ...action.payload.updates }
                        : file
                )
            };

        case FORM_ACTIONS.UPDATE_EXTRACTED_DATA:
            // console.log('Updating extracted data:', action.payload);
            const { fileId, data } = action.payload;

            // Create a copy of the current extractedData
            const updatedExtractedData = { ...state.extractedData };

            // Update the target file with new data
            updatedExtractedData[fileId] = {
                ...updatedExtractedData[fileId],
                ...data
            };

            return {
                ...state,
                extractedData: updatedExtractedData,
            };

        case FORM_ACTIONS.DELETE_EXTRACTED_DATA:
            const updatedFileExtData = state.extractedData[action.payload.fileId] || {};
            // Remove the specified field from the extracted data
            delete updatedFileExtData[action.payload.data];
            // If the file has no more data, remove the entire file entry
            if (Object.keys(updatedFileExtData).length === 0) {
                const { [action.payload.fileId]: _, ...remainingData } = state.extractedData;
                return {
                    ...state,
                    extractedData: remainingData,
                };
            }
            return {
                ...state,
                extractedData: {
                    ...state.extractedData,
                    [action.payload.fileId]: updatedFileExtData
                },
            }

        case FORM_ACTIONS.UPDATE_FORM_DATA:
            // console.log('Updating form data for page:', action.payload.pageId, action.payload.data);
            return {
                ...state,
                formData: {
                    ...state.formData,
                    [action.payload.pageId]: {
                        ...state.formData[action.payload.pageId],
                        ...action.payload.data
                    }
                },
                pageStatuses: {
                    ...state.pageStatuses,
                    [action.payload.pageId]: 'In Progress'
                }
            };

case FORM_ACTIONS.UPDATE_BORROWERS:
  return (() => {
    const updatedBorrowers = state.borrowersInfo.map((borrower) => {
      if (borrower.id !== action.payload.borrowerId) return borrower;
      const mergedBorrowerInfo = {
        ...getBorrowerPage(borrower, 'borrower-info'),
        ...(action.payload.borrowerInfo || {}),
      };
      return setBorrowerPage(borrower, 'borrower-info', mergedBorrowerInfo);
    });

    return {
      ...state,
      borrowersInfo: updatedBorrowers,
      formData: {
        ...state.formData,
        'borrower-info': getPrimaryBorrowerInfoFromBorrowers(updatedBorrowers),
      },
    };
  })();

case FORM_ACTIONS.UPDATE_BORROWER_PAGE:
  return (() => {
    const { borrowerId, pageId, data } = action.payload;
    const updatedBorrowers = state.borrowersInfo.map((borrower) => (
      borrower.id === borrowerId
        ? setBorrowerPage(
            borrower,
            pageId,
            {
              ...getBorrowerPage(borrower, pageId),
              ...(data || {}),
            }
          )
        : borrower
    ));

    const nextFormData = {
      ...state.formData,
      ...(pageId === 'borrower-info'
        ? { 'borrower-info': getPrimaryBorrowerInfoFromBorrowers(updatedBorrowers) }
        : {}),
      ...(pageId === 'income'
        ? { income: buildFormIncomeFromBorrowers(updatedBorrowers) }
        : {}),
    };

    return {
      ...state,
      borrowersInfo: updatedBorrowers,
      formData: nextFormData,
      pageStatuses: {
        ...state.pageStatuses,
        [pageId]: 'In Progress'
      }
    };
  })();

case FORM_ACTIONS.UPDATE_INFO_DATA: {
  const { borrowerId, borrowerInfo } = action.payload;

  return {
    ...state,
    borrowersInfo: state.borrowersInfo.map(b => {
      const matches = String(b.role) === String(borrowerId);
      if (!matches) return b;

      return {
        ...b,
        borrower_info: {
          ...b.borrower_info,
          "borrower-info": {
            ...b.borrower_info?.["borrower-info"],
            ...borrowerInfo
          }
        }
      };
    })
  };
}





        case FORM_ACTIONS.SET_PAGE_ERROR:
            return {
                ...state,
                errors: {
                    ...state.errors,
                    [action.payload.pageId]: action.payload.error
                }
            };

        case FORM_ACTIONS.CLEAR_PAGE_ERROR:
            return {
                ...state,
                errors: {
                    ...state.errors,
                    [action.payload.pageId]: null
                }
            };

        case FORM_ACTIONS.RESET_FORM:
            return {
                ...initialFormState,
                loanID: action.payload, // Keep the loan ID
                currentPageId: FORM_PAGES_CONFIG[0].id, // Reset to the first page
            };

        default:
            return state;
    }
}

export { FORM_PAGES_CONFIG, FORM_ACTIONS };
