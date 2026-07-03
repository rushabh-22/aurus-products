const LoanInfo = ({ selectedLoan }) => {
    const formattedAddress = selectedLoan?.address
        ? selectedLoan.address.replace(/\s+/g, ' ').trim()
        : '-';

     const primaryBorrower = (selectedLoan?.all_borrowers || []).find(
        (borrower) => borrower?.role === 'primary_borrower'
    );
    const displayBorrowerName = (
        primaryBorrower?.borrower_info?.['borrower-info']?.fullName ||
        primaryBorrower?.name ||
        selectedLoan?.name ||
        ''
    ).trim();

    return (
        <div className="h-full bg-white border border-gray-200 rounded-lg p-3 shadow-sm">
            <div className="mb-3">
                <h1 className="text-base flex flex-col gap-1 font-semibold text-gray-900 truncate">
                    #{selectedLoan.loan_id} 
                    <span>{displayBorrowerName || selectedLoan.name}</span>
                </h1>
            </div>
            <div className="grid grid-cols-3 gap-2">
                <div className="min-w-0">
                    <span className="text-[11px] uppercase tracking-wide text-gray-500">Loan Amount</span>
                    <p className="text-sm font-medium text-gray-900 truncate">{selectedLoan.amount_formatted}</p>
                </div>
                
                <div className="min-w-0">
                    <span className="text-[11px] uppercase tracking-wide text-gray-500">Source</span>
                    <p className="text-sm font-medium text-gray-900 truncate">{selectedLoan.system}</p>
                </div>
                <div className="min-w-0">
                    <span className="text-[11px] uppercase tracking-wide text-gray-500">Status</span>
                    <p className="text-sm font-medium text-gray-900 truncate">{selectedLoan.status}</p>
                </div>
                <div className="min-w-0">
                    <span className="text-[11px] uppercase tracking-wide text-gray-500">Property</span>
                    <p className="text-sm font-medium text-gray-900 truncate">{formattedAddress}</p>
                </div>
            </div>
        </div>
    )
}

export default LoanInfo
