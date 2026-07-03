import { useEffect } from 'react';
import { useRouter } from 'next/router';
import { useAuth } from '@/context/AuthContext';

const AGENT_ONBOARDING_FAILED_KEY = 'agentOnboardingFailed';
const EXCLUDED_PATHS = ['/', '/role-select', '/unauthorized', '/agent-onboarding'];
const DEFAULT_ROLE_MENU = {
    dokrunch_admin: '/dashboard',
    client_admin: '/dashboard',
    loan_applicant: '/1003-form',
    loan_officer: '/dashboard',
    underwriter: '/underwriter',
    processor: '/processor',
    closer: '/closer',
    compliance_officer: '/compliance-officer',
    loan_assistant: '/loan-assistant',
    appraiser: '/appraiser',
};

const normalizeRoutePath = (path = '') => {
    const rawPath = String(path || '').trim();
    if (!rawPath) return '';
    const pathname = rawPath.split('?')[0].split('#')[0] || '/';
    const withSlash = pathname.startsWith('/') ? pathname : `/${pathname}`;
    return withSlash.length > 1 ? withSlash.replace(/\/+$/, '') : withSlash;
};

const hasAgentOnboardingFailure = () => {
    if (typeof window === 'undefined') return false;
    try {
        return window.sessionStorage.getItem(AGENT_ONBOARDING_FAILED_KEY) === '1';
    } catch {
        return false;
    }
};

export default function withAuth(Component) {

    function AuthProtected(props) {
        const { user, loading } = useAuth();
        const router = useRouter();

        const getActiveRole = (userData) => (
            userData?.activeRole || userData?.role?.[0] || null
        );

        const needsLoanOfficerProfile = (userData) => {
            const activeRole = getActiveRole(userData);
            return activeRole === 'loan_officer' && !userData?.loan_officer_profile;
        };

        const hasTemporaryRouteAccess = (currentPath, userData) => {
            const activeRole = getActiveRole(userData);
            return (
                (normalizeRoutePath(currentPath) === '/subscription' && activeRole === 'client_admin') ||
                (normalizeRoutePath(currentPath) === '/1003-form' && activeRole === 'loan_applicant')
            );
        };

        // Function to check if user has access to the current route
        const hasRouteAccess = (currentPath, userMenus) => {
            if (!userMenus || !Array.isArray(userMenus)) {
                return false;
            }

            // Check if any menu URL matches the current path
            return userMenus.some(menu => {
                if (!menu.url) return false;

                const menuPath = normalizeRoutePath(menu.url).replace(/^\/|\/$/g, '');
                const routePath = normalizeRoutePath(currentPath).replace(/^\/|\/$/g, '');

                // Check if the route starts with the menu path
                // This handles cases like menu: '/document-vault' matching route: '/document-vault/12/xyz'
                return routePath === menuPath || routePath.startsWith(menuPath + '/');
            });
        };

        const getRoleFallbackPath = (userData) => {
            const activeRole = getActiveRole(userData);
            const roleDefault = DEFAULT_ROLE_MENU[activeRole];
            if (activeRole === 'loan_applicant' && roleDefault) {
                return roleDefault;
            }
            if (roleDefault && hasRouteAccess(roleDefault, userData?.menus)) {
                return roleDefault;
            }
            return userData?.menus?.find?.((menu) => menu?.url)?.url || roleDefault || '/dashboard';
        };

        useEffect(() => {
            // If still loading, don't do anything
            if (loading) return;

            // If user is not authenticated, redirect to home
            if (!user) {
                router.push('/');
                return;
            }

            // Check if user has access to current route
            const currentPath = router.asPath || router.pathname;

            if (needsLoanOfficerProfile(user) && normalizeRoutePath(currentPath) !== '/agent-onboarding') {
                if (hasAgentOnboardingFailure()) {
                    router.push('/');
                    return;
                }
                router.push('/agent-onboarding');
                return;
            }

            // You might want to exclude certain paths from permission checks
            // console.log(excludedPaths.includes(currentPath));

            if (
                !EXCLUDED_PATHS.includes(normalizeRoutePath(currentPath)) &&
                !hasTemporaryRouteAccess(currentPath, user) &&
                !hasRouteAccess(currentPath, user.menus)
            ) {
                const fallbackPath = getRoleFallbackPath(user);
                if (fallbackPath && normalizeRoutePath(fallbackPath) !== normalizeRoutePath(currentPath)) {
                    router.replace(fallbackPath);
                    return;
                }
                router.replace('/unauthorized');
                return;
            }

        }, [user, loading, router, router.pathname, router.asPath]);

        // Show loading only during initial auth check
        if (loading) {
            return <div>Loading...</div>;
        }

        // After initial loading, if no user, show loading while redirect happens
        if (!user) {
            return <div>Loading...</div>;
        }

        // User exists but check route permissions before rendering
        const currentPath = router.asPath || router.pathname;
        // console.log(currentPath, excludedPaths.includes(currentPath));

        if (needsLoanOfficerProfile(user) && normalizeRoutePath(currentPath) !== '/agent-onboarding') {
            return <div>Redirecting...</div>;
        }

        if (
            !EXCLUDED_PATHS.includes(normalizeRoutePath(currentPath)) &&
            !hasTemporaryRouteAccess(currentPath, user) &&
            !hasRouteAccess(currentPath, user.menus)
        ) {
            return <div>Redirecting...</div>;
        }

        return <Component {...props} />;
    };
    
    return AuthProtected
}
