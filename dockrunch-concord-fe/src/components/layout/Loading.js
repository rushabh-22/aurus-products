const Loading = () => {
    return (
        <div className="flex items-center justify-center w-full h-full min-h-screen bg-gray-50">
            <div className="flex flex-col items-center space-y-4">
                <div className="relative">
                    <div className="w-16 h-16 border-4 border-gray-200 rounded-full"></div>
                    <div className="absolute top-0 left-0 w-16 h-16 border-4 border-t-blue-600 border-r-transparent border-b-transparent border-l-transparent rounded-full animate-spin"></div>
                </div>
                <p className="text-lg font-medium text-gray-700">Loading...</p>
            </div>
        </div>
    );
};

export default Loading;