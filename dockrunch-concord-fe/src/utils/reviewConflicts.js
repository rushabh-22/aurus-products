import { API } from '@/utils/API';

export const REVIEW_DECISIONS = {
    KEEP_CURRENT: 'keep_current',
    USE_EXTRACTED: 'use_extracted',
};

export const getReviewConflictItems = (reviewSubmitData) => {
    const queue = reviewSubmitData?.dataReview;
    if (Array.isArray(queue)) return queue;
    if (queue && Array.isArray(queue.items)) return queue.items;
    return [];
};

export const getPendingReviewConflicts = (reviewSubmitData) => (
    getReviewConflictItems(reviewSubmitData)
        .filter((item) => (item?.status || 'pending') === 'pending')
);

export const formatReviewValue = (value) => {
    if (value === null || value === undefined || value === '') return 'Blank';
    if (typeof value === 'object') {
        return JSON.stringify(value, null, 2);
    }
    return String(value);
};

export const reviewDecisionSuccessMessage = (decision) => (
    decision === REVIEW_DECISIONS.USE_EXTRACTED
        ? 'Extracted value applied.'
        : 'Current value kept.'
);

export const resolveReviewConflictApi = async ({ loanId, reviewId, decision }) => {
    const response = await API.post('/resolve-review-conflict/', {
        loan_id: loanId,
        review_id: reviewId,
        decision,
    });
    return response.data;
};
