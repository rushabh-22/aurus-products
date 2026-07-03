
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

const normalizeSexValue = (value) => {
    if (!value || !value.toString().trim()) return null;
    const trimmed = value.toString().trim();
    const v = trimmed.toLowerCase();
    if (['m', 'male', 'man'].includes(v)) return 'M';
    if (['f', 'female', 'woman'].includes(v)) return 'F';
    return trimmed;
};

const DEFAULT_SEX_OPTIONS = [
    { key: 'default:M', value: 'M', isDefault: true },
    { key: 'default:F', value: 'F', isDefault: true }
];

const getBorrowerInfoPage = (borrower) => {
    const info = borrower?.borrower_info || borrower?.borrowerInfo;
    if (!info || typeof info !== 'object' || Array.isArray(info)) {
        return {};
    }
    return Object.prototype.hasOwnProperty.call(info, 'borrower-info')
        ? (info['borrower-info'] || {})
        : info;
};

const addSexOption = (dedupeMap, option) => {
    const value = normalizeSexValue(option.value);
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

/* Group Sex by identity using borrowersInfo */
const groupSexByIdentity = (extractedData, files, borrowersInfo, reviewSubmitData) => {
    const grouped = {};

    if (!Array.isArray(borrowersInfo)) return grouped;

    // Initialize buckets
    borrowersInfo.forEach(b => {
        if (b?.name) grouped[b.name] = [];
    });

    const dedupeMap = {};

    Object.entries(extractedData || {}).forEach(([fileId, data]) => {
        if (!data.sex) return;

        const borrower = findBorrowerForExtractedData(borrowersInfo, fileId, data);

        if (!borrower) return;

        addSexOption(dedupeMap, {
            identity: borrower.name,
            value: data.sex,
            sourceID: Number(fileId),
            source: files.find(f => f.id === Number(fileId))?.name || '',
        });
    });

    getReviewConflictValueOptions({
        reviewSubmitData,
        borrowersInfo,
        fieldNames: ['sex', 'gender', 'Gender'],
        normalizeValue: normalizeSexValue,
    }).forEach((option) => addSexOption(dedupeMap, option));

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

const SexField = ({ validatedBorrowers = {}, onBorrowerValidated, onSectionValidated, activeBorrower,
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
    const groupedSex = useMemo(
        () => groupSexByIdentity(extractedData, files, borrowersInfo, reviewSubmitData),
        [extractedData, files, borrowersInfo, reviewSubmitData]
    );

    const sexOptionsByIdentity = useMemo(() => {
        const options = {};
        const sortOrder = { M: 0, F: 1 };

        borrowerIdentities.forEach(identity => {
            const extractedOptions = groupedSex[identity] || [];
            const extractedValues = new Set(extractedOptions.map(s => s.value));
            const defaultOptions = DEFAULT_SEX_OPTIONS.filter(
                opt => !extractedValues.has(opt.value)
            );
            options[identity] = [...defaultOptions, ...extractedOptions].sort((left, right) => {
                const leftRank = Object.prototype.hasOwnProperty.call(sortOrder, left.value) ? sortOrder[left.value] : 99;
                const rightRank = Object.prototype.hasOwnProperty.call(sortOrder, right.value) ? sortOrder[right.value] : 99;

                if (leftRank !== rightRank) {
                    return leftRank - rightRank;
                }

                if (left.isDefault !== right.isDefault) {
                    return left.isDefault ? -1 : 1;
                }

                return String(left.value).localeCompare(String(right.value));
            });
        });
        return options;
    }, [borrowerIdentities, groupedSex]);

    // const [activeTab, setActiveTab] = useState('');
//     const {
//   activeBorrower,
//   onBorrowerChange
// } = props;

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

    /* Initialize selection from saved borrower value or first extracted source */
    useEffect(() => {
        if (borrowerIdentities.length > 0) {
            setSelections(prev => {
                const next = { ...prev };

                borrowerIdentities.forEach(identity => {
                    const current = next[identity];
                    if (current?.selectedKey || current?.selectedValue || current?.textValue?.trim()) {
                        return;
                    }

                    const borrower = borrowersInfo.find(
                        b => b.name?.trim().toLowerCase() === identity.trim().toLowerCase()
                    );
                    const savedSex = normalizeSexValue(getBorrowerInfoPage(borrower)?.sex);
                    const extractedOptions = groupedSex[identity] || [];

                    const matchingSavedOption = savedSex
                        ? (sexOptionsByIdentity[identity] || []).find(option => option.value === savedSex)
                        : null;

                    if (matchingSavedOption) {
                        next[identity] = {
                            selectedKey: matchingSavedOption.key,
                            selectedValue: matchingSavedOption.value,
                            textValue: ''
                        };
                        return;
                    }

                    if (savedSex) {
                        next[identity] = {
                            selectedKey: '',
                            selectedValue: '',
                            textValue: savedSex
                        };
                        return;
                    }

                    if (extractedOptions.length > 0) {
                        next[identity] = {
                            selectedKey: extractedOptions[0].key,
                            selectedValue: extractedOptions[0].value,
                            textValue: ''
                        };
                        return;
                    }

                    next[identity] = { selectedKey: '', selectedValue: '', textValue: '' };
                });
                return next;
            });
        }
    }, [borrowerIdentities, borrowersInfo, groupedSex, sexOptionsByIdentity]);

    const canValidate = activeTab && (selections[activeTab]?.selectedValue || selections[activeTab]?.textValue?.trim());

    // Include borrowers with extracted options OR manual typed value.
    const borrowersWithData = borrowerIdentities.filter(name => {
        const hasExtracted = (groupedSex[name]?.length || 0) > 0;
        const sel = selections[name];
        const hasManualSelection = Boolean(sel?.selectedValue || sel?.textValue?.trim());
        return hasExtracted || hasManualSelection;
    });
    const allSexValidated = borrowersWithData.length > 0 && borrowersWithData.every(b => validatedBorrowersMerged[b]);

    useEffect(() => {
        if (allSexValidated && typeof onSectionValidated === 'function') {
            onSectionValidated();
        }
    }, [allSexValidated, onSectionValidated]);


    const getBorrowerSexDisplay = (identity) => {
  const borrower = borrowersInfo.find(
    b => b.name?.trim().toLowerCase() === identity.trim().toLowerCase()
  );

  const sex = getBorrowerInfoPage(borrower)?.sex;
  const normalized = normalizeSexValue(sex);

  if (!normalized) return null;

  return normalized === 'M'
    ? 'Male'
    : normalized === 'F'
    ? 'Female'
    : normalized;
};

    /* Validate */
    const validateSexForBorrower = async (identity) => {
        const sel = selections[identity];
        const finalSex = sel?.selectedValue || sel?.textValue?.trim();
        if (!finalSex) return false;
        const reviewActions = getReviewActionsForSelectionOrManual(groupedSex, identity, sel.selectedKey);

        const borrower = borrowersInfo.find(
            b => b.name?.trim().toLowerCase() === identity.trim().toLowerCase()
        );

        if (!borrower) {
            return false;
        }


        const sexPatch = { sex: finalSex};
        
        // ✅ Debounced updater using borrower.role
        updateInfoData(borrower.role, sexPatch);
        await saveFormData();

        // ✅ Cleanup other extracted sex values
        (groupedSex[identity] || []).forEach(s => {
            if (s.key !== sel.selectedKey && canDeleteExtractedSource(s.sourceID)) {
                deleteExtractedData(s.sourceID, 'sex');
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
        borrowersWithData.every(name => {
            const sel = selections[name];
            return Boolean(sel?.selectedValue || sel?.textValue?.trim());
        }) &&
        borrowersWithData.some(name => !validatedBorrowersMerged[name]);

    const validateAllSelectedSex = async () => {
        const firstMissingSelection = borrowersWithData.find(name => {
            const sel = selections[name];
            return !(sel?.selectedValue || sel?.textValue?.trim());
        });

        if (firstMissingSelection) {
            if (typeof onBorrowerChange === 'function') {
                onBorrowerChange(firstMissingSelection);
            }
            return;
        }

        for (const name of borrowersWithData) {
            if (!validatedBorrowersMerged[name]) {
                await validateSexForBorrower(name);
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
                            {validatedBorrowersMerged[name] ? '1' : (groupedSex[name]?.length || 0)}
                        </span>
                    </button>
                ))}
                </div>

                {/* Sex list */}
                <div
                    className="px-5 py-4 rounded-md space-y-2 bg-[--bg-main] "
                    style={{
                        borderTop: "1px solid var(--primary)",
                        borderLeft: "1px solid var(--primary)",
                        borderRight: "1px solid var(--primary)",
                        borderBottom: "1px solid var(--primary)"
                    }}
                >
{validatedBorrowersMerged[activeTab] ? (
  <textarea readOnly className="border rounded-md text-sm resize-none"
      placeholder="None of these; I will fill it myself." value={getBorrowerSexDisplay(activeTab) || ''} />
) : (
  <>
    {(sexOptionsByIdentity[activeTab] || []).map(s => {
      const selected = selections[activeTab]?.selectedKey === s.key;

      return (
        <div key={s.key} className="flex gap-3 items-center border-b border-dashed pb-3">
          <input
            type="radio"
            checked={selected}
            onChange={() => {
              setSelections(prev => ({
                ...prev,
                [activeTab]: {
                  selectedKey: s.key,
                  selectedValue: s.value,
                  textValue: ''
                }
              }));
            }}
          />

          <div 
          className="px-3 py-2 rounded-lg text-sm border"
                                style={{
                                    borderColor: selected ? "var(--primary)" : "var(--border-color)",
                                    background: "transparent",
                                    color: selected ? "var(--text-primary)" : "var(--text-secondary)"
                                }}
          >
            {s.value === 'M' ? 'Male' : s.value === 'F' ? 'Female' : s.value}
          </div>

           <div className="ml-auto text-right text-sm text-gray-600">
                                {!s.isDefault && (
                                    <>
                                <div className="font-medium">
                                    {truncateFileName(s.source, 20)}
                                </div>
                                {/* Badge for multiple sources */}
                                {s.sourceCount > 1 && !validatedBorrowersMerged[activeTab] && (
                                    <span className="inline-block bg-blue-100 text-blue-700 text-[10px] font-semibold px-2 py-0.5 rounded-full ml-1">
                                        +{s.sourceCount - 1} more
                                    </span>
                                )}
                                    </>
                                )}
                            </div>
        </div>
      );
    })}

    {/* Manual entry */}
    <div className="space-y-2">
      <textarea
        value={selections[activeTab]?.textValue || ''}
        onChange={e =>
          setSelections(prev => ({
            ...prev,
            [activeTab]: {
              selectedKey: '',
              selectedValue: '',
              textValue: e.target.value
            }
          }))
        }
        className="border rounded-md text-sm resize-none w-full"
        placeholder="None of these; I will fill it myself."
      />
      <div className="flex justify-end">
        <button
          type="button"
          disabled={!selections[activeTab]?.textValue?.trim()}
          className={`text-xs px-2.5 py-1 rounded border ${
            selections[activeTab]?.textValue?.trim()
              ? 'bg-blue-600 text-white border-blue-600'
              : 'bg-gray-100 text-gray-400 border-gray-300 cursor-not-allowed'
          }`}
        >
          Confirmed
        </button>
      </div>
    </div>
  </>
)}


                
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
                {!allSexValidated && !validatedBorrowersMerged[activeTab] && (
                    <button
                        disabled={!canValidateAllSelected}
                        onClick={validateAllSelectedSex}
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
                            Select sex for: <b>{activeTab}</b>
                        </div>
                    </div>
                )}
            </div>
        </div>
        {allSexValidated && (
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
                        All Sex/Gender Confirmed
                    </h3>
                    <p
                        className="text-xs mt-0.5"
                        style={{ color: "var(--success)" }}
                    >
                        Every borrower's sex/gender has been confirmed successfully.
                    </p>
                </div>
            </div>
        )}
        </>
    );
};

export default SexField;
