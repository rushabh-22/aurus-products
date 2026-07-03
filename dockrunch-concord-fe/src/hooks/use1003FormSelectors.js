import { useMemo } from 'react';
import { FORM_PAGES_CONFIG } from '@/context/1003FormReducer';

export const use1003FormSelectors = (state) => (
    useMemo(() => ({
        formPages: FORM_PAGES_CONFIG.map((page) => ({
            ...page,
            status: state.pageStatuses[page.id],
        })),
        currentPage: FORM_PAGES_CONFIG.find((page) => page.id === state.currentPageId),
        progress: Math.round(
            (
                Object.entries(state.pageStatuses)
                    .filter(([key, status]) => status === 'Completed' && key !== 'document-upload').length /
                (FORM_PAGES_CONFIG.length - 1)
            ) * 100
        ),
        completedPagesCount: Object.values(state.pageStatuses)
            .filter((status) => status === 'Completed').length,
        isFormComplete: Object.values(state.pageStatuses)
            .every((status) => status === 'Completed'),
        nextPage: (() => {
            const currentIndex = FORM_PAGES_CONFIG.findIndex((page) => page.id === state.currentPageId);
            return currentIndex < FORM_PAGES_CONFIG.length - 1
                ? FORM_PAGES_CONFIG[currentIndex + 1]
                : null;
        })(),
        previousPage: (() => {
            const currentIndex = FORM_PAGES_CONFIG.findIndex((page) => page.id === state.currentPageId);
            return currentIndex > 0
                ? FORM_PAGES_CONFIG[currentIndex - 1]
                : null;
        })(),
    }), [state.currentPageId, state.pageStatuses])
);
