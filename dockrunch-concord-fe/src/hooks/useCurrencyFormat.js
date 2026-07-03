export default function useCurrencyFormat() {

    // Format number as currency for display
    const formatCurrency = (value) => {
        if (!value || value === '') return '';

        // Handle special cases for partial input
        if (value === '0' || value === 0) return '$0';
        if (value === '.') return '$0.';
        if (value === '-') return '-$0';
        if (value === '-.') return '-$0.';

        const numValue = parseFloat(value);
        if (isNaN(numValue)) return '';

        // For values with decimals being typed, preserve the decimal input
        if (typeof value === 'string' && value.includes('.')) {
            const isNegative = value.startsWith('-');
            const absoluteValue = value.replace('-', '');
            const parts = absoluteValue.split('.');

            if (parts[1] !== undefined) {
                // If user is still typing decimals, don't format fully yet
                const integerPart = parseInt(parts[0]) || 0;
                const formatted = new Intl.NumberFormat('en-US').format(integerPart);
                const sign = isNegative ? '-' : '';
                return `${sign}$${formatted}.${parts[1]}`;
            }
        }

        return new Intl.NumberFormat('en-US', {
            style: 'currency',
            currency: 'USD',
            minimumFractionDigits: 0,
            maximumFractionDigits: 2
        }).format(numValue);
    };

    // Remove currency formatting and return number string
    const parseCurrency = (value) => {
        if (!value) return '';

        // Check if the input starts with a minus sign
        const isNegative = value.startsWith('-');

        // Remove currency symbols and commas, keep only numbers, decimal point, and minus sign
        let cleanValue = value.replace(/[$,]/g, '');

        // Remove any non-numeric characters except decimal point and minus sign
        cleanValue = cleanValue.replace(/[^0-9.-]/g, '');

        // Handle the minus sign - it should only be at the beginning
        if (isNegative && !cleanValue.startsWith('-')) {
            cleanValue = '-' + cleanValue.replace(/-/g, '');
        } else if (!isNegative) {
            cleanValue = cleanValue.replace(/-/g, '');
        }

        // If the result is empty or just a decimal point or minus sign, handle it
        if (cleanValue === '' || cleanValue === '.' || cleanValue === '-') {
            return cleanValue;
        }

        // Handle case where it's just -. 
        if (cleanValue === '-.') {
            return '-.';
        }

        // Handle multiple decimal points - keep only the first one
        const minusSign = cleanValue.startsWith('-') ? '-' : '';
        const workingValue = cleanValue.replace('-', '');
        const decimalIndex = workingValue.indexOf('.');

        if (decimalIndex !== -1) {
            const beforeDecimal = workingValue.substring(0, decimalIndex);
            const afterDecimal = workingValue.substring(decimalIndex + 1).replace(/\./g, '');
            cleanValue = minusSign + beforeDecimal + '.' + afterDecimal;
        } else {
            cleanValue = minusSign + workingValue;
        }

        // Limit to 2 decimal places
        if (cleanValue.includes('.')) {
            const parts = cleanValue.split('.');
            if (parts[1] && parts[1].length > 2) {
                cleanValue = parts[0] + '.' + parts[1].substring(0, 2);
            }
        }

        // Validate that the result is a valid number format (including negative)
        if (!/^-?\d*\.?\d*$/.test(cleanValue)) {
            return '';
        }

        return cleanValue;
    };
    return { formatCurrency, parseCurrency }
}