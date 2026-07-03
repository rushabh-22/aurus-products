
import { useState, useMemo, useEffect } from 'react';
import Image from 'next/image';
import check from '@/assets/circle-check.png';
import { useForm } from '@/context/1003FormContext';
import useTruncateFilename from '@/hooks/useTruncateFilename';
import useSSNParser from '@/hooks/useSSNParser';
import { InfoIcon } from 'lucide-react';
import {
    canDeleteExtractedSource,
    getReviewActionsForSelectionOrManual,
    getReviewConflictValueOptions,
    pushUniqueReviewAction,
} from '@/utils/reviewDataConflictOptions';
import { pickFirstString } from '@/utils/formPayload';
import { findBorrowerForExtractedData } from '@/utils/reviewBorrowerMatching';

/* ---------------- HELPERS ---------------- */

const parseSSN = (value) => value.replace(/\D/g, '');

const SSN_FIELD_NAMES = [
    'ssn',
    'SSN',
    'socialSecurityNumber',
    'SocialSecurityNumber',
    'Social Security Number',
    'EmployeeSSN',
    'Employee SSN',
];

const getSSNValue = (data = {}) => (
    pickFirstString(...SSN_FIELD_NAMES.map((fieldName) => data?.[fieldName]))
);

const addSSNOption = (dedupeMap, option) => {
    const parsedValue = parseSSN(String(option.value || ''));
    if (!parsedValue) return;

    const dedupeKey = `${option.identity}:${parsedValue}`;
    if (!dedupeMap[dedupeKey]) {
        dedupeMap[dedupeKey] = {
            identity: option.identity,
            value: option.value,
            parsedValue,
            sources: [],
            reviewActions: [],
        };
    }

    dedupeMap[dedupeKey].sources.push({
        sourceID: option.sourceID,
        source: option.source,
    });
    pushUniqueReviewAction(dedupeMap[dedupeKey].reviewActions, option.reviewAction);
};

/* Group SSNs by identity using borrowersInfo */
const groupSSNsByIdentity = (extractedData, files, borrowersInfo, reviewSubmitData) => {
    const grouped = {};

    if (!Array.isArray(borrowersInfo)) return grouped;

    // Initialize buckets
    borrowersInfo.forEach(b => {
        if (b?.name) grouped[b.name] = [];
    });

    const dedupeMap = {};

    Object.entries(extractedData || {}).forEach(([fileId, data]) => {
        const ssnValue = getSSNValue(data);
        if (!ssnValue) return;

        const borrower = findBorrowerForExtractedData(borrowersInfo, fileId, data);

        if (!borrower) return;

        addSSNOption(dedupeMap, {
            identity: borrower.name,
            value: ssnValue,
            sourceID: Number(fileId),
            source: files.find(f => f.id === Number(fileId))?.name || '',
        });
    });

    getReviewConflictValueOptions({
        reviewSubmitData,
        borrowersInfo,
        fieldNames: SSN_FIELD_NAMES,
        normalizeValue: (value) => parseSSN(String(value || '')),
    }).forEach((option) => addSSNOption(dedupeMap, option));

    Object.values(dedupeMap).forEach(item => {
        const primarySource = item.sources[0];

        grouped[item.identity].push({
            key: `${item.identity}:${primarySource.sourceID}:${item.parsedValue}`,
            identity: item.identity,
            value: item.value,
            parsedValue: item.parsedValue,
            sourceID: primarySource.sourceID,
            source: primarySource.source,
            allSources: item.sources,
            sourceCount: item.sources.length,
            reviewActions: item.reviewActions,
        });
    });

    return grouped;
};


/* ---------------- COMPONENT ---------------- */

const SSNField = ({ validatedBorrowers = {}, onBorrowerValidated, onSectionValidated, activeBorrower,
  onBorrowerChange }) => {
    const {
        extractedData,
        files,
        deleteExtractedData,
        saveFormData,
        borrowersInfo,
        updateInfoData,
        formData,
        resolveReviewConflict,
    } = useForm();
    const truncateFileName = useTruncateFilename();
    const { formatSSNForDisplay, getUnmaskedSSN } = useSSNParser();
    const [validatedBorrowersState, setValidatedBorrowersState] = useState({});

    const validatedBorrowersMerged = useMemo(
        () => ({ ...(validatedBorrowers || {}), ...(validatedBorrowersState || {}) }),
        [validatedBorrowers, validatedBorrowersState]
    );

    /* Borrowers: group identities by base name and dedupe */
    const identityGroups = useMemo(() => {
        if (!Array.isArray(borrowersInfo)) return [];

        return borrowersInfo.map(b => ({
            key: String(b.id),
            id: b.id,
            display: b.name,
            name: b.name,
            role: b.role
        }));
    }, [borrowersInfo]);

    const borrowerIdentities = useMemo(() => identityGroups.map(g => g.display), [identityGroups]);

    const reviewSubmitData = formData?.['review-submit'];
    const groupedSSNs = useMemo(
        () => groupSSNsByIdentity(extractedData, files, borrowersInfo, reviewSubmitData),
        [extractedData, files, borrowersInfo, reviewSubmitData]
    );

    // const [activeTab, setActiveTab] = useState('');
    let activeTab = borrowerIdentities.includes(activeBorrower)
        ? activeBorrower
        : (borrowerIdentities[0] || '');
    const [selections, setSelections] = useState({});

    useEffect(() => {
        if (
            activeTab &&
            activeBorrower !== activeTab &&
            typeof onBorrowerChange === 'function'
        ) {
            onBorrowerChange(activeTab);
        }
    }, [activeTab, activeBorrower, onBorrowerChange]);

    /* Init - only once on mount */
    useEffect(() => {
        if (borrowerIdentities.length > 0) {
            // setActiveTab(prev => prev || borrowerIdentities[0]);
            setSelections(prev => {
                const init = { ...prev };
                borrowerIdentities.forEach(b => {
                    if (!init[b]) {
                        init[b] = { selectedKey: '', selectedValue: '', parsedValue: '' };
                    }
                });
                return init;
            });
        }
    }, []);

    const canValidate = activeTab && selections[activeTab]?.parsedValue;

    // Check if all borrowers with data have been validated
    const borrowersWithData = borrowerIdentities.filter(b => groupedSSNs[b]?.length > 0);
    const allSSNValidated = borrowersWithData.length > 0 && borrowersWithData.every(b => validatedBorrowersMerged[b]);

    useEffect(() => {
        if (allSSNValidated && typeof onSectionValidated === 'function') {
            onSectionValidated();
        }
    }, [allSSNValidated, onSectionValidated]);

    /* Validate */
    const validateSSNForBorrower = async (identity) => {
        const sel = selections[identity];
        if (!sel?.parsedValue) return false;
        const reviewActions = getReviewActionsForSelectionOrManual(groupedSSNs, identity, sel.selectedKey);

        const borrower = borrowersInfo.find(
            b => b.name?.trim().toLowerCase() === identity.trim().toLowerCase()
        );

        if (!borrower) {
            console.warn(`Could not find borrower with identity: ${identity}`);
            return false;
        }

        const ssnPatch = { ssn: sel.parsedValue };

        console.log('Updating borrower SSN with patch:', ssnPatch);
        
        updateInfoData(borrower.role, ssnPatch);
        await saveFormData();

        // ✅ Cleanup other extracted SSNs
        (groupedSSNs[identity] || []).forEach(s => {
            if (s.key !== sel.selectedKey && canDeleteExtractedSource(s.sourceID)) {
                SSN_FIELD_NAMES.forEach((fieldName) => {
                    deleteExtractedData(s.sourceID, fieldName);
                });
            }
        });

        for (const action of reviewActions) {
            await resolveReviewConflict(action.reviewId, action.decision);
        }

        setValidatedBorrowersState(prev => ({
            ...prev,
            [identity]: true
        }));
        if (typeof onBorrowerValidated === 'function') {
            onBorrowerValidated(identity);
        }
        return true;
    };

    const canValidateAllSelected =
        borrowersWithData.length > 0 &&
        borrowersWithData.every(name => selections[name]?.parsedValue) &&
        borrowersWithData.some(name => !validatedBorrowersMerged[name]);

    const validateAllSelectedSSNs = async () => {
        const firstMissingSelection = borrowersWithData.find(
            name => !selections[name]?.parsedValue
        );

        if (firstMissingSelection) {
            if (typeof onBorrowerChange === 'function') {
                onBorrowerChange(firstMissingSelection);
            }
            return;
        }

        for (const name of borrowersWithData) {
            if (!validatedBorrowersMerged[name]) {
                await validateSSNForBorrower(name);
            }
        }
    };

    if (!borrowerIdentities.length) return null;

    /* UI */

    return (
        <>
        <div
            className="rounded-xl mb-6 overflow-hidden "
            style={{
                border: "1px solid var(--border-color)",
                background: "var(--bg-main)",
                boxShadow: "var(--box-shadow)"
            }}
        >

            <div className=" flex flex-col p-3 bg-[var(--bg-secondary)]">
                {/* Tabs */}
                <div
                    className="flex gap-1 px-3 pt-3 pb-0 border-b"
                    style={{
                        background: "var(--bg-secondary)",
                        borderColor: "var(--border-color)"
                    }}
                >
                {borrowerIdentities.map(name => (
                    <button
                        key={name}
                        // onClick={() => setActiveTab(name)}
                         onClick={() => onBorrowerChange(name)}
                        className="px-4 py-2.5 rounded-t-xl text-sm font-semibold transition-all duration-200 border-b-2 -mb-px"
                        style={{
                            background: activeTab === name ? "var(--bg-main)" : "transparent",
                            color: activeTab === name ? "var(--text-primary)" : "var(--text-secondary)",
                            border: activeTab === name ? "1px solid var(--primary)" : "1px solid transparent",
                            borderBottomColor: activeTab === name ? "var(--bg-main)" : "transparent",
                            boxShadow: activeTab === name ? "0 1px 0 var(--bg-main)" : "none",
                            position: activeTab === name ? "relative" : "static",
                            zIndex: activeTab === name ? 2 : "auto"
                        }}
                    >
                        {name}
                        <span
                            className="ml-2 text-xs px-2 py-0.5 rounded-full font-bold"
                            style={{
                                background: activeTab === name ? "var(--primary)" : "var(--text-tertiary)",
                                color: activeTab === name ? "var(--bg-main)" : "var(--text-secondary)"
                            }}
                        >
                            {validatedBorrowersMerged[name] ? '1' : (groupedSSNs[name]?.length || 0)}
                        </span>
                    </button>
                ))}
                </div>

                {/* SSN List */}
                <div
                    className="px-5 py-4 rounded-md space-y-2 bg-[--bg-main] "
                    style={{
                        borderTop: "1px solid var(--primary)",
                        borderLeft: "1px solid var(--primary)",
                        borderRight: "1px solid var(--primary)",
                        borderBottom: "1px solid var(--primary)"
                    }}
                >
                {(groupedSSNs[activeTab] || [])
                    .map(s => {
                    const selected = selections[activeTab]?.selectedKey === s.key;

                    return (
                        <div
                            key={s.key}
                            className="flex gap-3 items-center border-b border-dashed pb-3"
                        >
                           <div className=' flex flex-row justify-center items-center gap-2'>
                             <input
                                type="radio"
                                checked={selected}
                                disabled={validatedBorrowersMerged[activeTab]}
                                onChange={() => {
                                    setSelections(prev => ({
                                        ...prev,
                                        [activeTab]: {
                                            selectedKey: s.key,
                                            selectedValue: formatSSNForDisplay(s.parsedValue),
                                            parsedValue: s.parsedValue
                                        }
                                    }));
                                }}
                            />

                            <input
                                type="text"
                                value={
                                    selected
                                        ? formatSSNForDisplay(selections[activeTab].parsedValue)
                                        : formatSSNForDisplay(s.parsedValue)
                                }
                                disabled={!selected || validatedBorrowersMerged[activeTab]}
                                onChange={e =>
                                    setSelections(prev => ({
                                        ...prev,
                                        [activeTab]: {
                                            ...prev[activeTab],
                                            parsedValue: getUnmaskedSSN(e.target.value)
                                        }
                                    }))
                                }
                                placeholder="XXX-XX-1234"
                                maxLength={11}
                                className="px-3 py-2 rounded-lg text-sm border"
                                style={{
                                    borderColor: selected ? "var(--primary)" : "var(--border-color)",
                                    background: "transparent",
                                    color: selected ? "var(--text-primary)" : "var(--text-secondary)"
                                }}
                            />
                           </div>

                            <div className="ml-auto text-right text-sm text-gray-600">
                                <div className="font-medium">
                                    {truncateFileName(s.source, 20)}
                                </div>
                                {/* Badge for multiple sources */}
                                {s.sourceCount > 1 && !validatedBorrowersMerged[activeTab] && (
                                    <span className="inline-block bg-blue-100 text-blue-700 text-[10px] font-semibold px-2 py-0.5 rounded-full ml-1">
                                        +{s.sourceCount - 1} more
                                    </span>
                                )}
                            </div>
                        </div>
                    );
                })}
                </div>
            </div>

            {/* Validate */}
            <div
                className="flex items-center gap-3 px-5 py-3 border-t"
                style={{
                    background: "var(--bg-secondary)",
                    borderColor: "var(--border-color)"
                }}
            >
                {validatedBorrowersMerged[activeTab] ? (
                    <div
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold"
                        style={{
                            background: "var(--success)",
                            color: "white"
                        }}
                    >
                        ✓ Confirmed
                    </div>
                ) : (
                    null
                )}
                {!allSSNValidated && !validatedBorrowersMerged[activeTab] && (
                    <button
                        disabled={!canValidateAllSelected}
                        onClick={validateAllSelectedSSNs}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-all whitespace-nowrap"
                        style={{
                            minWidth: "140px",
                            justifyContent: "center",
                            background: canValidateAllSelected ? "var(--button-bg)" : "var(--gray-300)",
                            color: canValidateAllSelected ? "var(--button-text)" : "var(--gray-500)"
                        }}
                    >
                        <Image src={check} alt="validate-all" width={18} height={18} />
                        Confirm All
                    </button>
                )}

                {!canValidate && !validatedBorrowersMerged[activeTab] && (
                    <div className="relative group flex flex-row justify-start cursor-pointer gap-2 items-center w-full">
                        <InfoIcon className="w-5 h-5 text-amber-600" />
                        <div className="
                            bg-amber-50 border border-amber-200 text-xs px-3 py-2 rounded
                            opacity-0 group-hover:opacity-100 transition">
                            Select SSN for: <b>{activeTab}</b>
                        </div>
                    </div>
                )}
            </div>
        </div>
        {allSSNValidated && (
            <div
                className="flex items-center gap-4 rounded-2xl px-6 py-5 mb-6"
                style={{
                    background: "var(--success-light)",
                    border: "1px solid var(--success)"
                }}
            >
                <div
                    className="w-10 h-10 rounded-full flex items-center justify-center"
                    style={{ background: "var(--success)" }}
                >
                    ✓
                </div>
                <div>
                    <h3
                        className="text-sm font-bold"
                        style={{ color: "var(--success)" }}
                    >
                        All SSNs Confirmed
                    </h3>
                    <p
                        className="text-xs mt-0.5"
                        style={{ color: "var(--success)" }}
                    >
                        Every borrower's social security number has been confirmed successfully.
                    </p>
                </div>
            </div>
        )}
        </>
    );
};

export default SSNField;
