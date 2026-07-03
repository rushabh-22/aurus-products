import { useState, useEffect } from 'react';

export default function useSidebarOpen (key, defaultValue) {
    // Initialize state with a function to avoid running localStorage on every render
    const [state, setState] = useState(() => {
        // Check if we're in the browser environment
        if (typeof window === 'undefined') {
            return defaultValue;
        }

        try {
            const item = window.localStorage.getItem(key);
            return item ? JSON.parse(item) : defaultValue;
        } catch (error) {
            console.warn(`Error reading localStorage key "${key}":`, error);
            return defaultValue;
        }
    });

    // Update localStorage whenever state changes
    useEffect(() => {
        // Check if we're in the browser environment
        if (typeof window === 'undefined') {
            return;
        }

        try {
            window.localStorage.setItem(key, JSON.stringify(state));
        } catch (error) {
            console.warn(`Error setting localStorage key "${key}":`, error);
        }
    }, [key, state]);

    return [state, setState];
};