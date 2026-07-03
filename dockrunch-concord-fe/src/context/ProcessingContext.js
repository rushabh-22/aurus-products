import { createContext, useCallback, useContext, useMemo, useState } from 'react';

const ProcessingContext = createContext();

export const ProcessingProvider = ({ children }) => {
    const [isFileProcessing, setIsFileProcessing] = useState(false);

    const setIsFileProcessingCallback = useCallback((value) => {
        setIsFileProcessing(value);
    }, []);

    const value = useMemo(() => ({
        isFileProcessing,
        setIsFileProcessing: setIsFileProcessingCallback,
    }), [isFileProcessing, setIsFileProcessingCallback]);

    return (
        <ProcessingContext.Provider value={value}>
            {children}
        </ProcessingContext.Provider>
    );
};

export const useProcessing = () => {
    const context = useContext(ProcessingContext);
    if (!context) {
        throw new Error('useProcessing must be used within ProcessingProvider');
    }
    return context;
};
