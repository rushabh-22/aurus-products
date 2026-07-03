import { REVIEW_DECISIONS, getPendingReviewConflicts } from '@/utils/reviewConflicts';
import {
    getBorrowerIdentityIds,
    getBorrowerSourceFileIds,
} from '@/utils/reviewBorrowerMatching';

export const normalizeReviewFieldName = (value) => (
    String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '')
);

export const findBorrowerForReviewItem = (item, borrowersInfo = []) => {
    const identity = item?.identity || {};
    const identityId = identity.id;
    const identityRole = String(identity.role || '').trim().toLowerCase();
    const identityName = String(identity.name || '').trim().toLowerCase();
    const sourceFileId = item?.source?.file_id || item?.source?.sourceFileId;

    return borrowersInfo.find((borrower) => {
        if (identityId && getBorrowerIdentityIds(borrower).includes(String(identityId))) return true;
        if (sourceFileId && getBorrowerSourceFileIds(borrower).includes(String(sourceFileId))) return true;
        if (
            identityRole &&
            identityRole !== 'unknown' &&
            String(borrower.role || '').trim().toLowerCase() === identityRole
        ) {
            return true;
        }
        if (identityName && String(borrower.name || '').trim().toLowerCase() === identityName) return true;
        return false;
    }) || null;
};

export const getReviewConflictValueOptions = ({
    reviewSubmitData,
    borrowersInfo,
    fieldNames,
    normalizeValue = (value) => value,
}) => {
    const acceptedFields = new Set((fieldNames || []).map(normalizeReviewFieldName));

    return getPendingReviewConflicts(reviewSubmitData)
        .filter((item) => acceptedFields.has(normalizeReviewFieldName(item?.apply?.field || item?.field)))
        .flatMap((item) => {
            const borrower = findBorrowerForReviewItem(item, borrowersInfo);
            if (!borrower?.name) return [];

            const fieldName = item?.apply?.field || item?.field || '';
            const currentValue = normalizeValue(item.current_value);
            const incomingValue = normalizeValue(item.incoming_value);
            const options = [];

            if (currentValue !== undefined && currentValue !== null && String(currentValue).trim() !== '') {
                options.push({
                    identity: borrower.name,
                    fieldName,
                    value: currentValue,
                    sourceID: `review:${item.id}:current`,
                    source: 'Current saved data',
                    reviewAction: {
                        reviewId: item.id,
                        decision: REVIEW_DECISIONS.KEEP_CURRENT,
                    },
                });
            }

            if (incomingValue !== undefined && incomingValue !== null && String(incomingValue).trim() !== '') {
                options.push({
                    identity: borrower.name,
                    fieldName,
                    value: incomingValue,
                    sourceID: `review:${item.id}:incoming`,
                    source: item?.source?.file_name || 'Uploaded document',
                    reviewAction: {
                        reviewId: item.id,
                        decision: REVIEW_DECISIONS.USE_EXTRACTED,
                    },
                });
            }

            return options;
        });
};

export const getReviewActionsForSelection = (groupedValues, borrowerName, selectedKey) => (
    (groupedValues?.[borrowerName] || [])
        .find((option) => option.key === selectedKey)
        ?.reviewActions || []
);

export const getKeepCurrentActionsForBorrower = (groupedValues, borrowerName) => {
    const actions = (groupedValues?.[borrowerName] || [])
        .flatMap((option) => option.reviewActions || [])
        .filter((action) => action.decision === REVIEW_DECISIONS.KEEP_CURRENT);

    return Array.from(
        new Map(actions.map((action) => [action.reviewId, action])).values()
    );
};

const isManualSelectionKey = (selectedKey) => (
    !selectedKey ||
    selectedKey === 'MANUAL' ||
    String(selectedKey).startsWith('manual:')
);

export const getReviewActionsForSelectionOrManual = (groupedValues, borrowerName, selectedKey) => (
    !isManualSelectionKey(selectedKey)
        ? getReviewActionsForSelection(groupedValues, borrowerName, selectedKey)
        : getKeepCurrentActionsForBorrower(groupedValues, borrowerName)
);

export const canDeleteExtractedSource = (sourceID) => (
    Number.isFinite(Number(sourceID)) && !String(sourceID).startsWith('review:')
);

export const pushUniqueReviewAction = (target, reviewAction) => {
    if (!reviewAction) return;
    const exists = target.some((action) => action.reviewId === reviewAction.reviewId);
    if (!exists) target.push(reviewAction);
};
