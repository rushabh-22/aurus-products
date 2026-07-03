import { useMemo, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faSpinner } from '@fortawesome/free-solid-svg-icons';
import { findCategory, getCategoryDocumentTypes } from '@/utils/documentWorkflow';

const DocumentCategoryAssignment = ({
    categories,
    onAssign,
    loading = false,
    compact = false,
    buttonClassName = '',
}) => {
    const [categoryName, setCategoryName] = useState('');
    const [documentType, setDocumentType] = useState('');

    const documentTypes = useMemo(
        () => getCategoryDocumentTypes(findCategory(categories, categoryName)),
        [categories, categoryName],
    );

    const handleCategoryChange = (value) => {
        setCategoryName(value);
        setDocumentType('');
    };

    const handleAssign = () => {
        if (!categoryName || loading) return;
        onAssign({
            categoryName,
            documentType: documentType || null,
        });
    };

    return (
        <div className={`flex items-center gap-2 ${compact ? 'w-full' : 'w-fit'}`}>
            <select
                onChange={(event) => handleCategoryChange(event.target.value)}
                value={categoryName}
                className="h-8 rounded-md border border-gray-300 bg-white px-2 text-sm text-[var(--text-primary)] outline-none focus:ring-2 focus:ring-[var(--primary)]"
            >
                <option value="" disabled>Select category</option>
                {(categories || [])
                    .filter((category) => category.name !== 'Other')
                    .map((category) => (
                        <option key={category.name} value={category.name}>
                            {category.name}
                        </option>
                    ))}
            </select>

            {categoryName && documentTypes.length > 0 ? (
                <select
                    onChange={(event) => setDocumentType(event.target.value)}
                    value={documentType}
                    className="h-8 min-w-[160px] rounded-md border border-gray-300 bg-white px-2 text-sm text-[var(--text-primary)] outline-none focus:ring-2 focus:ring-[var(--primary)]"
                >
                    <option value="">Auto type</option>
                    {documentTypes.map((type) => (
                        <option key={type.name} value={type.name}>
                            {type.name}
                        </option>
                    ))}
                </select>
            ) : null}

            <button
                type="button"
                className={buttonClassName || 'h-8 rounded-md bg-[var(--primary)] px-3 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50'}
                disabled={!categoryName || loading}
                onClick={handleAssign}
            >
                {loading ? <FontAwesomeIcon icon={faSpinner} spin /> : 'Save'}
            </button>
        </div>
    );
};

export default DocumentCategoryAssignment;
