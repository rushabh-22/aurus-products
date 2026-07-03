import validator from 'validator';

export default function useSSNParser() {

    const formatSSN = (value, shouldMask = true) => {
        if (!value) {
            return '';
        }

        // Remove all non-digits
        const digits = value.replace(/\D/g, '');
        const hasMask = /[xX*]/.test(value);

        if (shouldMask && hasMask && digits.length >= 4) {
            return `XXX-XX-${digits.slice(-4)}`;
        }

        // Limit to 9 digits max
        const limitedDigits = digits.substring(0, 9);

        if (shouldMask && limitedDigits.length === 4) {
            return `XXX-XX-${limitedDigits}`;
        }

        // If we should mask and we have a full SSN, return the masked version.
        if (shouldMask && limitedDigits.length === 9) {
            return `XXX-XX-${limitedDigits.substring(5)}`;
        }

        let formattedValue = '';

        // Apply formatting based on length
        if (limitedDigits.length <= 3) {
            formattedValue = limitedDigits;
        } else if (limitedDigits.length <= 5) {
            formattedValue = `${limitedDigits.substring(0, 3)}-${limitedDigits.substring(3)}`;
        } else {
            formattedValue = `${limitedDigits.substring(0, 3)}-${limitedDigits.substring(3, 5)}-${limitedDigits.substring(5)}`;
        }

        return formattedValue;
    };

    const validateSSN = (value) => {
        const digits = value.replace(/\D/g, '');
        return validator.isLength(digits, { min: 9, max: 9 }) &&
            validator.isNumeric(digits);
    };

    // Helper function to get the actual SSN value without masking for storage
    const getUnmaskedSSN = (value) => {
        const digits = value.replace(/\D/g, '');
        if (/[xX*]/.test(value) && digits.length >= 4) {
            return `XXX-XX-${digits.slice(-4)}`;
        }
        if (digits.length === 4) {
            return `XXX-XX-${digits}`;
        }
        return value.replace(/\D/g, '');
    };

    // Helper function to format SSN for display (masked)
    const formatSSNForDisplay = (value) => {
        return formatSSN(value, true);
    };

    // Helper function to format SSN without masking (for initial display of extracted data)
    const formatSSNUnmasked = (value) => {
        return formatSSN(value, false);
    };

    return {
        formatSSN,
        validateSSN,
        getUnmaskedSSN,
        formatSSNForDisplay,
        formatSSNUnmasked
    };

}
