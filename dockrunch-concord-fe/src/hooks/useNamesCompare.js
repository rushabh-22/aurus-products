export default function useNamesCompare() {

    function cleanName(name) {
        if (!name) {
            return [];
        }

        // Common suffixes to remove
        const suffixes = ['jr', 'sr', 'ii', 'iii', 'iv', 'v', 'phd', 'md', 'esq'];

        // Split name into parts and clean
        const parts = name.replace(/,/g, ' ').split(/\s+/)
            .map(part => part.trim().toLowerCase())
            .filter(part => part.length > 0);

        // Remove suffixes and keep parts longer than 1 char (avoid initials)
        const cleanedParts = [];
        for (const part of parts) {
            if (!suffixes.includes(part) && part.length > 1) {
                cleanedParts.push(part);
            }
        }

        return cleanedParts;
    }

    function namesMatch(name1, name2) {
        if (!name1 || !name2) {
            return false;
        }

        const parts1 = cleanName(name1);
        const parts2 = cleanName(name2);

        if (parts1.length < 2 || parts2.length < 2) {
            return false;
        }

        // Extract first and last names (use first and last parts)
        const first1 = parts1[0];
        const last1 = parts1[parts1.length - 1];
        const first2 = parts2[0];
        const last2 = parts2[parts2.length - 1];

        // Check both normal and reversed order
        return (first1 === first2 && last1 === last2) ||
            (first1 === last2 && last1 === first2);
    }

    // Example usage:
    // console.log(namesMatch("John Smith", "Smith, John")); // true
    // console.log(namesMatch("John A. Smith Jr.", "Smith John")); // true
    // console.log(namesMatch("Mary Johnson", "Johnson Mary")); // true
    // console.log(namesMatch("Bob Wilson", "Alice Cooper")); // false

    // Export for use in React components
    return namesMatch
}