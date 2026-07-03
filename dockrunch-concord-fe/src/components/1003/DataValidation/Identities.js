import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faUndo } from '@fortawesome/free-solid-svg-icons';
import { Plus } from 'lucide-react';
import { useForm } from '@/context/1003FormContext';
import { useIdentityAssignment } from '@/hooks/useIdentityAssignment';
import {
    IDENTIFYING_DOCUMENT_EXTRACTION_MESSAGE,
    PRIMARY_BORROWER_IDENTIFYING_NAME_MESSAGE,
} from '@/utils/identityAssignment';
import styless from '@/styles/1003.module.css';
import BorrowerLane from './identity/BorrowerLane';
import ExtractedNamesPanel from './identity/ExtractedNamesPanel';
import IdentityValidationNotice from './identity/IdentityValidationNotice';
import IdentityValidationProgressPanel from './identity/IdentityValidationProgressPanel';

const EMPTY_IDENTITIES_MESSAGE =
    'No extracted borrowers found yet. Upload documents, process them, and then assign the extracted borrowers here.';

const Identities = () => {
    const {
        identities: originalIdentities,
        updateIdentities,
        loanID,
        identityValidationProgress,
        documentsRevision,
        files,
    } = useForm();

    const assignment = useIdentityAssignment({
        originalIdentities,
        updateIdentities,
        loanID,
        documentsRevision,
        files,
    });

    const {
        addCoBorrowerBox,
        borrowerSelectionSourceIdentities,
        coBorrowerBoxes,
        getRoleIdentities,
        handleCheckboxChange,
        handleDeleteIdentities,
        handleDragEnd,
        handleDragOver,
        handleDragStart,
        handleDrop,
        handleReset,
        handleSubmit,
        hasChanges,
        hasSubmittedIdentifyingDocuments,
        identities,
        isDragging,
        primaryBorrowerIdentities,
        removeCoBorrowerBox,
        removeIdentityFromRole,
        selectedIdentities,
        shouldShowExtractedNamesPanel,
        shouldShowValidate,
        showPrimaryBorrowerError,
        unknownIdentities,
        validating,
    } = assignment;

    if (!borrowerSelectionSourceIdentities || borrowerSelectionSourceIdentities.length === 0) {
        return (
            <IdentityValidationNotice
                message={
                    hasSubmittedIdentifyingDocuments
                        ? IDENTIFYING_DOCUMENT_EXTRACTION_MESSAGE
                        : EMPTY_IDENTITIES_MESSAGE
                }
            />
        );
    }

    return (
        <form
            onSubmit={handleSubmit}
            className="w-full h-[560px] overflow-hidden flex flex-col"
        >
            <div className={styless.formTitle}>
                <h3 className="text-text-primary whitespace-nowrap">Extracted Data Validation</h3>

                {identities.length > 0 && shouldShowValidate ? (
                    <div className="flex shrink-0 items-center gap-3 shadow-sm">
                        <button
                            type="button"
                            onClick={handleReset}
                            className="inline-flex items-center gap-2 rounded-md text-md border border-border-color px-3 py-2 text-sm font-medium text-text-primary transition hover:bg-bg-page disabled:opacity-50"
                            disabled={validating || !hasChanges}
                        >
                            <FontAwesomeIcon icon={faUndo} />
                            Reset
                        </button>
                        <button
                            type="submit"
                            className="inline-flex items-center text-md gap-2 rounded-md bg-bg-newP px-4 py-2 text-sm font-semibold text-bg-primary transition hover:opacity-90 disabled:opacity-50"
                            disabled={validating}
                        >
                            {validating ? 'Validating ...' : 'Validate Identities'}
                        </button>
                    </div>
                ) : null}
            </div>

            <div className="flex items-center justify-between gap-4 px-2 pb-3">
                <div className="min-w-0">
                    <div className="text-sm font-semibold text-text-primary">Assign Borrowers</div>
                    <div className="mt-0.5 text-xs text-text-secondary">
                        {shouldShowExtractedNamesPanel
                            ? `${unknownIdentities.length} extracted name${unknownIdentities.length === 1 ? '' : 's'} pending`
                            : 'All extracted names are assigned'}
                    </div>
                </div>
            </div>

            <div className="flex flex-row h-full overflow-hidden">
                {shouldShowExtractedNamesPanel ? (
                    <ExtractedNamesPanel
                        unknownIdentities={unknownIdentities}
                        selectedIdentities={selectedIdentities}
                        onDelete={handleDeleteIdentities}
                        onCheckboxChange={handleCheckboxChange}
                        onDragStart={handleDragStart}
                        onDragEnd={handleDragEnd}
                    />
                ) : null}

                <div className="min-w-0 flex flex-1 flex-col">
                    <div className="flex flex-col overflow-visible overflow-y-scroll h-full">
                        <div
                            className={
                                shouldShowExtractedNamesPanel
                                    ? 'flex flex-col gap-4 justify-start items-start h-full p-3'
                                    : 'grid grid-cols-2 gap-4 p-4 content-start'
                            }
                        >
                            <BorrowerLane
                                title="Primary Borrower"
                                role="primary_borrower"
                                identities={primaryBorrowerIdentities}
                                handleDrop={handleDrop}
                                handleDragOver={handleDragOver}
                                removeIdentityFromRole={removeIdentityFromRole}
                                error={showPrimaryBorrowerError}
                                errorMessage={PRIMARY_BORROWER_IDENTIFYING_NAME_MESSAGE}
                                isDragging={isDragging}
                            />

                            {[...coBorrowerBoxes].sort((a, b) => a - b).map((boxNumber) => {
                                const role = `co_borrower${boxNumber}`;

                                return (
                                    <BorrowerLane
                                        key={boxNumber}
                                        title={`Co-Borrower ${boxNumber}`}
                                        role={role}
                                        identities={getRoleIdentities(role)}
                                        handleDrop={handleDrop}
                                        handleDragOver={handleDragOver}
                                        removeIdentityFromRole={removeIdentityFromRole}
                                        onRemove={() => removeCoBorrowerBox(boxNumber)}
                                        isDragging={isDragging}
                                    />
                                );
                            })}

                            <button
                                type="button"
                                onClick={addCoBorrowerBox}
                                className="w-fit shrink-0 rounded-xl border-2 border-dashed border-slate-300 flex flex-col items-center justify-center self-center text-slate-500 hover:border-blue-400 hover:text-blue-600 hover:bg-blue-50/50 p-2 transition-all duration-300"
                                style={!shouldShowExtractedNamesPanel ? { width: '100%', minHeight: '120px' } : undefined}
                            >
                                <Plus className="w-6 h-6" />
                            </button>
                        </div>
                    </div>

                    <div className="border-t border-border-color px-4 py-3">
                        <IdentityValidationProgressPanel items={identityValidationProgress} />
                    </div>
                </div>
            </div>
        </form>
    );
};

export default Identities;
