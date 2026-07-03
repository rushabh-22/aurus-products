import { useState, useEffect, useCallback } from 'react';
import { useForm } from '@/context/1003FormContext';
import styles from '@/styles/1003.module.css';

// Custom hook for time formatting
const useTimeAgo = (timestamp) => {
    const [timeAgo, setTimeAgo] = useState('');

    useEffect(() => {
        if (!timestamp) return;

        const updateTimeAgo = () => {
            const now = Date.now();
            const diff = now - timestamp;
            const seconds = Math.floor(diff / 1000);
            const minutes = Math.floor(seconds / 60);
            const hours = Math.floor(minutes / 60);

            if (seconds < 60) {
                setTimeAgo('just now');
            } else if (minutes < 60) {
                setTimeAgo(`${minutes}m ago`);
            } else if (hours < 24) {
                setTimeAgo(`${hours}h ago`);
            } else {
                const days = Math.floor(hours / 24);
                setTimeAgo(`${days}d ago`);
            }
        };

        updateTimeAgo();
        const interval = setInterval(updateTimeAgo, 30000); // Update every 30 seconds

        return () => clearInterval(interval);
    }, [timestamp]);

    return timeAgo;
};

const SaveButton = () => {

    const { saveFormData, needsSave } = useForm();
    const [lastSaveTime, setLastSaveTime] = useState(null);
    const [isSaving, setIsSaving] = useState(false);
    const timeAgo = useTimeAgo(lastSaveTime);

    const handleSave = useCallback(async () => {
        setIsSaving(true);
        try {
            await saveFormData();
            setLastSaveTime(Date.now());
        } catch (error) {
            console.error('Save failed:', error);
            // You might want to show an error message here
        } finally {
            setIsSaving(false);
        }
    }, [saveFormData]);

    const getButtonText = () => {
        if (isSaving) return 'Saving...';
        if (needsSave) return 'Save Changes';
        return 'Save & Continue';
    };

    const getStatusText = () => {
        if (isSaving) return 'Saving your progress...';
        if (needsSave) return 'Unsaved changes';
        if (lastSaveTime) return `Last saved ${timeAgo}`;
        return 'Not saved yet';
    };

    const getStatusColor = () => {
        if (isSaving) return 'text-blue-600';
        if (needsSave) return 'text-orange-600';
        return 'text-green-600';
    };

    return (
        <div className='relative'>
            <button
                className={'actionButton'}
                onClick={handleSave}
                disabled={isSaving}
            >
                {getButtonText()}
            </button>
            <div className={[`${getStatusColor()}`, styles.saveButtonText].join(' ')}>
                {getStatusText()}
            </div>
        </div>
    )
}

export default SaveButton