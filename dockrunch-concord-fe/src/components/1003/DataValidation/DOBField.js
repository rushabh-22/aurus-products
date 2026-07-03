
import { useState, useMemo, useEffect } from 'react';
import Image from 'next/image';
import check from '@/assets/circle-check.png';
import { useForm } from '@/context/1003FormContext';
import useTruncateFilename from '@/hooks/useTruncateFilename';
import DatePicker from 'react-datepicker';
import { InfoIcon } from 'lucide-react';
import {
    formatDateOnlyForDisplay,
    formatDateOnlyForStorage,
    parseDateOnlyForPicker,
} from '@/utils/dates';
import {
    canDeleteExtractedSource,
    getReviewActionsForSelectionOrManual,
    getReviewConflictValueOptions,
    pushUniqueReviewAction,
} from '@/utils/reviewDataConflictOptions';
import { pickFirstString } from '@/utils/formPayload';
import { findBorrowerForExtractedData } from '@/utils/reviewBorrowerMatching';

/* ---------------- HELPERS ---------------- */

const parseDateString = (value) => {
    return parseDateOnlyForPicker(value);
};

const formatISO = (date) => formatDateOnlyForStorage(date);

const DOB_FIELD_NAMES = [
    'dob',
    'dateOfBirth',
    'DateOfBirth',
    'Date of Birth',
    'DOB',
    'BirthDate',
    'Birth Date',
    'Birthdate',
];

const getDOBValue = (data = {}) => (
    pickFirstString(...DOB_FIELD_NAMES.map((fieldName) => data?.[fieldName]))
);

/* Group DOBs by identity using borrowersInfo */
const addDOBOption = (dedupeMap, option) => {
    const normalizedDob = formatDateOnlyForStorage(option.value);
    if (!normalizedDob) return;

    const dedupeKey = `${option.identity}:${normalizedDob}`;
    if (!dedupeMap[dedupeKey]) {
        dedupeMap[dedupeKey] = {
            identity: option.identity,
            value: normalizedDob,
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

const groupDOBsByIdentity = (extractedData, files, borrowersInfo, reviewSubmitData) => {
    const grouped = {};

    if (!Array.isArray(borrowersInfo)) return grouped;

    // Initialize buckets
    borrowersInfo.forEach(b => {
        if (b?.name) grouped[b.name] = [];
    });

    const dedupeMap = {};

    Object.entries(extractedData || {}).forEach(([fileId, data]) => {
        const borrower = findBorrowerForExtractedData(borrowersInfo, fileId, data);

        if (!borrower) return;

        addDOBOption(dedupeMap, {
            identity: borrower.name,
            value: getDOBValue(data),
            sourceID: Number(fileId),
            source: files.find(f => f.id === Number(fileId))?.name || '',
        });
    });

    getReviewConflictValueOptions({
        reviewSubmitData,
        borrowersInfo,
        fieldNames: DOB_FIELD_NAMES,
        normalizeValue: formatDateOnlyForStorage,
    }).forEach((option) => addDOBOption(dedupeMap, option));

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

const DOBField = ({ validatedBorrowers = {}, onBorrowerValidated, onSectionValidated , activeBorrower,
  onBorrowerChange}) => {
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

    // Merge persisted locks from parent + current-session state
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
    const groupedDOBs = useMemo(
        () => groupDOBsByIdentity(extractedData, files, borrowersInfo, reviewSubmitData),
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

    /* Init borrower tabs and any saved date selections once on mount. */
    useEffect(() => {
        if (borrowerIdentities.length > 0) {
            // setActiveTab(prev => prev || borrowerIdentities[0]);
            
            // Initialize selections - try to restore from localStorage
            const savedSelections = localStorage.getItem('dobSelections');
            const savedSelectionsParsed = savedSelections ? JSON.parse(savedSelections) : {};
            const normalizedSelections = Object.fromEntries(
                Object.entries(savedSelectionsParsed).map(([name, selection]) => [
                    name,
                    {
                        selectedKey: selection?.selectedKey || '',
                        selectedValue: formatDateOnlyForStorage(selection?.selectedValue),
                    },
                ])
            );
            
            setSelections(prev => {
                const init = { ...prev, ...normalizedSelections };
                borrowerIdentities.forEach(b => {
                    if (!init[b]) {
                        init[b] = { selectedKey: '', selectedValue: '' };
                    }
                });
                return init;
            });
        }
    }, []);

    // Save selections to localStorage whenever they change
    useEffect(() => {
        if (Object.keys(selections).length > 0) {
            localStorage.setItem('dobSelections', JSON.stringify(selections));
        }
    }, [selections]);

    useEffect(() => {
        if (!borrowerIdentities.length) return;

        setSelections(prev => {
            let changed = false;
            const next = { ...prev };

            borrowerIdentities.forEach((identity) => {
                const current = next[identity] || { selectedKey: '', selectedValue: '' };
                const normalizedSelectedValue = formatDateOnlyForStorage(current.selectedValue);
                const matchingDob = (groupedDOBs[identity] || []).find(
                    (dob) => dob.value === normalizedSelectedValue
                );
                const nextSelectedKey = matchingDob?.key || '';
                const nextSelectedValue = matchingDob?.value || normalizedSelectedValue;

                if (
                    current.selectedKey !== nextSelectedKey ||
                    current.selectedValue !== nextSelectedValue
                ) {
                    next[identity] = {
                        selectedKey: nextSelectedKey,
                        selectedValue: nextSelectedValue,
                    };
                    changed = true;
                }
            });

            return changed ? next : prev;
        });
    }, [borrowerIdentities, groupedDOBs]);

    const hasSelectionForActive = Boolean(activeTab && selections[activeTab]?.selectedValue);

    // Check if all borrowers with data have been validated
    const borrowersWithData = borrowerIdentities.filter(b => groupedDOBs[b]?.length > 0);
    const allDOBValidated = borrowersWithData.length > 0 && borrowersWithData.every(b => validatedBorrowersMerged[b]);

    // Notify parent sidebar when section becomes fully validated
    useEffect(() => {
        if (allDOBValidated && typeof onSectionValidated === 'function') {
            onSectionValidated();
        }
    }, [allDOBValidated, onSectionValidated]);

    /* ---------------- VALIDATE ---------------- */
    const validateDOBForBorrower = async (identity) => {
        const sel = selections[identity];
        const normalizedSelectedValue = formatDateOnlyForStorage(sel?.selectedValue);
        if (!normalizedSelectedValue) return false;
        const reviewActions = getReviewActionsForSelectionOrManual(groupedDOBs, identity, sel.selectedKey);

        const borrower = borrowersInfo.find(
            b => b.name?.trim().toLowerCase() === identity.trim().toLowerCase()
        );

        if (!borrower) {
            console.warn(`Could not find borrower with identity: ${identity}`);
            return false;
        }

        const dobPatch = { dob: normalizedSelectedValue };

        console.log('Updating borrower DOB with patch:', dobPatch);
        
        updateInfoData(borrower.role, dobPatch);
        await saveFormData();

        // ✅ Cleanup other extracted DOBs
        (groupedDOBs[identity] || []).forEach(d => {
            if (d.key !== sel.selectedKey && canDeleteExtractedSource(d.sourceID)) {
                DOB_FIELD_NAMES.forEach((fieldName) => {
                    deleteExtractedData(d.sourceID, fieldName);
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
        borrowersWithData.every(name => selections[name]?.selectedValue) &&
        borrowersWithData.some(name => !validatedBorrowersMerged[name]);

    const validateAllSelectedDOBs = async () => {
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
                await validateDOBForBorrower(name);
            }
        }
    };

    if (!borrowerIdentities.length) return null;

    /* ---------------- UI ---------------- */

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

<div className=' flex flex-col p-3 bg-[var(--bg-secondary)]'>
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
  background:
    activeTab === name ? "var(--primary)" : "var(--text-tertiary)",
  color:
    activeTab === name ? "var(--bg-main)" : "var(--text-secondary)"
}}
>
{validatedBorrowersMerged[name] ? "✓" : (groupedDOBs[name]?.length || 0)}
</span>

</button>
))}
</div>


{/* DOB List */}
<div
  className="px-5 py-4 rounded-md space-y-2 bg-[--bg-main] "
  style={{
    borderTop: "1px solid var(--primary)",
    borderLeft: "1px solid var(--primary)",
    borderRight: "1px solid var(--primary)",
    borderBottom: "1px solid var(--primary)"
  }}
>

{(groupedDOBs[activeTab] || [])
.filter(dob => {
  if (validatedBorrowersMerged[activeTab]) {
    return selections[activeTab]?.selectedKey === dob.key;
  }
  return true;
})
.map(dob => {

const selected = selections[activeTab]?.selectedKey === dob.key;

return (
<div
key={dob.key}
className="flex gap-3 items-center p-3 rounded-md transition-all duration-150"
// style={{
//   borderColor: selected
//     ? "var(--primary)"
//     : "var(--border-color)",
//   background: selected
//     ? "var(--primary-light)"
//     : "var(--bg-secondary)"
// }}
>

<input
type="radio"
checked={selected}
disabled={validatedBorrowersMerged[activeTab]}
onChange={() => {
setSelections(prev => ({
...prev,
[activeTab]: {
selectedKey: dob.key,
selectedValue: dob.value
}
}));
}}
className="w-4 h-4 cursor-pointer"
style={{ accentColor: "var(--primary)",
  borderColor: selected
    ? "var(--primary)"
    : "var(--border-color)",

 }}
//style={{
//   borderColor: selected
//     ? "var(--primary)"
//     : "var(--border-color)",
//   background: selected
//     ? "var(--primary-light)"
//     : "var(--bg-secondary)"
// }}
/>


<DatePicker
selected={parseDateString(
selected ? selections[activeTab].selectedValue : dob.value
)}
onChange={date =>
setSelections(prev => ({
...prev,
[activeTab]: {
...prev[activeTab],
selectedValue: formatISO(date)
}
}))
}
dateFormat="MM/dd/yyyy"
disabled={!selected || validatedBorrowersMerged[activeTab]}
maxDate={new Date()}
showYearDropdown
placeholderText={formatDateOnlyForDisplay(dob.value)}
className="px-3 py-2 rounded-lg text-sm border font-medium"
style={{
//   borderColor: selected
//     ? "var(--primary)"
//     : "transparent",
  background: selected
    ? "var(--input-bg)"
    : "transparent",
  color: selected
    ? "var(--text-primary)"
    : "var(--text-secondary)",
    borderColor: selected ? "var(--primary)" : "var(--border-color)",


                          
}}
/>


<div className="ml-auto text-right">

<div
className="text-xs font-semibold px-2.5 py-1 rounded-lg"
style={{
  background: selected
    ? "var(--bg-main)"
    : "transparent",
  border: selected
    ? "1px solid var(--border-color)"
    : "none",
  color: "var(--text-secondary)"
}}
>
{truncateFileName(dob.source, 20)}
</div>


{dob.sourceCount > 1 && !validatedBorrowersMerged[activeTab] && (
<span
className="inline-block mt-1 text-[10px] font-bold px-2 py-0.5 rounded-full"
style={{
background: "var(--info-light)",
color: "var(--info)"
}}
>
+{dob.sourceCount - 1} more
</span>
)}

</div>

</div>
);
})}

</div>
</div>


{/* Footer */}
<div
className="flex items-center gap-3 px-5 py-3 border-t"
style={{
background: "var(--bg-secondary)",
borderColor: "var(--border-color)"
}}
>

{validatedBorrowersMerged[activeTab] && (
<div
className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold"
style={{
background: "var(--success)",
color: "white"
}}
>
✓ Confirmed
</div>
)}


{!allDOBValidated && !validatedBorrowersMerged[activeTab] && (
<button
disabled={!canValidateAllSelected}
onClick={validateAllSelectedDOBs}
className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-all whitespace-nowrap"
style={{
minWidth: "140px",
justifyContent: "center",
background: canValidateAllSelected
? "var(--button-bg)"
: "var(--gray-300)",
color: canValidateAllSelected
? "var(--button-text)"
: "var(--gray-500)"
}}
>
<Image src={check} alt="validate-all" width={16} height={16} />
Confirm All
</button>
)}


{!hasSelectionForActive && !validatedBorrowersMerged[activeTab] && (
<div
className="flex items-center gap-2 text-xs font-medium"
style={{ color: "var(--warning)" }}
>
<InfoIcon className="w-4 h-4" />
Select a DOB for <strong>{activeTab}</strong>
</div>
)}

</div>

</div>


{/* All Confirmed Banner */}
{allDOBValidated && (
<div
className="flex items-center gap-4 rounded-2xl px-6 py-5 mb-6"
style={{
background: "var(--success-light)",
border: "1px solid var(--success)"
}}
>
<div
className="w-10 h-10 rounded-full flex  items-center justify-center"
style={{ background: "var(--success)" }}
>
✓
</div>

<div>
<h3
className="text-sm font-bold"
style={{ color: "var(--success)" }}
>
All Dates of Birth Confirmed
</h3>

<p
className="text-xs mt-0.5 text-primary"
style={{ color: "var(--success)" }}
>
Every borrower's date of birth has been confirmed successfully.
</p>

</div>

</div>
)}

</>
    );
};

export default DOBField;
