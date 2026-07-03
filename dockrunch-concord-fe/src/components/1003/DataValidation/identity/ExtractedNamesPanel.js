import { GripVertical } from 'lucide-react';
import { getIdentityUiKey } from '@/utils/identityAssignment';

const ExtractedNamesPanel = ({
    unknownIdentities,
    selectedIdentities,
    onDelete,
    onCheckboxChange,
    onDragStart,
    onDragEnd,
}) => (
    <div className="w-[280px] shrink-0 border-r border-border-color bg-bg-page flex flex-col min-h-0">
        <div className="px-3 py-2.5 border-b border-border-color flex items-center justify-between gap-2 shrink-0">
            <div className="min-w-0">
                <h3 className="truncate text-sm font-semibold text-text-primary">
                    Extracted Names
                </h3>
                <p className="mt-0.5 text-xs text-text-secondary">
                    {unknownIdentities.length} unassigned
                </p>
            </div>

            <button
                type="button"
                onClick={onDelete}
                disabled={selectedIdentities.size === 0}
                className="shrink-0 px-2.5 py-1.5 rounded-md bg-danger-light text-danger text-xs font-medium hover:bg-danger-light transition-all duration-200 disabled:opacity-40"
            >
                Delete
            </button>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-2">
            {unknownIdentities.map((item, index) => {
                const identityKey = getIdentityUiKey(item);
                const sourceCount = Array.isArray(item.sourceFileIds) ? item.sourceFileIds.length : 0;

                return (
                    <div
                        key={identityKey || index}
                        draggable
                        onDragStart={(event) => onDragStart(event, item)}
                        onDragEnd={onDragEnd}
                        className={`
                            group
                            rounded-lg
                            border
                            bg-white
                            px-3 py-2.5
                            flex items-center justify-between gap-2
                            cursor-grab
                            transition-all duration-200
                            hover:border-bg-newS
                            hover:shadow-md
                            hover:-translate-y-0.5
                            active:cursor-grabbing
                            ${selectedIdentities.has(identityKey) ? 'border-bg-newS bg-blue-50' : 'border-border-color'}
                        `}
                    >
                        <div className="flex min-w-0 flex-1 items-center gap-2.5">
                            <div className="flex h-8 w-5 shrink-0 items-center justify-center text-slate-400 transition-all duration-200 group-hover:text-bg-newS">
                                <GripVertical className="h-4 w-4" />
                            </div>

                            <input
                                type="checkbox"
                                checked={selectedIdentities.has(identityKey)}
                                onChange={(event) => onCheckboxChange(item, event.target.checked)}
                                className="h-4 w-4 shrink-0 rounded border-border-color"
                            />

                            <div className="min-w-0 flex-1">
                                <div
                                    className="whitespace-normal break-words text-sm font-semibold leading-5 text-text-primary"
                                    title={item.name}
                                >
                                    {item.name}
                                </div>
                                {sourceCount > 1 ? (
                                    <div className="mt-0.5 text-[11px] font-medium text-text-secondary">
                                        {sourceCount} documents
                                    </div>
                                ) : null}
                            </div>
                        </div>
                    </div>
                );
            })}
        </div>
    </div>
);

export default ExtractedNamesPanel;
