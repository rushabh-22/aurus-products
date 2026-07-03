const IdentityValidationProgressPanel = ({ items }) => {
    if (!items || items.length === 0) return null;

    return (
        <div className="mb-3 rounded-xl border border-border-color bg-bg-main px-3 py-3">
            <div className="mb-2 text-sm font-semibold text-text-primary">Validation progress</div>
            <div className="space-y-2">
                {items.map((item) => {
                    const total = item.totalFiles || 0;
                    const completed = item.completedFiles || 0;
                    const isDone = item.status === 'done';
                    const statusLabel = isDone
                        ? 'Done'
                        : total === 0
                        ? 'No updates'
                        : `Validating ${completed}/${total}`;

                    return (
                        <div
                            key={item.key || item.name}
                            className="flex items-center justify-between rounded-lg border border-border-color px-3 py-2 text-sm"
                        >
                            <span className="text-text-primary">{item.name}</span>
                            <span className={isDone ? 'text-green-600' : 'text-amber-600'}>
                                {statusLabel}
                            </span>
                        </div>
                    );
                })}
            </div>
        </div>
    );
};

export default IdentityValidationProgressPanel;
