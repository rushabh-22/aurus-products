import { useState } from 'react';
import { getIdentityUiKey } from '@/utils/identityAssignment';
import { removeDroppedIdentitySelections } from '@/utils/identityAssignmentState';

export const useIdentityDragDrop = ({
    selectedIdentities,
    setSelectedIdentities,
    setUiDirty,
    unknownIdentities,
    updateMultipleIdentityRoles,
}) => {
    const [isDragging, setIsDragging] = useState(false);

    const handleDragStart = (event, item) => {
        setIsDragging(true);
        const itemKey = getIdentityUiKey(item);
        const itemsToDrag = selectedIdentities.has(itemKey)
            ? unknownIdentities.filter((identity) => selectedIdentities.has(getIdentityUiKey(identity)))
            : [item];

        event.dataTransfer.setData('application/json', JSON.stringify(itemsToDrag));
    };

    const handleDragEnd = () => {
        setIsDragging(false);
    };

    const handleDragOver = (event) => {
        event.preventDefault();
    };

    const handleDrop = (event, targetRole) => {
        event.preventDefault();
        setIsDragging(false);
        setUiDirty(true);

        try {
            const itemsToDrop = JSON.parse(event.dataTransfer.getData('application/json'));
            if (!Array.isArray(itemsToDrop)) return;

            updateMultipleIdentityRoles(itemsToDrop, targetRole);
            setSelectedIdentities((prev) => removeDroppedIdentitySelections(prev, itemsToDrop));
        } catch (error) {
            console.error('Failed to parse dropped identity data:', error);
        }
    };

    return {
        handleDragEnd,
        handleDragOver,
        handleDragStart,
        handleDrop,
        isDragging,
    };
};
