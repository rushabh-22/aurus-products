const NoRecentPaystubs = ({ incomeDetails }) => {

    const allHaveValidationErrors = incomeDetails.every(
        (item) => typeof item.validation_errors === "number" && item.validation_errors > 0
    );

    if (!allHaveValidationErrors) {
        return 
    }

    return (
        <div className="flex items-center space-x-2 text-red-600 font-semibold">
            <div className="flex items-center justify-center w-10 h-10 rounded-full bg-red-600 text-white font-bold text-xs">
                STOP
            </div>
            <span>No recent paystubs found</span>
        </div>
    )
}

export default NoRecentPaystubs