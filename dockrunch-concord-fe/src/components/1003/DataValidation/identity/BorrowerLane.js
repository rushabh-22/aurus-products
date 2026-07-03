import { AlertTriangle } from 'lucide-react';
import { getIdentityUiKey } from '@/utils/identityAssignment';

const BorrowerLane = ({
    title,
    role,
    identities,
    handleDrop,
    handleDragOver,
    removeIdentityFromRole,
    onRemove,
    error = false,
    errorMessage = '',
    isDragging = false,
}) => (
    <div
        onDragOver={handleDragOver}
        onDrop={(event) => handleDrop(event, role)}
        className={`
            w-full
            min-h-[132px]
            shrink-0
            rounded-lg
            border
            ${error ? 'border-red-500 bg-red-50/30' : isDragging ? 'border-bg-newS bg-bg-main shadow-sm' : 'border-border-color bg-bg-page'}
            flex flex-col
            overflow-hidden
            transition-colors duration-200
        `}
    >
        <div className="px-3 py-2.5 border-b border-border-color bg-white/70 flex items-center justify-between shrink-0">
            <h3 className="text-sm font-semibold text-text-primary">{title}</h3>
            {onRemove ? (
                <button
                    type="button"
                    onClick={onRemove}
                    className="w-7 h-7 rounded-md flex items-center justify-center hover:bg-red-50 hover:text-red-500 text-slate-400 transition"
                >
                    x
                </button>
            ) : null}
        </div>

        <div className="p-3 flex-1 space-y-2">
            {identities.length === 0 ? (
                <div
                    className={`
                        min-h-[70px]
                        rounded-lg
                        border border-dashed
                        ${isDragging ? 'border-bg-newS bg-white text-text-primary' : 'border-slate-200 bg-white/70 text-slate-400'}
                        flex items-center justify-center
                        px-3
                        text-sm font-medium
                        text-center
                        transition-colors duration-200
                    `}
                >
                    Drop here
                </div>
            ) : (
                identities.map((identity, index) => (
                    <div
                        key={getIdentityUiKey(identity) || index}
                        className="bg-white border border-border-color rounded-lg px-3 py-2 flex items-center justify-between gap-2 shadow-sm"
                    >
                        <span
                            className="min-w-0 flex-1 whitespace-normal break-words text-sm font-medium leading-5 text-text-primary"
                            title={identity.name}
                        >
                            {identity.name}
                        </span>
                        <button
                            type="button"
                            onClick={() => removeIdentityFromRole(identity)}
                            className="h-7 w-7 shrink-0 rounded-md text-slate-400 hover:bg-red-50 hover:text-red-500 transition"
                        >
                            x
                        </button>
                    </div>
                ))
            )}
        </div>

        {error ? (
            <div className="mx-3 mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-red-800 shadow-sm">
                <div className="flex items-start gap-2">
                    <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-red-100 text-red-600">
                        <AlertTriangle className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                        <div className="text-sm font-semibold text-red-900">Primary borrower ID required</div>
                        <div className="mt-0.5 text-xs leading-5 text-red-700">{errorMessage}</div>
                        <div className="mt-1 text-[11px] font-medium uppercase tracking-wide text-red-600">
                            Driver&apos;s License / Passport / Social Security card
                        </div>
                    </div>
                </div>
            </div>
        ) : null}
    </div>
);

export default BorrowerLane;
