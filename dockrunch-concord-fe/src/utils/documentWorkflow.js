import { API } from '@/utils/API';

export const getCategoryDocumentTypes = (category) => (
    category?.document_types || category?.documentTypes || []
);

export const findCategory = (categories, categoryName) => (
    (categories || []).find((category) => category.name === categoryName) || null
);

export const getCategoryIcon = (categories, categoryName) => (
    findCategory(categories, categoryName)?.icon || 'file-alt'
);

export const assignDocumentCategoryApi = async ({ fileId, category, documentType }) => {
    const payload = {
        file_id: fileId,
        category,
    };
    if (documentType) {
        payload.document_type = documentType;
    }
    const response = await API.post('/assign-category/', payload);
    return response.data;
};

export const buildAssignedFileUpdates = (categories, categoryName, responseData = {}) => ({
    document_type_name: responseData.document_type || responseData.documentType || '',
    document_category: [{
        name: categoryName,
        icon: getCategoryIcon(categories, categoryName),
    }],
});
