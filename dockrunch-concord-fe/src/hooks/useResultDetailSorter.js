export default function useResultDetailSorter() {
    const sortEntriesByImportance = (entries, schema) => {

        // If schema is not available or empty, return original entries
        if (!schema || !Array.isArray(schema) || schema.length === 0) {
            return entries;
        }

        // Create a map of field names to their index in the schema for fast lookup
        const schemaMap = {};
        schema.forEach((field, index) => {
            if (field && field.name) {
                schemaMap[field.name] = {
                    index,
                    required: field.required === true,
                    type: field.type,
                    itemSchema: field.item_schema || field.itemSchema
                };
            }
        });

        // If schema map is empty, return original entries
        if (Object.keys(schemaMap).length === 0) {
            return entries;
        }

        // Sort the entries based on schema order
        return [...entries].sort((a, b) => {
            const keyA = a[0];
            const keyB = b[0];

            const schemaA = schemaMap[keyA];
            const schemaB = schemaMap[keyB];

            // If both keys are in the schema, sort by schema order
            if (schemaA && schemaB) {
                return schemaA.index - schemaB.index;
            }

            // Second priority: keys in schema come before keys not in schema
            if (schemaA) return -1;
            if (schemaB) return 1;

            // If neither is in schema, maintain original order or sort alphabetically as fallback
            return 0;
            // return keyA.localeCompare(keyB);
        });
    }

    function getNestedSchema(key, schema) {
        if (!schema || !Array.isArray(schema)) return [];

        const field = schema.find(f => f.name === key);
        if (!field) return [];

        // Handle list type with item_schema
        if (field.type === 'list' && field.item_schema) {
            if (field.item_schema.type === 'object' && field.item_schema.fields) {
                return field.item_schema.fields;
            }
        }

        // Handle nested objects
        if (field.type === 'object' && field.fields) {
            return field.fields;
        }

        return [];
    }

    function sortObjectBySchema(obj, schema) {
        if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
            return obj;
        }

        // Sort the top level entries
        const sortedEntries = sortEntriesByImportance(Object.entries(obj), schema);

        // Create a new object with sorted entries and recursively sorted nested objects
        return sortedEntries.reduce((result, [key, value]) => {
            if (typeof value === 'object' && value !== null) {
                if (Array.isArray(value)) {
                    // Handle arrays
                    const nestedSchema = getNestedSchema(key, schema);
                    if (nestedSchema.length > 0) {
                        // Sort each object in the array if they are objects
                        result[key] = value.map(item =>
                            typeof item === 'object' && item !== null && !Array.isArray(item)
                                ? sortObjectBySchema(item, nestedSchema)
                                : item
                        );
                    } else {
                        result[key] = value;
                    }
                } else {
                    // Handle nested objects
                    const nestedSchema = getNestedSchema(key, schema);
                    result[key] = nestedSchema.length > 0
                        ? sortObjectBySchema(value, nestedSchema)
                        : value;
                }
            } else {
                // Handle primitive values
                result[key] = value;
            }
            return result;
        }, {});
    }
    return sortObjectBySchema
}