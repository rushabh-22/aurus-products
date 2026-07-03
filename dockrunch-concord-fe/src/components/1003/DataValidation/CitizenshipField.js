
import { useState, useMemo, useEffect } from 'react';
import Image from 'next/image';
import check from '@/assets/circle-check.png';
import { useForm } from '@/context/1003FormContext';
import useTruncateFilename from '@/hooks/useTruncateFilename';
import { InfoIcon } from 'lucide-react';
import {
    canDeleteExtractedSource,
    getReviewActionsForSelectionOrManual,
    getReviewConflictValueOptions,
    pushUniqueReviewAction,
} from '@/utils/reviewDataConflictOptions';
import { findBorrowerForExtractedData } from '@/utils/reviewBorrowerMatching';

/* ---------------- HELPERS ---------------- */

const CITIZENSHIP_OPTIONS = [
    'U.S. Citizen',
    'Permanent Resident Alien',
    'Non-Permanent Resident Alien'
];

const CITIZENSHIP_VALUE_MAP = {
    us: 'U.S. Citizen',
    usa: 'U.S. Citizen',
    uscitizen: 'U.S. Citizen',
    permanentresident: 'Permanent Resident Alien',
    permanentresidentalien: 'Permanent Resident Alien',
    pr: 'Permanent Resident Alien',
    nonpermanentresident: 'Non-Permanent Resident Alien',
    nonpermanentresidentalien: 'Non-Permanent Resident Alien',
    npr: 'Non-Permanent Resident Alien'
};

const normalizeCitizenshipValue = (value) => {
    if (!value || typeof value !== 'string') return '';
    const trimmed = value.trim();
    if (!trimmed) return '';

    const directMatch = CITIZENSHIP_OPTIONS.find(
        option => option.toLowerCase() === trimmed.toLowerCase()
    );
    if (directMatch) return directMatch;

    const normalizedKey = trimmed.toLowerCase().replace(/[^a-z0-9]/g, '');
    return CITIZENSHIP_VALUE_MAP[normalizedKey] || '';
};

const getBorrowerInfoPage = (borrower) => {
    const info = borrower?.borrower_info || borrower?.borrowerInfo;
    if (!info || typeof info !== 'object' || Array.isArray(info)) return {};
    if (Object.prototype.hasOwnProperty.call(info, 'borrower-info')) {
        const page = info['borrower-info'];
        return page && typeof page === 'object' && !Array.isArray(page) ? page : {};
    }
    return info;
};

const addCitizenshipOption = (dedupeMap, option) => {
    const value = normalizeCitizenshipValue(option.value) || String(option.value || '').trim();
    if (!value) return;

    const dedupeKey = `${option.identity}:${value}`;
    if (!dedupeMap[dedupeKey]) {
        dedupeMap[dedupeKey] = {
            identity: option.identity,
            value,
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

/* Group Citizenship by identity using borrowersInfo */
const groupCitizenshipByIdentity = (extractedData, files, borrowersInfo, reviewSubmitData) => {
    const grouped = {};

    if (!Array.isArray(borrowersInfo)) return grouped;

    // Initialize buckets
    borrowersInfo.forEach(b => {
        if (b?.name) grouped[b.name] = [];
    });

    const dedupeMap = {};

    Object.entries(extractedData || {}).forEach(([fileId, data]) => {
        if (!data.citizenship) return;

        const borrower = findBorrowerForExtractedData(borrowersInfo, fileId, data);

        if (!borrower) return;

        addCitizenshipOption(dedupeMap, {
            identity: borrower.name,
            value: data.citizenship,
            sourceID: Number(fileId),
            source: files.find(f => f.id === Number(fileId))?.name || '',
        });
    });

    getReviewConflictValueOptions({
        reviewSubmitData,
        borrowersInfo,
        fieldNames: ['citizenship', 'Citizenship'],
        normalizeValue: (value) => normalizeCitizenshipValue(value) || String(value || '').trim(),
    }).forEach((option) => addCitizenshipOption(dedupeMap, option));

    Object.values(dedupeMap).forEach(item => {
        const primarySource = item.sources[0];

        grouped[item.identity].push({
            key: `${item.identity}:${primarySource.sourceID}:${item.value}`,
            identity: item.identity,
            value: item.value,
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

const CitizenshipField = ({ validatedBorrowers = {}, onBorrowerValidated, onSectionValidated,  activeBorrower,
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
    const groupedCitizenship = useMemo(
        () => groupCitizenshipByIdentity(extractedData, files, borrowersInfo, reviewSubmitData),
        [extractedData, files, borrowersInfo, reviewSubmitData]
    );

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

    useEffect(() => {
        if (borrowerIdentities.length > 0) {
            // setActiveTab(prev => (prev && borrowerIdentities.includes(prev)) ? prev : borrowerIdentities[0]);
            setSelections(prev => {
                const init = { ...prev };
                borrowerIdentities.forEach(b => {
                    if (!init[b]) {
                        init[b] = { selectedKey: '', selectedValue: '' };
                    }
                });
                return init;
            });
        }
    }, [borrowerIdentities]);

    useEffect(() => {
        if (!Array.isArray(borrowersInfo) || borrowersInfo.length === 0) return;
        setSelections(prev => {
            let changed = false;
            const next = { ...prev };
            borrowersInfo.forEach(borrower => {
                const name = borrower?.name?.trim();
                if (!name) return;

                const savedValue = normalizeCitizenshipValue(getBorrowerInfoPage(borrower)?.citizenship);
                if (!savedValue) return;

                const current = next[name] || { selectedKey: '', selectedValue: '' };
                if (current.selectedValue === savedValue) return;

                const extractedMatch = (groupedCitizenship[name] || []).find(item => item.value === savedValue);
                next[name] = {
                    ...current,
                    selectedValue: savedValue,
                    selectedKey: extractedMatch ? extractedMatch.key : `manual:${savedValue}`
                };
                changed = true;
            });
            return changed ? next : prev;
        });
    }, [borrowersInfo, groupedCitizenship]);

    const canValidate = activeTab && selections[activeTab]?.selectedValue;

    // Check if all borrowers with data have been validated
    // Include borrowers who have either extracted citizenship data OR have made a manual selection
    const borrowersWithData = borrowerIdentities.filter(b => 
        (groupedCitizenship[b]?.length > 0) || selections[b]?.selectedValue
    );
    const allCitizenshipValidated = borrowersWithData.length > 0 && borrowersWithData.every(b => validatedBorrowersMerged[b]);

    useEffect(() => {
        if (allCitizenshipValidated && typeof onSectionValidated === 'function') {
            onSectionValidated();
        }
    }, [allCitizenshipValidated, onSectionValidated]);

    /* Validate */
    const validateCitizenshipForBorrower = async (identity) => {
        const sel = selections[identity];
        if (!sel?.selectedValue) return false;
        const reviewActions = getReviewActionsForSelectionOrManual(
            groupedCitizenship,
            identity,
            sel.selectedKey?.startsWith('manual:') ? '' : sel.selectedKey
        );

        const borrower = borrowersInfo.find(
            b => b.name?.trim().toLowerCase() === identity.trim().toLowerCase()
        );

        if (!borrower) {
            console.warn(`Could not find borrower with identity: ${identity}`);
            return false;
        }

        const citizenshipPatch = { citizenship: sel.selectedValue };

        console.log('Updating borrower citizenship with patch:', citizenshipPatch);
        
        updateInfoData(borrower.role, citizenshipPatch);
        await saveFormData();

        // ✅ Cleanup other extracted citizenship values
        (groupedCitizenship[identity] || []).forEach(c => {
            if (c.key !== sel.selectedKey && canDeleteExtractedSource(c.sourceID)) {
                deleteExtractedData(c.sourceID, 'citizenship');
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
        borrowersWithData.every(name => selections[name]?.selectedValue) &&
        borrowersWithData.some(name => !validatedBorrowersMerged[name]);

    const validateAllSelectedCitizenship = async () => {
        const firstMissingSelection = borrowersWithData.find(
            name => !selections[name]?.selectedValue
        );

        if (firstMissingSelection) {
            if (typeof onBorrowerChange === 'function') {
                onBorrowerChange(firstMissingSelection);
            }
            return;
        }

        for (const name of borrowersWithData) {
            if (!validatedBorrowersMerged[name]) {
                await validateCitizenshipForBorrower(name);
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
                            {validatedBorrowersMerged[name] ? '1' : (groupedCitizenship[name]?.length || 0)}
                        </span>
                    </button>
                ))}
                </div>

                {/* Citizenship list */}
                <div
                    className="px-5 py-4 rounded-md space-y-2 bg-[--bg-main] "
                    style={{
                        borderTop: "1px solid var(--primary)",
                        borderLeft: "1px solid var(--primary)",
                        borderRight: "1px solid var(--primary)",
                        borderBottom: "1px solid var(--primary)"
                    }}
                >
                {/* Extracted options */}
                {(groupedCitizenship[activeTab] || []).map(c => {
                    const selected = selections[activeTab]?.selectedKey === c.key;

                    return (
                        <div
                            key={c.key}
                            className="flex gap-3 items-center border-b border-dashed pb-3"
                        >
                            <input
                                type="radio"
                                checked={selected}
                                disabled={validatedBorrowersMerged[activeTab]}
                                onChange={() => {
                                    setSelections(prev => ({
                                        ...prev,
                                        [activeTab]: {
                                            selectedKey: c.key,
                                            selectedValue: c.value
                                        }
                                    }));
                                }}
                            />

                            <div className="text-sm">{c.value}</div>

                            <div className="ml-auto text-right text-xs text-gray-600">
                                <div className="font-medium">
                                    {truncateFileName(c.source, 20)}
                                </div>
                                {/* Badge for multiple sources */}
                                {c.sourceCount > 1 && (
                                    <span className="inline-block bg-blue-100 text-blue-700 text-[10px] font-semibold px-2 py-0.5 rounded-full ml-1">
                                        +{c.sourceCount - 1} more
                                    </span>
                                )}
                            </div>
                        </div>
                    );
                })}

                {/* Manual selection options - always show but disabled when validated */}
                <div className={`pt-3 space-y-2 border-t border-dashed ${validatedBorrowersMerged[activeTab] ? 'opacity-50' : ''}`}>
                    <div className="text-xs font-semibold text-gray-600 pt-2">Or select manually:</div>
                    {CITIZENSHIP_OPTIONS.map(option => {
                        const manualKey = `manual:${option}`;
                        const selected = selections[activeTab]?.selectedKey === manualKey || selections[activeTab]?.selectedValue === option;

                        return (
                            <label key={option} className="flex items-center gap-2 text-sm">
                                <input
                                    type="radio"
                                    name={`citizenship-${activeTab}`}
                                    checked={selected}
                                    disabled={validatedBorrowersMerged[activeTab]}
                                    onChange={() => {
                                    setSelections(prev => ({
                                        ...prev,
                                        [activeTab]: {
                                            selectedKey: manualKey,
                                            selectedValue: option
                                        }
                                    }));
                                    }}
                                />
                                {option}
                            </label>
                        );
                    })}
                </div>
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
                {!allCitizenshipValidated && !validatedBorrowersMerged[activeTab] && (
                    <button
                        disabled={!canValidateAllSelected}
                        onClick={validateAllSelectedCitizenship}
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
                            Select citizenship for: <b>{activeTab}</b>
                        </div>
                    </div>
                )}
            </div>
        </div>
        {allCitizenshipValidated && (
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
                        All Citizenship Confirmed
                    </h3>
                    <p
                        className="text-xs mt-0.5"
                        style={{ color: "var(--success)" }}
                    >
                        Every borrower's citizenship has been confirmed successfully.
                    </p>
                </div>
            </div>
        )}
        </>
    );
};

export default CitizenshipField;
