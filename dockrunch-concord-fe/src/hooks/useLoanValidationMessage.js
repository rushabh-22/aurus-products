// hooks/useLoanValidationMessage.js
import { useCallback } from 'react';

export default function useLoanValidationMessage() {

    const generateMessage = useCallback((name, loan, results, selectedLoan) => {
        if (!loan || !results || !selectedLoan) {
            return '';
        }

        // Helper function to format validation errors into user-friendly messages
        const formatValidationError = (error, fileName, documentType) => {
            if (error.type === 'missing_data') {
                // Extract field name from error message like "Required field 'Driver's license ID' is empty"
                const fieldMatch = error.data.match(/Required field ['']([^'']*)['']/);
                if (fieldMatch) {
                    return `The ${fieldMatch[1]} could not be detected in the ${fileName} file.`;
                }
                // Fallback for other missing data formats
                const missingMatch = error.data.match(/['']([^'']*)['']/);
                if (missingMatch) {
                    return `The ${missingMatch[1]} could not be detected in the ${fileName} file.`;
                }
                return `Required information could not be detected in the ${fileName} file.`;
            } else if (error.type === 'loan_validation') {
                if (error.data.includes('stale paystub')) {
                    return `The ${fileName} file is more than 30 days old and will not be used for verification.`;
                }
                return `The ${fileName} file has validation issues: ${error.data}.`;
            }
            // Fallback for other error types
            return `Issue with ${fileName}: ${error.data}`;
        };

        // Filter files for the selected loan and collect validation errors with file context
        const filesWithErrors = results
            .filter(file => file.loan_application.id === selectedLoan.id)
            .filter(file => file.validated_status !== 'approved')
            .filter(file => file.extracted_data?.validation_errors?.length > 0)
            .map(file => ({
                fileName: file.name,
                documentType: file.document_type_name,
                errors: file.extracted_data.validation_errors.filter(err => err.type !== 'invalid_data')
            }))
            .filter(file => file.errors.length > 0);

        // Collect all formatted validation errors
        const allFormattedErrors = filesWithErrors.flatMap(file =>
            file.errors.map(error => formatValidationError(error, file.fileName, file.documentType))
        );

        // Format errors as a bullet list (if any)
        let validationErrorSection = '';
        if (allFormattedErrors.length) {
            const errorList = allFormattedErrors.map((err, idx) => `    ${idx + 1}. ${err}`).join('\n');
            validationErrorSection = `**Items Flagged for Review:**\n\n${errorList}\n\n`;
        }

        // Compose the message
        return `Dear ${loan.name},

Thank you for submitting your loan application. Upon review, we identified the following issues that require your attention:

${validationErrorSection}Please review the above points and provide the necessary documentation. You may upload the missing documents via our secure portal or respond to this email with the attachments.

Best regards,
${name}
Loan Officer`;

    }, []);

    return generateMessage;
};