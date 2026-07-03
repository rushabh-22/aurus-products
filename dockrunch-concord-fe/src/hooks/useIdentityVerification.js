import { useCallback, useEffect, useRef, useState } from 'react';
import { API } from '@/utils/API';
import {
    buildIdentityValidationMeta,
    pollAllTasks,
    summarizeIdentityProgress,
} from '@/utils/identityValidationProgress';

export const useIdentityVerification = ({ loanID, fetchLoanData, applyValidatedIdentities }) => {
    const [identityValidationProgress, setIdentityValidationProgress] = useState([]);
    const identityValidationMetaRef = useRef(null);
    const clearProgressTimerRef = useRef(null);
    const validationRunRef = useRef(0);

    const clearDoneProgressAfterDelay = useCallback((runId) => {
        if (clearProgressTimerRef.current) {
            clearTimeout(clearProgressTimerRef.current);
        }

        clearProgressTimerRef.current = setTimeout(() => {
            if (validationRunRef.current === runId) {
                setIdentityValidationProgress([]);
            }
        }, 3000);
    }, []);

    const updateProgress = useCallback((items, runId) => {
        setIdentityValidationProgress(items);

        const hasItems = Array.isArray(items) && items.length > 0;
        const allDone = hasItems && items.every((item) => item.status === 'done');
        if (allDone) {
            clearDoneProgressAfterDelay(runId);
        }
    }, [clearDoneProgressAfterDelay]);

    useEffect(() => () => {
        if (clearProgressTimerRef.current) {
            clearTimeout(clearProgressTimerRef.current);
        }
    }, []);

    const updateIdentities = useCallback(async (identities) => {
        const runId = validationRunRef.current + 1;
        validationRunRef.current = runId;
        if (clearProgressTimerRef.current) {
            clearTimeout(clearProgressTimerRef.current);
            clearProgressTimerRef.current = null;
        }
        let verifiedIdentities = [];

        try {
            const res = await API.post('/verify-identities/', { loanID, identities });
            const payload = res.data || {};
            const tasks = Array.isArray(payload) ? payload : (payload.reprocessing_tasks || []);
            const changedIdentities = payload.changed_identities || [];
            verifiedIdentities = Array.isArray(payload.identities) && payload.identities.length > 0
                ? payload.identities
                : identities;

            if (typeof applyValidatedIdentities === 'function') {
                applyValidatedIdentities({
                    identities: verifiedIdentities,
                    borrowersInfo: payload.all_borrowers || [],
                    documentCandidates: payload.document_candidates || [],
                });
            }

            const meta = buildIdentityValidationMeta(changedIdentities, tasks);
            identityValidationMetaRef.current = meta;
            updateProgress(summarizeIdentityProgress(meta, {}), runId);

            if (tasks.length > 0) {
                await pollAllTasks(tasks, (taskStatusById) => {
                    const currentMeta = identityValidationMetaRef.current || meta;
                    updateProgress(summarizeIdentityProgress(currentMeta, taskStatusById), runId);
                });
            }
            return payload;
        } catch (error) {
            console.error('Failed to verify identities:', error);
            setIdentityValidationProgress([]);
            throw error;
        } finally {
            await fetchLoanData(loanID, { preservedIdentities: verifiedIdentities });
        }
    }, [applyValidatedIdentities, fetchLoanData, loanID, updateProgress]);

    return {
        updateIdentities,
        identityValidationProgress,
    };
};
