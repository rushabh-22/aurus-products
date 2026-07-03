export default function useTruncateFilename() {
    const truncateFileName = (fileName, maxLength = 16) => {
        if (!fileName) return '';

        // Split the filename into name and extension
        const lastDotIndex = fileName.lastIndexOf('.');

        // If there's no extension, just truncate the name
        if (lastDotIndex === -1) {
            return fileName.length > maxLength ? fileName.substring(0, maxLength) + '.. ' : fileName;
        }

        const name = fileName.substring(0, lastDotIndex);
        const extension = fileName.substring(lastDotIndex); // Includes the dot

        // Truncate the name if it's longer than maxLength + 4 characters
        if (name.length > maxLength + 4) {
            return name.substring(0, maxLength) + '.. ' + extension;
        }

        // Return the original filename if it doesn't need truncation
        return fileName;
    }
    return truncateFileName;
}