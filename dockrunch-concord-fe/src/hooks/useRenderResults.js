// import styles from '@/styles/process-history.module.css';
// import { useState } from 'react';
// import { API } from '@/utils/API';
// import DatePicker from 'react-datepicker';
import useCurrencyFormat from '@/hooks/useCurrencyFormat';
import {
    formatDateOnlyForDisplay,
    parseDateOnlyForPicker,
} from '@/utils/dates';

export default function useRenderResults() {

    const { parseCurrency } = useCurrencyFormat();
    // Helper function to check if a value is an object (but not null or an array)
    const isObject = (value) => {
        return value !== null && typeof value === 'object' && !Array.isArray(value);
    };

    // Helper function to check if a value is an array
    const isArray = (value) => {
        return Array.isArray(value);
    };

    // Get display name from schema or fallback to key
    const getDisplayName = (key, fieldSchema = null) => {
        if (fieldSchema && fieldSchema.display) {
            return fieldSchema.display;
        }
        // Fallback if specific field schema isn't passed or doesn't have display
        // This part can be complex; for now, primarily rely on passed fieldSchema
        return key.toString();
    };

    // Helper to get a string value for input fields
    const getInputValue = (value) => {
        if (value === null || value === undefined) return '';
        if (typeof value === 'boolean') return value ? 'Yes' : 'No'; // Display booleans nicely
        if (typeof value === 'object') return JSON.stringify(value); // Should not happen for simple fields
        return value.toString();
    };

    const getMoneyValue = (value, isEditing) => {
        if (value === null || value === undefined) return '';

        // If editing, show raw number for easier editing
        if (isEditing && typeof value === 'number') {
            return value.toString();
        }

        // If not editing or for display, show formatted currency
        if (typeof value === 'number') {
            return new Intl.NumberFormat('en-US', {
                style: 'currency',
                currency: 'USD'
            }).format(value);
        }

        return value.toString();
    };

    const parseAccessPath = (path) => { // Parses "Obj.Arr[0].Field" into segments
        if (!path) return [];
        return path.split('.').flatMap(part => {
            const arrayMatch = part.match(/^(\w+)\[(\d+)\]$/);
            if (arrayMatch) {
                return [arrayMatch[1], parseInt(arrayMatch[2], 10)];
            }
            return [part];
        });
    };

    const findFieldSchemaDefinition = (baseSchema, pathSegments, targetKey) => {
        let currentSchemaLevel = baseSchema;
        for (const segment of pathSegments) {
            if (!currentSchemaLevel) return null;
            if (typeof segment === 'string') { // Field name
                const field = currentSchemaLevel.fields?.find(f => f.name === segment);
                if (!field) return null;
                currentSchemaLevel = (field.type === 'list' || field.type === 'object') ? field.item_schema || field : null;
            } else { // Index - currentSchemaLevel should already be item_schema for the array
                if (!currentSchemaLevel || (currentSchemaLevel.type !== 'object' && currentSchemaLevel.type !== 'list' && !currentSchemaLevel.fields)) { // if it's a schema for primitive in array
                    // No further nesting for schema based on index for primitives
                } else if (currentSchemaLevel.type === 'object' && !currentSchemaLevel.fields && currentSchemaLevel.item_schema?.fields) { // Azure-like item_schema for objects
                    currentSchemaLevel = currentSchemaLevel.item_schema;
                }
                // If currentSchemaLevel is already the item_schema (e.g. for objects in list), an index doesn't change it.
            }
        }

        if (!currentSchemaLevel) return null;

        const targetKeyAsIndex = parseInt(targetKey, 10);
        if (currentSchemaLevel.fields && typeof targetKey === 'string' && isNaN(targetKeyAsIndex)) {
            return currentSchemaLevel.fields.find(f => f.name === targetKey);
        } else if (!isNaN(targetKeyAsIndex) && targetKey.toString() === targetKeyAsIndex.toString()) {

            return currentSchemaLevel;
        }
        return null;
    };

    // Helper to check if a field is a date field
    // const isDateField = (key, displayName, fieldSchema) => {
    //     // Check schema type first if available
    //     if (fieldSchema && fieldSchema.type === 'date') {
    //         return true;
    //     } else {
    //         return false
    //     }

    //     // Otherwise check field name or display name for date-related keywords
    //     const nameToCheck = (displayName || key || '').toString().toLowerCase();
    //     return nameToCheck.includes('date') ||
    //         nameToCheck.includes('dob') ||
    //         nameToCheck.includes('birthday') ||
    //         nameToCheck.includes('birth_date');
    // };

    // Helper to parse date strings
    const parseDate = (dateValue) => {
        return parseDateOnlyForPicker(dateValue);
    };

    // Helper to format date for display (MM/DD/YYYY)
    const formatDisplayDate = (dateValue) => {
        return formatDateOnlyForDisplay(dateValue);
    };

    const fieldEditor = (prevData, schema, key, newValue, parentKey) => {
        if (!prevData) return null; // Should not happen if isEditing is true
        const newData = JSON.parse(JSON.stringify(prevData));
        let current = newData;
        const parentPathSegments = parseAccessPath(parentKey);

        for (const segment of parentPathSegments) {
            if (current === undefined || current === null || typeof current[segment] === 'undefined') {
                console.error(`Path traversal failed in handleFieldEdit. Segment: '${segment}', ParentKey: '${parentKey}', Current:`, JSON.parse(JSON.stringify(current)));
                return prevData; // Revert to previous state if path is broken
            }
            current = current[segment];
        }

        if (current === undefined || current === null) {
            console.error(`Target parent object/array is undefined/null. Key: '${key}', ParentKey: '${parentKey}'`);
            return prevData;
        }

        const fieldSch = findFieldSchemaDefinition(schema, parentPathSegments, key);
        let processedValue = newValue; // Input value is always string

        if (fieldSch && fieldSch.type) {
            const targetType = (Array.isArray(current) && fieldSch.type !== 'list') ? fieldSch.type : // fieldSch is item_schema for array element
                (fieldSch.type === 'list' ? fieldSch.item_schema?.type : fieldSch.type); // fieldSch is for a list field itself (less common here) or direct field

            // console.log(`Processing field: ${key}, Type: ${targetType}, Value:`, newValue);
            if ((targetType === 'float' || targetType === 'integer') && newValue !== null) {
                const num = Number(newValue);
                if (!isNaN(num)) {
                    processedValue = num;
                } else if (newValue === '') {
                    processedValue = null;
                } // else leave as string newValue if not parseable & not empty
            } else if (targetType === 'money') {
                processedValue = parseCurrency(newValue);
            } else if (targetType === 'boolean' && newValue !== null) {
                const lower = newValue.toLowerCase();
                if (lower === 'true' || lower === 'yes') processedValue = true;
                else if (lower === 'false' || lower === 'no') processedValue = false;
                else if (newValue === '') processedValue = null;
                // else leave as string if not clearly boolean
            }
        } else if (newValue === '') { // No schema or type, but empty input often means null
            processedValue = null;
        }

        const keyAsIndex = parseInt(key, 10);
        if (Array.isArray(current) && !isNaN(keyAsIndex) && key === keyAsIndex.toString()) {
            if (keyAsIndex >= 0 && keyAsIndex < current.length) {
                current[keyAsIndex] = processedValue;
            } else {
                console.error(`Index out of bounds: ${keyAsIndex} for parentKey ${parentKey}`); return prevData;
            }
        } else if (typeof current === 'object' && !Array.isArray(current) && typeof key === 'string') {
            current[key] = processedValue;
        } else {
            console.error(`Cannot set value. Target not object or key is unhandled array index. Target:`, current, `Key: ${key}, ParentKey: ${parentKey}`);
            return prevData;
        }
        return newData;
    }

    return {
        isArray,
        isObject,
        getInputValue,
        getMoneyValue,
        getDisplayName,
        parseDate,
        // isDateField,
        parseAccessPath,
        fieldEditor,
        formatDisplayDate,
    }
}
