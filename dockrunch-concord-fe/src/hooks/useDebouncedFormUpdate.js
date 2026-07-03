import { useCallback, useRef } from 'react';

const useDebouncedFormUpdate = (updateFormData, delay = 2000) => {
    const timeoutRef = useRef(null);

    return useCallback((pageId, data) => {
        if (timeoutRef.current) {
            clearTimeout(timeoutRef.current);
        }

        timeoutRef.current = setTimeout(() => {
            updateFormData(pageId, data);
        }, delay);
    }, [updateFormData, delay]);
};

export default useDebouncedFormUpdate;