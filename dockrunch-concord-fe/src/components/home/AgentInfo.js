import { useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import { AuthAPI } from '@/utils/API';
import { getUserDisplayName, getUserInitials } from '@/utils/userDisplay';

const normalizeAgentData = (payload = {}) => {
    const loanOfficer = payload.loan_officer || payload.user || null;
    const profile = payload.profile || loanOfficer?.loan_officer_profile || {};
    if (!loanOfficer) return null;

    return {
        loanOfficer: {
            ...loanOfficer,
            full_name: loanOfficer.full_name || getUserDisplayName(loanOfficer, 'Loan Officer'),
        },
        profile,
    };
};

const AgentInfo = () => {

    const router = useRouter();
    const ref = router.query.ref || null;
    const [agentData, setAgentData] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);

    useEffect(() => {
        if (ref) {
            fetchAgentInfo();
        }
    }, [ref]);

    const fetchAgentInfo = async () => {
        try {
            setLoading(true);
            setError(null);
            
            const response = await AuthAPI.get(`loan-officer-profile/?ref=${ref}`);
            setAgentData(normalizeAgentData(response.data));
        } catch (error) {
            console.error('Error fetching agent info:', error);
            setError(error.response?.data?.detail || 'Failed to load agent information');
        } finally {
            setLoading(false);
        }
    };

    if (!ref) {
        return
    }

    if (loading) {
        return (
            <div className="max-w-md mx-auto mb-6 p-6 bg-white border border-gray-200 rounded-lg shadow-md">
                <div className="animate-pulse flex space-x-4">
                    <div className="rounded-full bg-gray-300 h-16 w-16"></div>
                    <div className="flex-1 space-y-2 py-1">
                        <div className="h-4 bg-gray-300 rounded w-3/4"></div>
                        <div className="h-4 bg-gray-300 rounded w-1/2"></div>
                        <div className="h-4 bg-gray-300 rounded w-2/3"></div>
                    </div>
                </div>
            </div>
        );
    }

    if (error) {
        return (
            <div className="max-w-md mx-auto mb-6 p-6 bg-red-50 border border-red-200 rounded-lg">
                <h3 className="text-lg font-medium text-red-800 mb-2">Error</h3>
                <p className="text-red-700">{error}</p>
                <button 
                    onClick={fetchAgentInfo}
                    className="mt-4 px-4 py-2 bg-red-600 text-white rounded hover:bg-red-700 transition-colors"
                >
                    Try Again
                </button>
            </div>
        );
    }

    if (!agentData) {
        return null;
    }

    const { loanOfficer, profile } = agentData;

    return (
        <div className="max-w-md mx-auto mb-8">
            <div className="bg-white border border-gray-200 rounded-lg shadow-md overflow-hidden">
                {/* Header */}
                <div className="bg-bg-newP justify-center items-center text-center px-6 py-4">
                    <h2 className="text-white text-lg font-semibold">Your Loan Officer</h2>
                </div>
                
                {/* Content */}
                <div className="p-6">
                    <div className="flex items-start space-x-4">
                        {/* Default Avatar */}
                        <div className="flex-shrink-0">
                            <div className="w-16 h-16 bg-bg-newS rounded-full flex items-center justify-center">
                                <span className="text-bg-newP text-xl font-bold">
                                    {getUserInitials(loanOfficer, 'LO')}
                                </span>
                            </div>
                        </div>
                        
                        {/* Agent Info */}
                        <div className="flex-1 min-w-0">
                            <h3 className="text-lg font-semibold text-gray-900 mb-1">
                                {loanOfficer.full_name}
                            </h3>
                            
                            <div className="space-y-2 text-sm text-gray-600">
                                {profile?.company_name && (
                                    <div className="flex items-center">
                                        <svg className="w-4 h-4 mr-2 text-gray-400" fill="currentColor" viewBox="0 0 20 20">
                                            <path fillRule="evenodd" d="M4 4a2 2 0 00-2 2v8a2 2 0 002 2h12a2 2 0 002-2V6a2 2 0 00-2-2H4zm2 6a1 1 0 011-1h6a1 1 0 110 2H7a1 1 0 01-1-1z" clipRule="evenodd" />
                                        </svg>
                                        <span className="truncate">{profile.company_name}</span>
                                    </div>
                                )}
                                
                                {profile?.dre_number && (
                                    <div className="flex items-center">
                                        <svg className="w-4 h-4 mr-2 text-gray-400" fill="currentColor" viewBox="0 0 20 20">
                                            <path fillRule="evenodd" d="M6 6V5a3 3 0 013-3h2a3 3 0 013 3v1h2a2 2 0 012 2v6a2 2 0 01-2 2H4a2 2 0 01-2-2V8a2 2 0 012-2h2zm4-3a1 1 0 00-1 1v1h2V4a1 1 0 00-1-1z" clipRule="evenodd" />
                                        </svg>
                                        <span>DRE: {profile.dre_number}</span>
                                    </div>
                                )}
                                
                                {loanOfficer.phone && (
                                    <div className="flex items-center">
                                        <svg className="w-4 h-4 mr-2 text-gray-400" fill="currentColor" viewBox="0 0 20 20">
                                            <path d="M2 3a1 1 0 011-1h2.153a1 1 0 01.986.836l.74 4.435a1 1 0 01-.54 1.06l-1.548.773a11.037 11.037 0 006.105 6.105l.774-1.548a1 1 0 011.059-.54l4.435.74a1 1 0 01.836.986V17a1 1 0 01-1 1h-2C7.82 18 2 12.18 2 5V3z" />
                                        </svg>
                                        <span>{loanOfficer.phone}</span>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                </div>
                
                {/* Footer */}
                <div className="bg-gray-50 px-6 py-3 border-t border-gray-200">
                    <p className="text-xs text-bg-newP text-center">
                        Licensed Loan Officer
                    </p>
                </div>
            </div>
        </div>
    );
};

export default AgentInfo;
