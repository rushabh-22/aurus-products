import { useState, useMemo, useEffect } from 'react';
import Image from 'next/image';
import check from '@/assets/circle-check.png';
import { useForm } from '@/context/1003FormContext';
import useTruncateFilename from '@/hooks/useTruncateFilename';
import useAddressParser from '@/hooks/useAddressParser';
import { Info, InfoIcon } from 'lucide-react';
import {
  getAddressReviewActionsForSelection,
  groupAddressesByIdentity,
} from '@/utils/addressReviewOptions';


/* ---------------- COMPONENT ---------------- */

const AddressField = ({ validatedBorrowers = {}, onBorrowerValidated, onSectionValidated,  activeBorrower,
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
    const { parseAddressStringAsync, formatAddressForDisplay } = useAddressParser();
    const [validatedBorrowersState, setValidatedBorrowersState] = useState({});

    const validatedBorrowersMerged = useMemo(
        () => ({ ...(validatedBorrowers || {}), ...(validatedBorrowersState || {}) }),
        [validatedBorrowers, validatedBorrowersState]
    );

    /* Borrowers: group identities by base name and dedupe */
   const identityGroups = useMemo(() => {
  if (!Array.isArray(borrowersInfo)) return [];

  return borrowersInfo.map(b => ({
    key: String(b.id),          // stable key
    id: b.id,
    display: b.name,            // tab label
    name: b.name,
    role: b.role
  }));
}, [borrowersInfo]);


    const borrowerIdentities = useMemo(() => identityGroups.map(g => g.display), [identityGroups]);

    const reviewSubmitData = formData?.['review-submit'];
    const groupedAddresses = useMemo(
  () => groupAddressesByIdentity(extractedData, files, borrowersInfo, reviewSubmitData),
  [extractedData, files, borrowersInfo, reviewSubmitData]
);


    // const [activeTab, setActiveTab] = useState('');
    let activeTab = borrowerIdentities.includes(activeBorrower)
        ? activeBorrower
        : (borrowerIdentities[0] || '');
    const [selections, setSelections] = useState({});
    const [manualAddresses, setManualAddresses] = useState({});

    useEffect(() => {
        if (
            activeTab &&
            activeBorrower !== activeTab &&
            typeof onBorrowerChange === 'function'
        ) {
            onBorrowerChange(activeTab);
        }
    }, [activeTab, activeBorrower, onBorrowerChange]);


    // Initialize active tab and selections only once on mount
    useEffect(() => {
        if (borrowerIdentities.length > 0) {
            // setActiveTab(prev => prev || borrowerIdentities[0]);
            
            setSelections(prev => {
                const init = { ...prev };
                borrowerIdentities.forEach(name => {
                    if (!init[name]) {
                        init[name] = { selectedKey: '', selectedValue: '' };
                    }
                });
                return init;
            });
        }
    }, []);

    const canValidate = activeTab && selections[activeTab]?.selectedValue;

    // Include borrowers with extracted options OR manual typed address.
    const borrowersWithData = borrowerIdentities.filter(name => {
        const hasExtracted = (groupedAddresses[name]?.length || 0) > 0;
        const hasManualSelection = Boolean(selections[name]?.selectedValue?.trim());
        return hasExtracted || hasManualSelection;
    });
    const allAddressesValidated = borrowersWithData.length > 0 && borrowersWithData.every(name => validatedBorrowersMerged[name]);

    useEffect(() => {
        if (allAddressesValidated && typeof onSectionValidated === 'function') {
            onSectionValidated();
        }
    }, [allAddressesValidated, onSectionValidated]);
    /* Validate All */

const validateAddressForBorrower = async (identity) => {
  const sel = selections[identity];
  if (!sel || !sel.selectedValue || !sel.selectedValue.trim()) return false;
  const reviewActions = getAddressReviewActionsForSelection(
    groupedAddresses,
    identity,
    sel.selectedKey
  );

  const borrower = borrowersInfo.find(
    b => b.name?.trim().toLowerCase() === identity.trim().toLowerCase()
  );

  if (!borrower) {
    console.warn(`Could not find borrower with identity: ${identity}`);
    return false;
  }

  // ✅ sel.selectedValue is the FULL RAW ADDRESS
  const addressPatch = await parseAddressStringAsync(sel.selectedValue);

updateInfoData(borrower.role, addressPatch);
  await saveFormData();

if (sel.selectedKey !== 'MANUAL') {
  (groupedAddresses[identity] || []).forEach(addr => {
    if (addr.key !== sel.selectedKey && Number.isFinite(Number(addr.sourceID))) {
      deleteExtractedData(addr.sourceID, addr.fieldName);
    }
  });
}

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
  borrowersWithData.every(name => selections[name]?.selectedValue?.trim()) &&
  borrowersWithData.some(name => !validatedBorrowersMerged[name]);

const validateAllSelectedAddresses = async () => {
  const firstMissingSelection = borrowersWithData.find(
    name => !selections[name]?.selectedValue?.trim()
  );

  if (firstMissingSelection) {
    if (typeof onBorrowerChange === 'function') {
      onBorrowerChange(firstMissingSelection);
    }
    return;
  }

  for (const name of borrowersWithData) {
    if (!validatedBorrowersMerged[name]) {
      await validateAddressForBorrower(name);
    }
  }
};


    if (!borrowerIdentities.length) return null;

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

            {/* Header */}
            {/* <div className="px-4 py-3  border-gray-200 text-md font-semibold">
                Addresses
            </div> */}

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
                        className="flex items-center whitespace-nowrap gap-2 px-4 py-2.5 rounded-t-xl text-sm font-semibold transition-all duration-200 border-b-2 -mb-px"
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
                            className="text-[10px] px-2 py-0.5 rounded-full font-bold"
                            style={{
                                background: activeTab === name ? "var(--primary)" : "var(--text-tertiary)",
                                color: activeTab === name ? "var(--bg-main)" : "var(--text-secondary)"
                            }}
                        >
                            {validatedBorrowersMerged[name] ? '1' : (groupedAddresses[name]?.length || 0)}
                        </span>
                    </button>
                ))}
                </div>

                {/* Address List */}
                <div
                    className="relative px-5 py-4 rounded-md space-y-2 bg-[--bg-main] "
                    style={{
                        borderTop: "1px solid var(--primary)",
                        borderLeft: "1px solid var(--primary)",
                        borderRight: "1px solid var(--primary)",
                        borderBottom: "1px solid var(--primary)"
                    }}
                >
                {manualAddresses[activeTab] && (
  <div className=' absolute flex flex-row text-sm items-center gap-1 top-1 left-3'><Info className="w-3.5 h-3.5 text-primary" />Clear the manual address to enable options</div>
)}
                {(groupedAddresses[activeTab] || [])
                    .map(addr => {
                    const selected = selections[activeTab]?.selectedKey === addr.key;

                    return (
                        <div
                            key={addr.key}
                            className="flex items-start h-full gap-3 p-3 border-b border-dashed border-gray-200 last:border-b-0"
                        >
                            <div className="flex relative flex-row justify-center items-center gap-2 w-[70%]">
                                <input
                                    type="radio"
                                    className="mt-1"
                                    checked={selected}
                                    disabled={validatedBorrowersMerged[activeTab] || manualAddresses[activeTab]}
                                    onChange={() => {
                                    setSelections(prev => ({
                                        ...prev,
                                        [activeTab]: {
                                            selectedKey: addr.key,
                                            selectedValue: addr.value
                                        }
                                    }));
                                    }}
                                />
                               

                                <textarea
                                 rows={1}
                                    className="w-full min-h-[64px] max-h-[100px] whitespace-nowrap rounded-lg px-3 py-2 text-sm resize-y transition border"
                                    style={{
                                        borderColor: selected ? "var(--primary)" : "var(--border-color)",
                                        background: "transparent",
                                        color: selected ? "var(--text-primary)" : "var(--text-secondary)"
                                    }}
                                    disabled={validatedBorrowersMerged[activeTab] || manualAddresses[activeTab]}
                                    
                                    value={formatAddressForDisplay(
                                        selected ? selections[activeTab].selectedValue : addr.value
                                    )}
                                    onChange={e =>
                                        setSelections(prev => ({
                                            ...prev,
                                            [activeTab]: {
                                                ...prev[activeTab],
                                                selectedValue: e.target.value
                                            }
                                        }))
                                    }
                                />

                                
                            </div>

                            <div className="w-[30%] text-right flex flex-col justify-center h-full">
                                <div className="text-gray-500">
                                    <div className="font-medium text-gray-700 text-sm">
                                        {truncateFileName(addr.source, 20)}
                                    </div>
                                    <div className='text-[11px]'>{addr.fieldName}</div>
                                </div>
                                
                                {/* Badge for multiple sources */}
                                {addr.sourceCount > 1 && !validatedBorrowersMerged[activeTab] && (
                                    <div className="relative group mt-2">
                                        <span className="inline-block bg-blue-100 text-blue-700 text-[10px] font-semibold px-2 py-0.5 rounded-full cursor-help">
                                            +{addr.sourceCount - 1} more
                                        </span>
                                        <div
                                            className="
                                                absolute right-0 -top-2 translate-y-[-100%]
                                                z-50 w-max max-w-xs flex flex-col justify-start items-start
                                                opacity-0 scale-95 pointer-events-none
                                                group-hover:opacity-100 group-hover:scale-100 group-hover:pointer-events-auto
                                                transition-all duration-200 ease-out
                                                bg-gray-800 text-white text-xs
                                                px-3 py-2 rounded-lg shadow-lg
                                                whitespace-normal 
                                            "
                                        >
                                            <div className="font-semibold mb-1">This address found in:</div>
                                            <ul className="space-y-1 ">
                                                {addr.allSources.map((src, idx) => (
                                                    <li key={idx} className="text-gray-200 ">
                                                        • {src.source}
                                                    </li>
                                                ))}
                                            </ul>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    );
                })}
                <div
                            className="flex items-start h-full gap-3 p-3 border-b border-dashed border-gray-200 last:border-b-0"
                        >
                            <div className="flex flex-row justify-between items-center gap-2 w-full">

                                
                                <div className=' w-[70%]'>
                                    <textarea
                                    className="w-full min-h-[64px] max-h-[100px] whitespace-nowrap rounded-lg px-3 py-2 text-sm resize-y transition border"
                                    style={{
                                        borderColor: "var(--primary)",
                                        background: "var(--input-bg)",
                                        color: "var(--text-primary)"
                                    }}
                                    // disabled={validatedBorrowersMerged[activeTab]}
                                    placeholder='None of these; I will fill it myself.'
                                    value={selections[activeTab]?.selectedKey === 'MANUAL'
                                      ? (selections[activeTab]?.selectedValue || '')
                                      : ''
                                    }
                                    
// onChange={(e) => {
//       const value = e.target.value;

//   setSelections(prev => ({
//     ...prev,
//     [activeTab]: {
//         ...prev[activeTab],
//         selectedValue: value
//     }
//   }));

//   setManualAddress(value.trim().length > 0);
// }}
onChange={(e) => {
  const value = e.target.value;

  setSelections(prev => ({
    ...prev,
    [activeTab]: {
      selectedKey: 'MANUAL',
      selectedValue: value
    }
  }));

  setManualAddresses(prev => ({
    ...prev,
    [activeTab]: value.trim().length > 0
  }));
}}



                                />
                                <div className="flex justify-end mt-2">
                                  <button
                                    type="button"
                                    disabled={!selections[activeTab]?.selectedValue?.trim() || selections[activeTab]?.selectedKey !== 'MANUAL'}
                                    className="text-xs px-2.5 py-1 rounded border"
                                    style={{
                                      background:
                                        selections[activeTab]?.selectedValue?.trim() && selections[activeTab]?.selectedKey === 'MANUAL'
                                          ? "var(--button-bg)"
                                          : "var(--gray-100)",
                                      color:
                                        selections[activeTab]?.selectedValue?.trim() && selections[activeTab]?.selectedKey === 'MANUAL'
                                          ? "var(--button-text)"
                                          : "var(--gray-400)",
                                      borderColor:
                                        selections[activeTab]?.selectedValue?.trim() && selections[activeTab]?.selectedKey === 'MANUAL'
                                          ? "var(--button-bg)"
                                          : "var(--gray-300)"
                                    }}
                                  >
                                    Confirmed
                                  </button>
                                </div>
                                </div>

                                <div className="text-gray-500 w-[30%] text-right">
                                    <div className="font-medium text-gray-700 whitespace-nowrap text-[13px]">
                                        Manual Entry
                                    </div>
                                    {/* <div className='text-[11px]'>{addr.fieldName}</div> */}
                                </div>
                            </div>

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
                null)}
                {!allAddressesValidated && !validatedBorrowersMerged[activeTab] && (
                    <button
                        onClick={validateAllSelectedAddresses}
                        disabled={!canValidateAllSelected}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-all whitespace-nowrap"
                        style={{
                            minWidth: "140px",
                            justifyContent: "center",
                            background: canValidateAllSelected ? "var(--button-bg)" : "var(--gray-300)",
                            color: canValidateAllSelected ? "var(--button-text)" : "var(--gray-500)"
                        }}
                    >
                        <Image src={check} alt="validate-all" width={20} height={20} />
                        Confirm All
                    </button>
                )}

                

               {!canValidate && !validatedBorrowersMerged[activeTab] && (
    <div className="relative inline-flex justify-start items-center group">
        {/* Info icon */}
        <InfoIcon className="w-6 h-6 text-amber-600 cursor-pointer" />

        <div
            className="
                absolute left-[105%]
                z-50 w-max max-w-lg
                opacity-0 scale-95 pointer-events-none
                group-hover:opacity-100 group-hover:scale-100 group-hover:pointer-events-auto
                transition-all duration-200 ease-out
                bg-amber-50 text-amber-800 text-xs
                border border-amber-200
                px-3 py-2 rounded-lg shadow-lg 
            "
        >
            Please select an address for <strong>{activeTab}</strong> to validate.
        </div>
    </div>
)}

            </div>
        </div>
        {allAddressesValidated && (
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
                        All Addresses Confirmed
                    </h3>
                    <p
                        className="text-xs mt-0.5"
                        style={{ color: "var(--success)" }}
                    >
                        Every borrower's address has been confirmed successfully.
                    </p>
                </div>
            </div>
        )}
        </>
    );
};

export default AddressField;
