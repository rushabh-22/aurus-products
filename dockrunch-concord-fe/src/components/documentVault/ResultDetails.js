import { useState } from "react";
import { API } from '@/utils/API';
import DatePicker from 'react-datepicker';
import useRenderResults from "@/hooks/useRenderResults";
import useResultDetailSorter from "@/hooks/useResultDetailSorter";
import useCurrencyFormat from '@/hooks/useCurrencyFormat';
import { ChevronRight, Edit2, Save, X, Loader, Copy, Check, Bot } from 'lucide-react';
import 'react-datepicker/dist/react-datepicker.css';
import { formatDateOnlyForStorage } from '@/utils/dates';
import { isFallbackCategoryDocument } from './FileStatusComponents';

const isNonEmptyObject = (value) => (
    value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).length > 0
);

const resolveExtractedData = (results) => {
    const extractedData = results?.extracted_data;
    const candidates = [
        extractedData?.validated_data,
        results?.loan_data,
        results?.extracted_payload,
        results?.result_data,
    ];

    if (isNonEmptyObject(extractedData)) {
        const {
            validated_data: _validatedData,
            validation_errors: _validationErrors,
            raw_result_data: _rawResultData,
            ...directExtractedValues
        } = extractedData;
        candidates.push(directExtractedValues);
    }

    return candidates.find(isNonEmptyObject) || {};
};

const ResultDetails = ({ results, fetchDataAndUpdate }) => {
    const [isEditing, setIsEditing] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const dataToRender = resolveExtractedData(results);
    const [editedData, setEditedData] = useState(dataToRender);
    const [expandedSections, setExpandedSections] = useState(new Set());
    const [copied, setCopied] = useState(null);

    const {
        isArray,
        isObject,
        getInputValue,
        parseAccessPath,
        getDisplayName,
        parseDate,
        fieldEditor,
        formatDisplayDate,
    } = useRenderResults();
    
    const { formatCurrency, parseCurrency } = useCurrencyFormat();

    const initializeEditMode = () => {
        setEditedData(JSON.parse(JSON.stringify(dataToRender)));
        setIsEditing(true);
    };

    const cancelEditing = () => {
        setEditedData(null);
        setIsEditing(false);
    };

    const handleFieldEdit = (key, newValue, parentKey = '') => {
        if (!editedData && !isEditing && !isSaving) return;
        setEditedData(prevData => fieldEditor(prevData, results.schema, key, newValue, parentKey));
    };

    const handleSave = async () => {
        try {
            setIsSaving(true);
            let response = await API.post('/update-raw-data/', {
                fileID: results.id,
                changedValues: editedData
            });

            if (response.status === 200) {
                const taskID = response.data.taskID;
                if (taskID) {
                    await pollTaskStatusWithTimeout(taskID, 60000);
                }
                cancelEditing();
                await fetchDataAndUpdate();
            }
        } catch (error) {
            console.error(error);
        } finally {
            setIsSaving(false);
        }
    };

    const pollTaskStatusWithTimeout = async (taskID, maxWaitTime = 60000) => {
        const startTime = Date.now();
        return new Promise((resolve, reject) => {
            const checkStatus = async () => {
                try {
                    if (Date.now() - startTime > maxWaitTime) {
                        reject(new Error('Task polling timeout'));
                        return;
                    }

                    const response = await API.get(`/check-status/${taskID}/`);
                    const status = response.data.status;

                    if (status === 'validated') {
                        resolve(response.data);
                    } else if (status === 'failed' || status === 'error' || status === 'timeout') {
                        reject(new Error(response.data.error || 'Task failed'));
                    } else {
                        setTimeout(checkStatus, 2000);
                    }
                } catch (error) {
                    reject(error);
                }
            };
            checkStatus();
        });
    };

    const toggleSection = (sectionKey) => {
        setExpandedSections(prev => {
            const newSet = new Set(prev);
            newSet.has(sectionKey) ? newSet.delete(sectionKey) : newSet.add(sectionKey);
            return newSet;
        });
    };

    const copyToClipboard = (text, id) => {
        navigator.clipboard.writeText(text);
        setCopied(id);
        setTimeout(() => setCopied(null), 2000);
    };

    const renderSimpleItem = (key, value, parentKey = '', itemFieldSchema = null, depth = 0) => {
        const displayName = getDisplayName(key, itemFieldSchema);
        let currentValue = value;

        if (isEditing && editedData) {
            let source = editedData;
            const pathSegments = parseAccessPath(parentKey);
            for (const segment of pathSegments) {
                if (source === undefined || source === null || typeof source[segment] === 'undefined') {
                    source = undefined;
                    break;
                }
                source = source[segment];
            }

            if (source !== undefined && source !== null) {
                const keyAsIndex = parseInt(key, 10);
                if (Array.isArray(source) && !isNaN(keyAsIndex) && key === keyAsIndex.toString() && keyAsIndex < source.length) {
                    currentValue = source[keyAsIndex];
                } else if (typeof source === 'object' && source[key] !== undefined) {
                    currentValue = source[key];
                }
            }
        }

        const inputKey = `${parentKey ? parentKey + '.' : ''}${key}`;
        const isAddressField = itemFieldSchema?.type === 'address' || displayName.toLowerCase().includes('address') || key.toString().toLowerCase().includes('address');
        const isMoneyField = itemFieldSchema?.type === 'money';
        const dateField = itemFieldSchema?.type === 'date';
        const displayValue = getInputValue(currentValue);
        const formattedDateValue = dateField ? formatDisplayDate(currentValue) : '';
        const displayText = dateField ? (formattedDateValue || displayValue) : displayValue;

        return (
            <div key={inputKey} className="field-row" style={depth > 0 ? { paddingLeft: `${depth * 1.25}rem` } : undefined}>
                <div className="field-label-wrapper">
                    <span className="field-label">{displayName}</span>
                </div>
                <div className="field-input-wrapper">
                    {isAddressField ? (
                        <textarea
                            id={inputKey}
                            className="field-input field-textarea"
                            value={displayValue}
                            onChange={(e) => handleFieldEdit(key.toString(), e.target.value, parentKey)}
                            disabled={!isEditing}
                            rows={2}
                        />
                    ) : dateField && isEditing ? (
                        <DatePicker
                            id={inputKey}
                            className="field-input field-datepicker"
                            selected={parseDate(currentValue)}
                            onChange={(date) => handleFieldEdit(key.toString(), formatDateOnlyForStorage(date) || null, parentKey)}
                            dateFormat="MM/dd/yyyy"
                            disabled={!isEditing}
                            placeholderText="Select date"
                            dropdownMode="select"
                            showYearDropdown
                            showMonthDropdown
                        />
                    ) : dateField && !isEditing ? (
                        <span className="field-value">{displayText}</span>
                    ) : isMoneyField ? (
                        <input
                            id={inputKey}
                            className="field-input field-money"
                            type="text"
                            value={formatCurrency(currentValue, isEditing)}
                            onChange={(e) => handleFieldEdit(key.toString(), e.target.value, parentKey)}
                            disabled={!isEditing}
                        />
                    ) : (
                        <input
                            id={inputKey}
                            className="field-input"
                            type="text"
                            value={displayValue}
                            onChange={(e) => handleFieldEdit(key.toString(), e.target.value, parentKey)}
                            disabled={!isEditing}
                        />
                    )}
                    {!isEditing && currentValue && (
                        <button
                            onClick={() => copyToClipboard(displayText, inputKey)}
                            className="copy-btn"
                            title="Copy value"
                        >
                            {copied === inputKey ? <Check size={13} /> : <Copy size={13} />}
                        </button>
                    )}
                </div>
            </div>
        );
    };

    const renderObject = (key, objValue, parentKey = '', objectItselfSchema = null, depth = 0) => {
        const fieldsWithinObjectSchema = objectItselfSchema?.fields || null;
        const fullParentKeyForChildren = parentKey ? `${parentKey}.${key}` : key;
        const sectionKey = `${parentKey ? parentKey + '.' : ''}${key}`;
        const isExpanded = expandedSections.has(sectionKey);
        const fieldCount = Object.keys(objValue).length;
       

        return (
            <div key={sectionKey} className="section-container" style={{ marginLeft: `${depth * 0.75}rem` }}>
                <button
                    onClick={() => toggleSection(sectionKey)}
                    className="section-header section-header-object"
                >
                    <ChevronRight
                        size={16}
                        className={`chevron ${isExpanded ? 'chevron-expanded' : ''}`}
                    />
                    <span className="section-title">{getDisplayName(key, parentKey, objectItselfSchema)}</span>
                    <span className="field-count">{fieldCount}</span>
                </button>

                {isExpanded && (
                    <div className="section-inner">
                        {Object.entries(objValue).map(([nestedKey, nestedValue]) => {
                            const nestedFieldDef = fieldsWithinObjectSchema ? fieldsWithinObjectSchema.find(f => f.name === nestedKey) : null;
                            if (isObject(nestedValue)) {
                                return renderObject(nestedKey, nestedValue, fullParentKeyForChildren, nestedFieldDef, depth + 1);
                            } else if (isArray(nestedValue)) {
                                return renderArray(nestedKey, nestedValue, fullParentKeyForChildren, nestedFieldDef, depth + 1);
                            } else {
                                return renderSimpleItem(nestedKey, nestedValue, fullParentKeyForChildren, nestedFieldDef, depth + 1);
                            }
                        })}
                    </div>
                )}
            </div>
        );
    };

    const renderArray = (key, arrayValue, parentKey = '', arrayItselfSchema = null, depth = 0) => {
        const schemaForArrayItems = arrayItselfSchema?.item_schema || null;
        const fullParentKeyForItems = parentKey ? `${parentKey}.${key}` : key;
        const sectionKey = `${parentKey ? parentKey + '.' : ''}${key}` ;
        const isExpanded = expandedSections.has(sectionKey);
   

        return (
            <div key={sectionKey} className="section-container" style={{ marginLeft: `${depth * 0.75}rem` }}>
                <button
                    onClick={() => toggleSection(sectionKey)}
                    className="section-header section-header-array"
                >
                    <ChevronRight
                        size={16}
                        className={`chevron ${isExpanded ? 'chevron-expanded' : ''}`}
                    />
                    <span className="section-title">{getDisplayName(key, parentKey, arrayItselfSchema)}</span>
                    <span className="field-count">{arrayValue.length}</span>
                </button>

                {isExpanded && (
                    <div className="section-inner">
                        {arrayValue.map((itemValue, index) => {
                            const itemReactKey = `${fullParentKeyForItems}[${index}]`;
                            const parentKeyForFieldsInItem = `${fullParentKeyForItems}[${index}]`;

                            if (isObject(itemValue)) {
                                return (
                                    <div key={itemReactKey} className="array-item-container">
                                        <button
                                            onClick={() => toggleSection(itemReactKey)}
                                            className="section-header section-header-item"
                                        >
                                            <ChevronRight
                                                size={14}
                                                className={`chevron ${expandedSections.has(itemReactKey) ? 'chevron-expanded' : ''}`}
                                            />
                                            <span className="item-badge">Item {index + 1}</span>
                                        </button>

                                        {expandedSections.has(itemReactKey) && (
                                            <div className="section-inner">
                                                {Object.entries(itemValue).map(([fieldInObjKey, fieldInObjValue]) => {
                                                    const fieldDefInObj = schemaForArrayItems?.fields?.find(f => f.name === fieldInObjKey);
                                                    if (isObject(fieldInObjValue)) {
                                                        return renderObject(fieldInObjKey, fieldInObjValue, parentKeyForFieldsInItem, fieldDefInObj, depth + 2);
                                                    } else if (isArray(fieldInObjValue)) {
                                                        return renderArray(fieldInObjKey, fieldInObjValue, parentKeyForFieldsInItem, fieldDefInObj, depth + 2);
                                                    } else {
                                                        return renderSimpleItem(fieldInObjKey, fieldInObjValue, parentKeyForFieldsInItem, fieldDefInObj, depth + 2);
                                                    }
                                                })}
                                            </div>
                                        )}
                                    </div>
                                );
                            } else if (isArray(itemValue)) {
                                return renderArray(index.toString(), itemValue, fullParentKeyForItems, schemaForArrayItems, depth + 1);
                            } else {
                                return renderSimpleItem(index.toString(), itemValue, fullParentKeyForItems, schemaForArrayItems, depth + 1);
                            }
                        })}
                    </div>
                )}
            </div>
        );
    };

    const mainRenderer = ({ key, value, fieldSchema }) => {
        if (isObject(value)) {
            return renderObject(key, value, '', fieldSchema, 0);
        } else if (isArray(value)) {
            return renderArray(key, value, '', fieldSchema, 0);
        } else {
            return renderSimpleItem(key, value, '', fieldSchema, 0);
        }
    };

    const renderBySchema = (schemaFields, data) => {
        return schemaFields.map((field) => {
            const { name, type, required } = field;
            const value = data[name];
            const isEmpty = value === null || value === undefined;
            if (isEmpty && !required) return null;

            if (type === 'list' && Array.isArray(value)) {
                return renderArray(name, value, '', field, 0);
            }
            if (type === 'list' && required && isEmpty) {
                return renderArray(name, [], '', field, 0);
            }
            if (type === 'object' && value !== null && typeof value === 'object') {
                return renderObject(name, value, '', field, 0);
            }
            if (type === 'object' && required && isEmpty) {
                return renderObject(name, {}, '', field, 0);
            }
            return renderSimpleItem(name, value, '', field, 0);
        });
    };

    const renderFallback = (data) => {
        return Object.entries(data).map(([key, value]) => {
            if (value === null || value === undefined) return null;
            return mainRenderer({ key, value, fieldSchema: null });
        });
    };

    const hasSchemaFields = Array.isArray(results?.schema?.fields) && results.schema.fields.length > 0;
    const isUnsupportedDocument = isFallbackCategoryDocument(results);
    const hasExtractedData = Object.keys(dataToRender).length > 0;
    const schemaRenderedFields = hasSchemaFields
        ? renderBySchema(results.schema.fields, dataToRender).filter(Boolean)
        : [];

    return (
        <div className="premium-container">
            <style>{`
                * {
                    --primary: #0066cc;
                    --primary-dark: #0052a3;
                    --primary-light: #f0f7ff;
                    --success: #059669;
                    --danger: #dc2626;
                    --text-primary: #1a1a1a;
                    --text-secondary: #65676b;
                    --text-disabled: #a0a0a0;
                    --border: #d0d0d0;
                    --bg-primary: #ffffff;
                    --bg-secondary: #f9f9f9;
                    --bg-hover: #f2f2f2;
                }

                .premium-container {
                    display: flex;
                    flex-direction: column;
                    height: 100%;
                    background: var(--bg-primary);
                    border: 1px solid var(--border);
                    border-radius: 4px;
                    overflow: hidden;
                    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
                    font-size: 13px;
                    color: var(--text-primary);
                }

                /* ===== Header ===== */
                .premium-header {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    padding: 8px 12px;
                    background: var(--bg-secondary);
                    border-bottom: 1px solid var(--border);
                    gap: 8px;
                    flex-wrap: wrap;
                }

                .premium-title {
                    font-size: 16px;
                    font-weight: 600;
                    color: var(--text-primary);
                    margin: 0;
                }

                .premium-controls {
                    display: flex;
                    gap: 4px;
                    align-items: center;
                }

                .premium-btn {
                    display: inline-flex;
                    align-items: center;
                    gap: 4px;
                    padding: 4px 10px;
                    border: 1px solid var(--border);
                    background: var(--bg-primary);
                    color: var(--text-primary);
                    font-size: 12px;
                    font-weight: 500;
                    border-radius: 2px;
                    cursor: pointer;
                    transition: all 150ms cubic-bezier(0.4, 0, 0.2, 1);
                    white-space: nowrap;
                }

                .premium-btn:hover {
                    background: var(--bg-hover);
                    border-color: var(--text-secondary);
                }

                .premium-btn.btn-edit {
                    color: var(--primary);
                    border-color: var(--primary);
                }

                .premium-btn.btn-edit:hover {
                    background: var(--primary-light);
                }

                .premium-btn.btn-save {
                    background: var(--success);
                    color: white;
                    border-color: var(--success);
                }

                .premium-btn.btn-save:hover {
                    filter: brightness(0.9);
                }

                .premium-btn.btn-cancel {
                    background: var(--danger);
                    color: white;
                    border-color: var(--danger);
                }

                .premium-btn.btn-cancel:hover {
                    filter: brightness(0.9);
                }

                .btn-text {
                    display: none;
                }

                @media (min-width: 768px) {
                    .btn-text {
                        display: inline;
                    }
                }

                .loading-spinner {
                    display: inline-block;
                    animation: spin 0.8s linear infinite;
                }

                @keyframes spin {
                    to { transform: rotate(360deg); }
                }

                /* ===== Content Area ===== */
                .premium-content {
                    flex: 1;
                    overflow-y: auto;
                    padding: 0;
                }

                .premium-content::-webkit-scrollbar {
                    width: 6px;
                }

                .premium-content::-webkit-scrollbar-track {
                    background: var(--bg-secondary);
                }

                .premium-content::-webkit-scrollbar-thumb {
                    background: #ccc;
                    border-radius: 3px;
                }

                .premium-content::-webkit-scrollbar-thumb:hover {
                    background: #999;
                }

                /* ===== Section Container ===== */
                .section-container {
                    border-left: 2px solid var(--border);
                    margin-bottom: 0;
                }

                .section-header {
                    display: flex;
                    align-items: center;
                    gap: 6px;
                    padding: 6px 10px;
                    width: 100%;
                    background: transparent;
                    border: none;
                    color: var(--text-primary);
                    font-size: 14px;
                    font-weight: 500;
                    cursor: pointer;
                    text-align: left;
                    transition: all 120ms ease;
                    min-height: 28px;
                }

                .section-header:hover {
                    background: var(--bg-secondary);
                }

                .section-header-object {
                    color: var(--primary);
                }

                .section-header-object:hover {
                    background: var(--primary-light);
                }

                .section-header-array {
                    color: var(--success);
                }

                .section-header-array:hover {
                    background: #ecfdf5;
                }

                .section-header-item {
                    color: var(--text-primary);
                    font-weight: 500;
                }

                .chevron {
                    transition: transform 200ms cubic-bezier(0.4, 0, 0.2, 1);
                    flex-shrink: 0;
                    color: currentColor;
                }

                .chevron-expanded {
                    transform: rotate(90deg);
                }

                .section-title {
                    flex: 1;
                    overflow: hidden;
                    text-overflow: ellipsis;
                    white-space: nowrap;
                }

                .field-count {
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    min-width: 20px;
                    height: 20px;
                    padding: 0 4px;
                    background: var(--bg-secondary);
                    border-radius: 10px;
                    font-size: 14px;
                    font-weight: 600;
                    color: var(--text-secondary);
                }

                .item-badge {
                    display: inline-block;
                    padding: 0 6px;
                    background: var(--bg-secondary);
                    border-radius: 3px;
                    font-weight: 600;
                }

                /* ===== Section Inner ===== */
                .section-inner {
                    padding: 0;
                    background: transparent;
                    animation: slideDown 150ms cubic-bezier(0.4, 0, 0.2, 1);
                }

                @keyframes slideDown {
                    from {
                        opacity: 0;
                        transform: translateY(-4px);
                    }
                    to {
                        opacity: 1;
                        transform: translateY(0);
                    }
                }

                /* ===== Array Item Container ===== */
                .array-item-container {
                    border-left: 2px solid #d0d0d0;
                    margin-left: 0;
                }

                /* ===== Field Row ===== */
                .field-row {
                    display: grid;
                    grid-template-columns: 190px 1fr;
                    gap: 8px;
                    align-items: center;
                    padding: 6px 10px;
                    border-bottom: 1px solid #f0f0f0;
                    transition: background-color 120ms ease;
                    
                }

                .field-row:hover {
                    background: var(--bg-secondary);
                }

                .field-row:last-child {
                    border-bottom: none;
                }

                .field-label-wrapper {
                    display: flex;
                    align-items: center;
                }

                .field-label {
                    font-size: 14px;
                    font-weight: 600;
                    color: var(--text-secondary);
                  
                    letter-spacing: 0.3px;
                    overflow: hidden;
                    text-overflow: ellipsis;
                    white-space: nowrap;
                }

                .field-input-wrapper {
                    display: flex;
                    align-items: center;
                    gap: 6px;
                    min-width: 0;
                }

                .field-input,
                .field-value {
                    flex: 1;
                    min-width: 0;
                    font-size: 14px;
                    color: var(--text-primary);
                }

                .field-input {
                    padding: 4px 8px;
                    border: 1px solid var(--border);
                    border-radius: 2px;
                    background: var(--bg-primary);
                    font-family: inherit;
                    transition: all 150ms ease;
                }

                .field-input:focus {
                    outline: none;
                    border-color: var(--primary);
                    box-shadow: 0 0 0 2px var(--primary-light);
                }

                .field-input:disabled,
                .field-input[disabled],
                textarea.field-input:disabled,
                input.field-input:disabled,
                .field-datepicker:disabled {
                    background: #ffffff !important;
                    background-color: #ffffff !important;
                    color: var(--text-primary) !important;
                    -webkit-text-fill-color: var(--text-primary);
                    opacity: 1;
                    cursor: not-allowed;
                }

                .field-textarea {
                    resize: vertical;
                    min-height: 40px;
                    max-height: 80px;
                    padding: 6px 8px;
                }

               

                .field-datepicker {
                    width: 100%;
                }

                .field-value {
                    padding: 4px 8px;
                    background: #ffffff;
                    border-radius: 2px;
                    word-break: break-word;
                }

                .copy-btn {
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    min-width: 24px;
                    height: 24px;
                    padding: 0;
                    background: var(--bg-secondary);
                    border: none;
                    border-radius: 2px;
                    color: var(--text-secondary);
                    cursor: pointer;
                    transition: all 120ms ease;
                    flex-shrink: 0;
                }

                .copy-btn:hover {
                    background: var(--bg-hover);
                    color: var(--text-primary);
                }

                .copy-btn:active {
                    transform: scale(0.95);
                }

                /* ===== Responsive ===== */
                @media (max-width: 768px) {
                    .premium-header {
                        padding: 6px 8px;
                    }

                    .premium-title {
                        font-size: 12px;
                    }

                    .field-row {
                        grid-template-columns: 1fr;
                        gap: 4px;
                    }

                    .field-label {
                        font-size: 10px;
                    }

                    .section-header {
                        padding: 4px 8px;
                        min-height: 24px;
                    }

                    .chevron {
                        width: 14px;
                        height: 14px;
                    }

                    .premium-btn {
                        padding: 3px 8px;
                        font-size: 11px;
                    }
                }

                /* ===== Empty State ===== */
                .empty-state {
                    padding: 20px;
                    text-align: center;
                    color: var(--text-secondary);
                    font-size: 12px;
                }
            `}</style>

            {/* Header */}
            <div className="premium-header">
                <h2 className="premium-title">{results?.document_type || 'Extracted Data'}</h2>
                <div className="premium-controls">
                    {!isEditing ? (
                        <button
                            onClick={() => initializeEditMode()}
                            className="premium-btn btn-edit"
                            title="Edit Fields"
                        >
                            <Edit2 size={14} />
                            <span className="btn-text">Edit</span>
                        </button>
                    ) : isSaving ? (
                        <div className="premium-btn" style={{ pointerEvents: 'none', opacity: 0.7 }}>
                            <Loader size={14} className="loading-spinner" />
                            <span className="btn-text">Saving</span>
                        </div>
                    ) : (
                        <>
                            <button
                                onClick={() => handleSave()}
                                className="premium-btn btn-save"
                                title="Save Changes"
                            >
                                <Save size={14} />
                                <span className="btn-text">Save</span>
                            </button>
                            <button
                                onClick={() => cancelEditing()}
                                className="premium-btn btn-cancel"
                                title="Cancel"
                            >
                                <X size={14} />
                                <span className="btn-text">Cancel</span>
                            </button>
                        </>
                    )}
                </div>
            </div>

            {/* Content */}
            <div className="premium-content">
                {schemaRenderedFields.length > 0 ? (
                    schemaRenderedFields
                ) : isUnsupportedDocument ? (
                    <div className="flex flex-col items-center justify-center min-h-[300px] px-6 text-center">
                        <div className="flex items-center justify-center w-20 h-20 rounded-full bg-gray-100 text-blue-600 mb-5">
                            <Bot size={40} />
                        </div>

                        <h2 className="text-xl font-semibold text-gray-900 mb-2">
                            AI Model Not Available
                        </h2>

                        <p className="text-sm text-gray-600 leading-6 max-w-md">
                            This document type is not yet supported for AI-powered structured extraction.
                            <br />
                            Our engineering team has been notified to onboard support for this document type.
                        </p>
                    </div>
                ) : hasExtractedData ? (
                    renderFallback(dataToRender)
                ) : (
                    <div className="empty-state">No extracted data available.</div>
                )}
            </div>
        </div>
    );
};

export default ResultDetails;
