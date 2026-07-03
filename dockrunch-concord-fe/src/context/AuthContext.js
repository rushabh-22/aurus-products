import { createContext, useState, useEffect, useContext, useRef } from 'react';
import { useRouter } from 'next/router';
import { API, AuthAPI, PricingAPI } from '@/utils/API';
import useSidebarOpen from '@/hooks/useSidebarOpen';
import Loading from '@/components/layout/Loading';
import { useTheme } from '@/context/ThemeContext';

const AuthContext = createContext();
export const useAuth = () => useContext(AuthContext);

const PRODUCT_MENU_SLUG = String(
  (process.env.NEXT_PUBLIC_PRODUCT_SLUG || 'loan')
).trim().toLowerCase() === 'concord'
  ? 'loan'
  : String(process.env.NEXT_PUBLIC_PRODUCT_SLUG || 'loan').trim().toLowerCase();
const ONBOARDING_CHECKOUT_STORAGE_KEY = 'aurusConcordPendingOnboardingCheckout';
const RBAC_MENU_REFRESH_MS = 5000;

const clearOnboardingCheckoutReturnParams = () => {
	if (typeof window === 'undefined') return;

	const currentUrl = new URL(window.location.href);
	currentUrl.searchParams.delete('checkout_context');
	currentUrl.searchParams.delete('stripe_demo_status');
	currentUrl.searchParams.delete('session_id');
	currentUrl.searchParams.delete('plan_id');
	currentUrl.searchParams.delete('buyer_type');
	currentUrl.searchParams.delete('product_slugs');
	window.history.replaceState(
		{},
		'',
		`${currentUrl.pathname}${currentUrl.search}${currentUrl.hash}`
	);
};

const getCatalogMenuItems = (payload) => {
	if (Array.isArray(payload)) {
		return payload;
	}

	if (Array.isArray(payload?.menu_items)) {
		return payload.menu_items;
	}

	return [];
};

const getCategoryItems = (payload) => {
	if (Array.isArray(payload)) return payload;
	if (Array.isArray(payload?.categories)) return payload.categories;
	return [];
};

const areMenuListsEqual = (left = [], right = []) => {
	if (!Array.isArray(left) || !Array.isArray(right)) return false;
	if (left.length !== right.length) return false;
	const normalize = (menu) => [
		menu?.id,
		menu?.code,
		menu?.name,
		menu?.url,
		menu?.parent ?? menu?.parent_id ?? null,
		menu?.order,
		menu?.category,
		menu?.icon,
	].map((value) => String(value ?? '')).join('|');
	return left.map(normalize).join('||') === right.map(normalize).join('||');
};

const ROLE_PRIORITY = [
	'client_admin',
	'loan_officer',
	'loan_applicant',
	'underwriter',
	'processor',
	'closer',
	'compliance_officer',
	'loan_assistant',
	'appraiser',
	'dokrunch_admin',
];

const NON_RETURN_PATHS = new Set([
	'/',
	'/login',
	'/loading',
	'/role-select',
	'/unauthorized',
]);

const normalizeRoutePath = (path = '') => {
	const rawPath = String(path || '').trim();
	if (!rawPath) return '';

	let pathname = rawPath;
	if (/^https?:\/\//i.test(rawPath)) {
		try {
			pathname = new URL(rawPath).pathname;
		} catch (_error) {
			pathname = rawPath;
		}
	}

	pathname = pathname.split('?')[0].split('#')[0] || '/';
	if (!pathname.startsWith('/')) pathname = `/${pathname}`;
	return pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
};

const isReusableReturnPath = (path = '') => {
	const normalizedPath = normalizeRoutePath(path);
	return Boolean(normalizedPath) && !NON_RETURN_PATHS.has(normalizedPath);
};

const isPublicInviteUrl = (url) => {
	const normalizedPath = normalizeRoutePath(url?.pathname || '');
	if (normalizedPath === '/invites/accept') return true;
	return normalizedPath === '/' && Boolean(url?.searchParams?.get('ref') || url?.searchParams?.get('invite'));
};

const hasRouteAccessForMenus = (path, menus = []) => {
	const normalizedPath = normalizeRoutePath(path);
	if (!normalizedPath || !Array.isArray(menus)) return false;

	return menus.some((menu) => {
		if (!menu?.url) return false;
		const menuPath = normalizeRoutePath(menu.url);
		return normalizedPath === menuPath || normalizedPath.startsWith(`${menuPath}/`);
	});
};

const getFirstMenuUrl = (menus = []) => {
	if (!Array.isArray(menus)) return null;
	return menus.find((menu) => menu?.url)?.url || null;
};

export function AuthProvider({ children }) {
	const { switchTheme } = useTheme();

	// `null` means not logged in
	const [user, setUser] = useState(null);
	const [loading, setLoading] = useState(true);
	const [verificationNotice, setVerificationNotice] = useState(null);
	const onboardingCheckoutFinalizerRef = useRef(false);
	const [accessRequiredNotice, setAccessRequiredNotice] = useState(null);
	const [unsupportedNotice, setUnsupportedNotice] = useState(null);
	const [unsupportedSubmitting, setUnsupportedSubmitting] = useState(false);
	const [unsupportedSuccess, setUnsupportedSuccess] = useState(false);
	const [unsupportedError, setUnsupportedError] = useState(null);
	const [loanOfficerNotice, setLoanOfficerNotice] = useState(null);
	const [loanOfficerAccountNotice, setLoanOfficerAccountNotice] = useState(null);
	const [pendingSocialRegistration, setPendingSocialRegistration] = useState(false);
	const [sideBarOpen, setSideBarOpen] = useSidebarOpen('sideBarOpen', true);
	const [isChartsVisible, setIsChartsVisible] = useState(false);
	const [CategoryList, setCategories] = useState([]);
	const router = useRouter();

	// During normal navigation, use router state
	// const navigateToRoleSelect = () => {
	// 	router.push('/role-select', undefined, {
	// 		shallow: true,
	// 		state: { returnUrl: router.asPath }
	// 	});
	// };
	const defaultMenu = {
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
	}

	const getUserRoles = (userData) => (
		Array.isArray(userData?.role) ? userData.role : []
	);

	const getStoredSelectedRole = () => {
		if (typeof window === 'undefined') return null;
		try {
			return localStorage.getItem('selectedRole');
		} catch (_error) {
			return null;
		}
	};

	const resolvePreferredRole = (userData, requestedRole = null) => {
		const roles = getUserRoles(userData);
		const roleSet = new Set(roles);
		const candidates = [
			requestedRole,
			userData?.activeRole,
			getStoredSelectedRole(),
			...ROLE_PRIORITY,
			roles[0],
		];

		if (!roles.length) {
			return requestedRole || userData?.activeRole || null;
		}

		return candidates.find((role) => role && roleSet.has(role)) || roles[0] || null;
	};

	const takeReturnPathCandidate = () => {
		const routerReturnUrl = router.state?.returnUrl;
		const sessionReturnUrl = typeof window !== 'undefined'
			? sessionStorage.getItem('returnPath')
			: null;

		if (sessionReturnUrl && typeof window !== 'undefined') {
			sessionStorage.removeItem('returnPath');
		}

		if (isReusableReturnPath(routerReturnUrl)) return routerReturnUrl;
		if (isReusableReturnPath(sessionReturnUrl)) return sessionReturnUrl;
		return null;
	};

	const getRoleLandingPath = (activeRole, menus = [], candidatePath = null) => {
		if (candidatePath && hasRouteAccessForMenus(candidatePath, menus)) {
			return candidatePath;
		}

		const roleDefault = defaultMenu[activeRole];
		if (activeRole === 'loan_applicant' && roleDefault) {
			return roleDefault;
		}
		if (roleDefault && (!menus.length || hasRouteAccessForMenus(roleDefault, menus))) {
			return roleDefault;
		}

		return getFirstMenuUrl(menus) || roleDefault || '/dashboard';
	};

	const VERIFICATION_NOTICE_KEY = 'verificationNoticeStage';
	const LOAN_OFFICER_ONBOARDING_FALLBACK_KEY = 'loanOfficerOnboardingFallbackRole';

	const clearLoanOfficerOnboardingFallback = () => {
		if (typeof window === 'undefined') return;
		try {
			sessionStorage.removeItem(LOAN_OFFICER_ONBOARDING_FALLBACK_KEY);
		} catch (error) {
			console.error('Error clearing loan officer onboarding fallback role:', error);
		}
	};

	const getLoanOfficerOnboardingFallbackRole = (userData = user) => {
		const availableRoles = Array.isArray(userData?.role) ? userData.role : [];
		if (!availableRoles.length) return null;

		let storedRole = null;
		if (typeof window !== 'undefined') {
			try {
				storedRole = sessionStorage.getItem(LOAN_OFFICER_ONBOARDING_FALLBACK_KEY);
			} catch (error) {
				console.error('Error reading loan officer onboarding fallback role:', error);
			}
		}

		if (storedRole && storedRole !== 'loan_officer' && availableRoles.includes(storedRole)) {
			return storedRole;
		}

		return availableRoles.find((role) => role !== 'loan_officer') || null;
	};

	const getVerificationStatus = (userData) => userData?.loan_officer_profile?.verification_status || userData?.verification_status;
	const getVerificationNote = (userData) => userData?.loan_officer_profile?.verification_note || userData?.verification_note || null;
	const getCompanyVerificationStatus = (userData) => userData?.organization?.verification_status;
	const getCompanyVerificationNote = (userData) => userData?.organization?.verification_note || null;
	const isPendingOrRejectedStatus = (status) => ['pending', 'pending_review', 'under_review', 'rejected'].includes(status);

	const isLoanOfficerPending = (userData) => {
		if (!userData) return false;
		const status = getVerificationStatus(userData);
		const hasLoanOfficerRole = userData?.activeRole === 'loan_officer' || userData?.role?.includes?.('loan_officer');
		return hasLoanOfficerRole && isPendingOrRejectedStatus(status);
	};

	const isCompanyPending = (userData) => {
		if (!userData) return false;
		const status = getCompanyVerificationStatus(userData);
		const hasClientAdminRole = userData?.activeRole === 'client_admin' || userData?.role?.includes?.('client_admin');
		return hasClientAdminRole && isPendingOrRejectedStatus(status);
	};

	const clearVerificationNotice = () => {
		try {
			localStorage.removeItem(VERIFICATION_NOTICE_KEY);
			localStorage.removeItem('pendingUser');
		} catch (e) {
			// ignore storage failures
		}
	};

	const showVerificationPopup = (
		status,
		{ email = null, redirectTo = null, clearAuthOnClose = false, customMessage = null, customTitle = null, note = null } = {}
	) => {
		try {
			const hasSeen = localStorage.getItem(VERIFICATION_NOTICE_KEY) === 'repeat';
			const baseText = status === 'rejected'
				? 'Thank you for submitting your details. Your registration is under review.'
				: 'Thanks for completing your registration. Your application is under review.';
			const supportText = hasSeen
				? ''
				: '';
			setVerificationNotice({
				title: customTitle || (status === 'rejected' ? 'Verification pending' : 'Verification in progress'),
				message: customMessage || (supportText ? `${baseText} ${supportText}` : baseText),
				email,
				note: typeof note === 'string' ? note.trim() : note,
				showSupportEmail: hasSeen,
				redirectTo,
				clearAuthOnClose,
			});
			if (!hasSeen) {
				localStorage.setItem(VERIFICATION_NOTICE_KEY, 'repeat');
			}
		} catch (e) {
			console.error('Error showing verification notice:', e);
		}
	};

	const showCompanyVerificationPopup = (
		status,
		{ email = null, redirectTo = null, clearAuthOnClose = false, customMessage = null, customTitle = null, note = null } = {}
	) => {
		try {
			const hasSeen = localStorage.getItem(VERIFICATION_NOTICE_KEY) === 'repeat';
			const baseText = status === 'rejected'
				? 'Your company onboarding needs additional review. Your registration is under review.'
				: 'Thanks for submitting your company details. Your onboarding is under review.';
			setVerificationNotice({
				title: customTitle || (status === 'rejected' ? 'Company verification pending' : 'Company verification in progress'),
				message: customMessage || baseText,
				email,
				note: typeof note === 'string' ? note.trim() : note,
				showSupportEmail: hasSeen,
				redirectTo,
				clearAuthOnClose,
			});
			if (!hasSeen) {
				localStorage.setItem(VERIFICATION_NOTICE_KEY, 'repeat');
			}
		} catch (e) {
			console.error('Error showing company verification notice:', e);
		}
	};

	const showAccessRequiredPopup = () => {
		setAccessRequiredNotice({
			title: 'Access required',
			message: (
				<>
					<strong>Loan Officers:</strong> Please scroll down the Login page, to "Register" yourself.
					<br />
					<strong>Loan Applicants:</strong> Use your loan officer&apos;s secure link for first-time access only.
				</>
			),
		});
	};

	const handleVerificationHold = (userData, { redirectHome = true, redirectOnClose = '/' } = {}) => {
		if (!isLoanOfficerPending(userData)) return false;
		showVerificationPopup(getVerificationStatus(userData), {
			email: userData?.email,
			note: getVerificationNote(userData),
			redirectTo: redirectOnClose,
		});
		try {
			localStorage.removeItem('accessToken');
			localStorage.removeItem('refreshToken');
			localStorage.removeItem('selectedRole');
		} catch (e) {
			console.error('Error clearing auth tokens:', e);
		}
		setUser(null);
		if (redirectHome && router.pathname !== '/') {
			router.push('/');
		}
		return true;
	};

	const handleCompanyVerificationHold = (userData, { redirectHome = true, redirectOnClose = '/' } = {}) => {
		if (!isCompanyPending(userData)) return false;
		showCompanyVerificationPopup(getCompanyVerificationStatus(userData), {
			email: userData?.email,
			note: getCompanyVerificationNote(userData),
			redirectTo: redirectOnClose,
		});
		try {
			localStorage.removeItem('accessToken');
			localStorage.removeItem('refreshToken');
			localStorage.removeItem('selectedRole');
		} catch (e) {
			console.error('Error clearing auth tokens:', e);
		}
		setUser(null);
		if (redirectHome && router.pathname !== '/') {
			router.push('/');
		}
		return true;
	};

	const showUnsupportedPopup = ({ fileID = null, fileName = null, documentType = null } = {}) => {
		setUnsupportedSubmitting(false);
		setUnsupportedSuccess(false);
		setUnsupportedError(null);
		setUnsupportedNotice({
			title: 'Currently unsupported',
			message: 'This document is currently unsupported. Raise a ticket to analyze this document.',
			fileID,
			fileName,
			documentType
		});
	};

	const closeUnsupportedPopup = () => {
		setUnsupportedNotice(null);
		setUnsupportedSubmitting(false);
		setUnsupportedSuccess(false);
		setUnsupportedError(null);
	};

	const handleCreateUnsupportedTicket = async () => {
		if (!canManageAiDocumentWorkflows() || !unsupportedNotice?.fileID || unsupportedSubmitting || unsupportedSuccess) return;

		setUnsupportedSubmitting(true);
		setUnsupportedError(null);
		try {
			await API.post('/unsupported-documents/', {
				file_id: unsupportedNotice.fileID
			});
			setUnsupportedSuccess(true);
		} catch (error) {
			console.error('Failed to create unsupported document ticket:', error);
			setUnsupportedError('Failed to create ticket. Please try again.');
		} finally {
			setUnsupportedSubmitting(false);
		}
	};

	const isLoanApplicantRole = (userData, activeRole = null) => {
		if (!userData) return false;
		if (activeRole) return activeRole === 'loan_applicant';
		return userData?.role?.includes?.('loan_applicant');
	};

	const isLoanOfficerRole = (userData, activeRole = null) => {
		if (!userData) return false;
		if (activeRole) return activeRole === 'loan_officer';
		return userData?.role?.includes?.('loan_officer');
	};

	const canManageAiDocumentWorkflows = (userData = user, activeRole = null) => {
		if (!userData) return false;
		const role = activeRole || userData?.activeRole || userData?.role?.[0] || null;
		return ['loan_officer', 'client_admin', 'dokrunch_admin'].includes(role);
	};

	const isDokrunchAdmin = () => {
		const roleData = user?.activeRole || user?.role?.[0] || null;
		if (!roleData) return false;
		return roleData === 'dokrunch_admin' || (user?.role || []).includes('dokrunch_admin');
	};

	const hasInactiveLoanOfficer = (userData) => {
		const referredBy = userData?.referred_by;
		if (!referredBy) return false;
		if (typeof referredBy.has_loan_officer_profile === 'boolean' && !referredBy.has_loan_officer_profile) {
			return true;
		}
		if (referredBy.verification_status === 'pending' || referredBy.verification_status === 'rejected') {
			return true;
		}
		if (typeof referredBy.is_active === 'boolean') {
			return !referredBy.is_active;
		}
		return false;
	};

	const hasLoanOfficerAccountIssue = (userData, activeRole = null) => {
		if (!isLoanOfficerRole(userData, activeRole)) return false;
		return userData?.is_active === false;
	};

	const hasLoanOfficerVerificationIssue = (userData, activeRole = null) => {
		if (!isLoanOfficerRole(userData, activeRole)) return false;
		const verificationStatus = userData?.loan_officer_profile?.verification_status;
		return verificationStatus === 'pending' || verificationStatus === 'rejected';
	};

	const showLoanOfficerInactivePopup = () => {
		setLoanOfficerNotice({
			title: 'Loan officer inactive',
			message: 'Please contact your loan officer. Their profile is currently inactive.',
		});
	};

	const showLoanOfficerAccountPopup = () => {
		setLoanOfficerAccountNotice({
			title: 'Account inactive',
			message: 'Please contact DoKrunch admin to activate your account.',
		});
	};

	const maybeShowLoanOfficerInactiveNotice = (userData, activeRole = null) => {
		if (!isLoanApplicantRole(userData, activeRole)) return;
		if (!hasInactiveLoanOfficer(userData)) return;
		if (loanOfficerNotice) return;
		showLoanOfficerInactivePopup();
	};

	const maybeShowLoanOfficerVerificationNotice = (userData, activeRole = null) => {
		if (!hasLoanOfficerVerificationIssue(userData, activeRole)) return;
		if (verificationNotice) return;
		showVerificationPopup(userData?.loan_officer_profile?.verification_status, {
			email: userData?.email,
			note: getVerificationNote(userData),
			redirectTo: '/',
			clearAuthOnClose: true,
		});
	};

	const maybeShowLoanOfficerAccountNotice = (userData, activeRole = null) => {
		if (!hasLoanOfficerAccountIssue(userData, activeRole)) return;
		if (loanOfficerAccountNotice) return;
		showLoanOfficerAccountPopup();
	};

	// Centralized redirect logic for loan officers so new users complete onboarding.
	const getLoanOfficerRedirectPath = (userData, { userCreated = false, fallback = '/share-invites' } = {}) => {
		const loanOfficerProfile = userData?.loan_officer_profile;

		if (!loanOfficerProfile) {
			return '/agent-onboarding';
		}

		const verificationStatus = loanOfficerProfile.verification_status || 'pending';
		if (verificationStatus !== 'approved') {
			return '/';
		}

		clearVerificationNotice();
		return fallback || '/share-invites';
	};

	// Auto-login (login persist) using token from local storage. 
	useEffect(() => {
		const handleVerificationEvent = (event) => {
			const status = event?.detail?.status || 'pending';
			const email = event?.detail?.email || null;
			const redirectTo = event?.detail?.redirectTo || null;
			showVerificationPopup(status, { email, redirectTo });
		};

		const handleUnsupportedEvent = (event) => {
			const detail = event?.detail || {};
			showUnsupportedPopup({
				fileID: detail.fileID || detail.fileId || detail.file_id || null,
				fileName: detail.fileName || detail.name || null,
				documentType: detail.documentType || null
			});
		};

		if (typeof window !== 'undefined') {
			window.addEventListener('verification-notice', handleVerificationEvent);
			window.addEventListener('unsupported-document', handleUnsupportedEvent);
		}

		const checkAuth = async () => {
			// await new Promise(resolve => setTimeout(resolve, 4500));
			try {
				const currentUrl = new URL(window.location.href);
				if (isPublicInviteUrl(currentUrl)) {
					setUser(null);
					return;
				}

				const token = localStorage.getItem('accessToken');
				const selectedRole = localStorage.getItem('selectedRole');

				// Store the ACTUAL resolved path, not the route pattern
				const currentPath = currentUrl.pathname + currentUrl.search;
				// On page load/refresh, temporarily store current path in session storage
				if (isReusableReturnPath(currentPath)) {
					sessionStorage.setItem('returnPath', currentPath);
				}
				// console.log('Current path on load:', currentPath);

				if (token) {
					const res = await PricingAPI.get('/check-auth/', {
						params: { selectedRole, product_slug: PRODUCT_MENU_SLUG },
						headers: {
							Authorization: `Bearer ${token}`
						}
					});

					if (isLoanOfficerPending(res.data.user)) {
						handleVerificationHold(res.data.user);
						setLoading(false);
						return;
					}
					if (isCompanyPending(res.data.user)) {
						handleCompanyVerificationHold(res.data.user);
						setLoading(false);
						return;
					}

					clearVerificationNotice();
					const activeRole = resolvePreferredRole(res.data.user, selectedRole);
					const menus = activeRole ? await fetchMenus(activeRole) : [];
					const userWithMenus = { ...res.data.user, activeRole, menus };
					setUser(userWithMenus);
					if (activeRole) {
						localStorage.setItem('selectedRole', activeRole);
					}
					maybeShowLoanOfficerVerificationNotice(userWithMenus, activeRole);
					maybeShowLoanOfficerAccountNotice(userWithMenus, activeRole);
					maybeShowLoanOfficerInactiveNotice(userWithMenus, activeRole);
					let redirectPath = getRoleLandingPath(activeRole, menus, takeReturnPathCandidate());
					if (activeRole === 'loan_officer') {
						redirectPath = getLoanOfficerRedirectPath(userWithMenus, { fallback: redirectPath }) || redirectPath;
					}
					router.push(redirectPath || '/dashboard');
				}
			} catch (error) {
				console.error('Auth check failed:', error);
				// If it's a role validation error, just clear the role and redirect to role selection
				if (error.response && error.response.status === 403 && error.response.data.error === 'Invalid role selection') {
					localStorage.removeItem('selectedRole');

					// If we still have a valid token, get the user data and redirect to role selection
					try {
						const token = localStorage.getItem('accessToken');
						const res = await PricingAPI.get('/check-auth/', {
							params: { product_slug: PRODUCT_MENU_SLUG },
							headers: {
								Authorization: `Bearer ${token}`
							}
						});

						const activeRole = resolvePreferredRole(res.data.user);
						const menus = activeRole ? await fetchMenus(activeRole) : [];
						const userWithMenus = { ...res.data.user, activeRole, menus };
						setUser(userWithMenus);
						if (activeRole) {
							localStorage.setItem('selectedRole', activeRole);
						}
						router.push(getRoleLandingPath(activeRole, menus) || '/dashboard');
						setLoading(false);
						return;
					} catch (innerError) {
						// If this also fails, proceed to logout
						console.error('Failed to recover session:', innerError);
					}
				} else {
					await logout();
				}
				// Complete logout for other errors
				localStorage.removeItem('accessToken');
				localStorage.removeItem('selectedRole');
				setUser(null);
			} finally {
				setLoading(false);
			}
		};

		checkAuth();

		return () => {
			if (typeof window !== 'undefined') {
				window.removeEventListener('verification-notice', handleVerificationEvent);
				window.removeEventListener('unsupported-document', handleUnsupportedEvent);
			}
		};
	}, []);

	const fetchMenus = async (role) => {
		try {
			const catalogRes = await PricingAPI.get('/api/products/catalog/menus/', {
				params: {
					product_slug: PRODUCT_MENU_SLUG,
					role,
					_ts: Date.now(),
				},
			});
			const catalogMenus = getCatalogMenuItems(catalogRes.data);
			const hasCatalogShape = (
				Array.isArray(catalogRes.data)
				|| Array.isArray(catalogRes.data?.menu_items)
				|| Object.prototype.hasOwnProperty.call(catalogRes.data || {}, 'role_found')
			);

			if (hasCatalogShape) {
				try {
					const res1 = await PricingAPI.get('/get-categories/');
					setCategories(getCategoryItems(res1.data));
				} catch (categoryError) {
					setCategories([]);
				}

				return catalogMenus;
			}
		} catch (catalogError) {
			// Fall back to the legacy Concord menu API if common-services is unavailable.
		}

		try {
			const res = await PricingAPI.get('/get-menus-by-role/', { params: { role } });
			const res1 = await PricingAPI.get('/get-categories/');
			setCategories(getCategoryItems(res1.data));
			// console.log(res.data);
			return getCatalogMenuItems(res.data);
		} catch (error) {
			console.error('Error fetching menus:', error);
			throw error;
		}
	}

	const buildUserWithMenus = async (userData, { preferredRole = null, reuseExistingMenus = false } = {}) => {
		const activeRole = resolvePreferredRole(userData, preferredRole);
		let menus = [];
		if (reuseExistingMenus && user?.activeRole === activeRole && Array.isArray(user?.menus)) {
			menus = user.menus;
		} else if (activeRole) {
			menus = await fetchMenus(activeRole);
		}
		return {
			...userData,
			activeRole,
			menus,
		};
	};

	useEffect(() => {
		if (!user?.activeRole) return undefined;
		if (typeof window === 'undefined') return undefined;

		let cancelled = false;
		const activeRole = user.activeRole;

		const refreshMenus = async () => {
			try {
				const menus = await fetchMenus(activeRole);
				if (cancelled) return;
				setUser((currentUser) => {
					if (!currentUser || currentUser.activeRole !== activeRole) return currentUser;
					if (areMenuListsEqual(currentUser.menus, menus)) return currentUser;
					return { ...currentUser, menus };
				});
			} catch (error) {
				console.error('Error refreshing live RBAC menus:', error);
			}
		};

		const handleVisibilityChange = () => {
			if (!document.hidden) {
				refreshMenus();
			}
		};

		const intervalId = window.setInterval(refreshMenus, RBAC_MENU_REFRESH_MS);
		window.addEventListener('focus', refreshMenus);
		document.addEventListener('visibilitychange', handleVisibilityChange);
		router.events?.on?.('routeChangeComplete', refreshMenus);

		return () => {
			cancelled = true;
			window.clearInterval(intervalId);
			window.removeEventListener('focus', refreshMenus);
			document.removeEventListener('visibilitychange', handleVisibilityChange);
			router.events?.off?.('routeChangeComplete', refreshMenus);
		};
	}, [user?.activeRole]);

	// Login function
	async function login(email, password) {
		try {
			const res = await AuthAPI.post('/login/', { email, password, product_slug: PRODUCT_MENU_SLUG });
			const { access, refresh, user } = res.data;

			if (isLoanOfficerPending(user)) {
				handleVerificationHold(user, { redirectHome: false });
				return { status: 'verification-hold', verification_status: getVerificationStatus(user) };
			}
			if (isCompanyPending(user)) {
				handleCompanyVerificationHold(user, { redirectHome: false });
				return { status: 'verification-hold', verification_status: getCompanyVerificationStatus(user) };
			}
			if (isCompanyPending(user)) {
				handleCompanyVerificationHold(user, { redirectHome: false });
				return { status: 'verification-hold', verification_status: getCompanyVerificationStatus(user) };
			}
			if (isCompanyPending(user)) {
				handleCompanyVerificationHold(user, { redirectHome: false });
				return { status: 'verification-hold', verification_status: getCompanyVerificationStatus(user) };
			}
			if (isCompanyPending(user)) {
				handleCompanyVerificationHold(user, { redirectHome: false });
				return { status: 'verification-hold', verification_status: getCompanyVerificationStatus(user) };
			}
			if (isCompanyPending(user)) {
				handleCompanyVerificationHold(user, { redirectHome: false });
				return { status: 'verification-hold', verification_status: getCompanyVerificationStatus(user) };
			}

			// Save tokens (localStorage or cookies)
			localStorage.setItem('accessToken', access);
			localStorage.setItem('refreshToken', refresh);
			const activeRole = resolvePreferredRole(user);
			if (activeRole) {
				localStorage.setItem('selectedRole', activeRole);
			}

			clearVerificationNotice();
			const menus = activeRole ? await fetchMenus(activeRole) : [];
			const userWithMenus = { ...user, activeRole, menus };
			setUser(userWithMenus);
			maybeShowLoanOfficerVerificationNotice(userWithMenus, activeRole);
			maybeShowLoanOfficerAccountNotice(userWithMenus, activeRole);
			maybeShowLoanOfficerInactiveNotice(userWithMenus, activeRole);
			let redirectPath = getRoleLandingPath(activeRole, menus, takeReturnPathCandidate());
			if (activeRole === 'loan_officer') {
				redirectPath = getLoanOfficerRedirectPath(userWithMenus, { fallback: redirectPath }) || redirectPath;
			}
			router.push(redirectPath || '/dashboard');
			return res;
		} catch (err) {
			console.error(err);
			return err;
		}
	}

	async function socialLoginWithToken(token, ref) {
		try {
			const res = await AuthAPI.post('/firebase/', { token, ref, product_slug: PRODUCT_MENU_SLUG });
			const { access, refresh, user } = res.data;

			if (isLoanOfficerPending(user)) {
				handleVerificationHold(user, { redirectHome: false });
				return { status: 'verification-hold', verification_status: getVerificationStatus(user) };
			}
			if (isCompanyPending(user)) {
				handleCompanyVerificationHold(user, { redirectHome: false });
				return { status: 'verification-hold', verification_status: getCompanyVerificationStatus(user) };
			}

			localStorage.setItem('accessToken', access);
			localStorage.setItem('refreshToken', refresh);
			const activeRole = resolvePreferredRole(user);
			if (activeRole) {
				localStorage.setItem('selectedRole', activeRole);
			}

			clearVerificationNotice();
			const menus = activeRole ? await fetchMenus(activeRole) : [];
			const userWithMenus = { ...user, activeRole, menus };
			setUser(userWithMenus);
			maybeShowLoanOfficerVerificationNotice(userWithMenus, activeRole);
			maybeShowLoanOfficerAccountNotice(userWithMenus, activeRole);
			maybeShowLoanOfficerInactiveNotice(userWithMenus, activeRole);
			let redirectPath = getRoleLandingPath(activeRole, menus, takeReturnPathCandidate());
			if (activeRole === 'loan_officer') {
				redirectPath = getLoanOfficerRedirectPath(userWithMenus, { fallback: redirectPath }) || redirectPath;
			}
			router.push(redirectPath || '/dashboard');
			return res;
		} catch (error) {
			console.error('Error signing in with Google:', error);
			// Check if it's a 422 error and show specific message
			if (error.response && error.response.status === 422) {
				showAccessRequiredPopup();
				return; // Don't throw the error, just handle it here
			}

			// Re-throw other errors so they can be handled by the calling function
			throw error;
		} finally {
			setLoading(false);
		}
	}

	async function socialLoginWithTokenForAgent(token, registrationType = 'individual', options = {}) {
		const { suppressRedirect = false, suppressVerificationHold = false } = options;
		try {
			const role = registrationType === 'organization' ? 'client_admin' : 'loan_officer';
			const res = await AuthAPI.post('/firebase/', {
				token,
				role,
				registration_type: registrationType,
				product_slug: PRODUCT_MENU_SLUG,
			});
			const { access, refresh, user, user_created, profile_complete } = res.data;
			const profileComplete = typeof profile_complete === 'boolean'
				? profile_complete
				: Boolean(user?.loan_officer_profile);

			if (!suppressVerificationHold && isLoanOfficerPending(user)) {
				handleVerificationHold(user, { redirectHome: false });
				return { status: 'verification-hold', verification_status: getVerificationStatus(user) };
			}
			if (!suppressVerificationHold && isCompanyPending(user)) {
				handleCompanyVerificationHold(user, { redirectHome: false });
				return { status: 'verification-hold', verification_status: getCompanyVerificationStatus(user) };
			}

			localStorage.setItem('accessToken', access);
			localStorage.setItem('refreshToken', refresh);
			const activeRole = resolvePreferredRole(user, role);
			if (activeRole) {
				localStorage.setItem('selectedRole', activeRole);
			}
			setPendingSocialRegistration(Boolean(user_created) && !profileComplete);

			clearVerificationNotice();

			if (suppressRedirect) {
				// Keep the user in the onboarding modal without triggering page redirects.
				const nextUser = {
					...user,
					activeRole,
					menus: [],
				};
				setUser(nextUser);
				return { status: 'ok', user: nextUser };
			}

			// Fetch menus for the user
			const menus = activeRole ? await fetchMenus(activeRole) : [];
			const userWithMenus = { ...user, activeRole, menus };
			setUser(userWithMenus);
			maybeShowLoanOfficerVerificationNotice(userWithMenus, userWithMenus.activeRole);
			maybeShowLoanOfficerAccountNotice(userWithMenus, userWithMenus.activeRole);
			const isClientAdmin = activeRole === 'client_admin' || userWithMenus.role?.includes('client_admin');
			const redirectPath = isClientAdmin
				? (user_created ? '/admin-onboarding' : (defaultMenu.client_admin || '/dashboard'))
				: (getLoanOfficerRedirectPath(userWithMenus, {
					userCreated: Boolean(user_created),
					fallback: '/share-invites',
				}) || '/');
			router.push(redirectPath);
			return;
		} catch (error) {
			console.error('Error signing in with Firebase:', error);
			throw error;
		} finally {
			setLoading(false);
		}
	}

	const roleSelect = async (activeRole) => {
		try {
			const previousActiveRole = user?.activeRole || user?.role?.[0] || null;
			if (typeof window !== 'undefined') {
				if (activeRole === 'loan_officer' && previousActiveRole && previousActiveRole !== activeRole) {
					sessionStorage.setItem(LOAN_OFFICER_ONBOARDING_FALLBACK_KEY, previousActiveRole);
				} else if (activeRole !== 'loan_officer') {
					clearLoanOfficerOnboardingFallback();
				}
			}

			localStorage.setItem('selectedRole', activeRole);
			const menus = await fetchMenus(activeRole);
			let refreshedUser = user;
			try {
				const res = await PricingAPI.get('/check-auth/', {
					params: { selectedRole: activeRole, product_slug: PRODUCT_MENU_SLUG },
				});
				refreshedUser = res.data?.user || refreshedUser;
			} catch (error) {
				console.error('Error refreshing user for role switch:', error);
			}
			const nextUser = refreshedUser ? { ...refreshedUser, activeRole, menus } : { activeRole, menus };
			if (activeRole === 'loan_officer' && nextUser?.loan_officer_profile) {
				clearLoanOfficerOnboardingFallback();
			}
			setUser(nextUser);
			if (isLoanOfficerPending(nextUser)) {
				handleVerificationHold(nextUser, { redirectHome: false });
				return;
			}
			if (isCompanyPending(nextUser)) {
				handleCompanyVerificationHold(nextUser, { redirectHome: false });
				return;
			}
			maybeShowLoanOfficerVerificationNotice(nextUser, activeRole);
			maybeShowLoanOfficerAccountNotice(nextUser, activeRole);
			maybeShowLoanOfficerInactiveNotice(nextUser, activeRole);
			let redirectPath = getRoleLandingPath(activeRole, menus, takeReturnPathCandidate());
			if (activeRole === 'loan_officer' && nextUser) {
				redirectPath = getLoanOfficerRedirectPath(nextUser, { fallback: redirectPath }) || redirectPath;
			}

			router.push(redirectPath || '/dashboard');
		} catch (error) {
			console.error('Error selecting role:', error);
		}
	}

	const cancelLoanOfficerOnboarding = async () => {
		const fallbackRole = getLoanOfficerOnboardingFallbackRole();
		if (!fallbackRole) return false;
		await roleSelect(fallbackRole);
		return true;
	};

	// Register function
	async function register(email, password, first_name, last_name, role, ref) {
		try {
			const res = await AuthAPI.post('/register/', {
				email,
				password,
				first_name,
				last_name,
				role,
				ref,
				product_slug: PRODUCT_MENU_SLUG,
			});
			const { access, refresh, user } = res.data;

			if (isLoanOfficerPending(user)) {
				handleVerificationHold(user, { redirectHome: false });
				return { status: 'verification-hold', verification_status: getVerificationStatus(user) };
			}
			if (isCompanyPending(user)) {
				handleCompanyVerificationHold(user, { redirectHome: false });
				return { status: 'verification-hold', verification_status: getCompanyVerificationStatus(user) };
			}

			localStorage.setItem('accessToken', access);
			localStorage.setItem('refreshToken', refresh);
			const activeRole = resolvePreferredRole(user, role);
			if (activeRole) {
				localStorage.setItem('selectedRole', activeRole);
			}
			const menus = activeRole ? await fetchMenus(activeRole) : [];
			const userWithMenus = { ...user, activeRole, menus };
			setUser(userWithMenus);
			setPendingSocialRegistration(false);
			maybeShowLoanOfficerVerificationNotice(userWithMenus, userWithMenus.activeRole);
			maybeShowLoanOfficerAccountNotice(userWithMenus, userWithMenus.activeRole);
			maybeShowLoanOfficerInactiveNotice(userWithMenus, userWithMenus.activeRole);
			clearVerificationNotice();
			let redirectPath = getRoleLandingPath(activeRole, menus, takeReturnPathCandidate());
			if (activeRole === 'loan_officer') {
				redirectPath = getLoanOfficerRedirectPath(userWithMenus, { fallback: redirectPath }) || redirectPath;
			}
			router.push(redirectPath || '/dashboard');
		} catch (err) {
			const error = err.response?.data?.error || err.response?.data?.detail || err.message || 'Registration failed';
			throw new Error(error);
		}
	}

	async function agentRegister(data, { registrationType, suppressRedirect = false, suppressVerificationHold = false } = {}) {
		try {
			const res = await AuthAPI.post('/register/', {
				...data,
				product_slug: data?.product_slug || PRODUCT_MENU_SLUG,
			});
			const { access, refresh, user } = res.data;

			if (!suppressVerificationHold && isLoanOfficerPending(user)) {
				handleVerificationHold(user, { redirectHome: false });
				return { status: 'verification-hold', verification_status: getVerificationStatus(user) };
			}
			if (!suppressVerificationHold && isCompanyPending(user)) {
				handleCompanyVerificationHold(user, { redirectHome: false });
				return { status: 'verification-hold', verification_status: getCompanyVerificationStatus(user) };
			}

			localStorage.setItem('accessToken', access);
			localStorage.setItem('refreshToken', refresh);
			const activeRole = resolvePreferredRole(user, data?.role || (registrationType === 'organization' ? 'client_admin' : 'loan_officer'));
			if (activeRole) {
				localStorage.setItem('selectedRole', activeRole);
			}
			const userWithMenus = await buildUserWithMenus(user, { preferredRole: activeRole });
			setUser(userWithMenus);
			setPendingSocialRegistration(false);
			if (!suppressVerificationHold) {
				maybeShowLoanOfficerVerificationNotice(userWithMenus, userWithMenus.activeRole);
			}
			maybeShowLoanOfficerAccountNotice(userWithMenus, userWithMenus.activeRole);
			if (suppressRedirect) {
				return { status: 'ok', user: userWithMenus };
			}
			const isClientAdmin = userWithMenus.activeRole === 'client_admin' || userWithMenus.role?.includes('client_admin') || registrationType === 'organization';
			const redirectPath = isClientAdmin
				? '/admin-onboarding'
				: (getLoanOfficerRedirectPath(userWithMenus, { fallback: '/share-invites' }) || '/');
			router.push(redirectPath);
			return { status: 'ok', user: userWithMenus };
		} catch (err) {
			const error = err.response?.data?.error || err.response?.data?.detail || err.message || 'Registration failed';
			throw new Error(error);
		}
	}

	const completeOrganizationProfile = async ({ companyName, logoUrl }, options = {}) => {
		const { suppressRedirect = false, suppressVerificationHold = false } = options;
		try {
			await PricingAPI.post('/update-logo/', {
				url: logoUrl || undefined,
				company_name: companyName,
				registration_type: 'organization',
				product_slug: PRODUCT_MENU_SLUG,
			});

			const token = localStorage.getItem('accessToken');
			if (!token) return;
			const res = await PricingAPI.get('/check-auth/', {
				params: { product_slug: PRODUCT_MENU_SLUG },
				headers: {
					Authorization: `Bearer ${token}`,
				},
			});
			const updatedUser = res.data.user;
			if (!suppressVerificationHold && isCompanyPending(updatedUser)) {
				handleCompanyVerificationHold(updatedUser, { redirectHome: false });
				return { status: 'verification-hold', verification_status: getCompanyVerificationStatus(updatedUser) };
			}
			const activeRole = resolvePreferredRole(updatedUser, 'client_admin');
			const userWithMenus = await buildUserWithMenus(updatedUser, { preferredRole: activeRole, reuseExistingMenus: true });
			setUser(userWithMenus);
			setPendingSocialRegistration(false);
			if (suppressRedirect) {
				return { status: 'ok', user: userWithMenus };
			}
			router.push(getRoleLandingPath(activeRole, userWithMenus.menus) || '/dashboard');
			return { status: 'ok', user: userWithMenus };
		} catch (error) {
			console.error('Error completing organization profile:', error);
			throw error;
		}
	};

	const updateAgentProfile = async (formData, options = {}) => {
		const { suppressRedirect = false, suppressVerificationHold = false } = options;
		const nameParts = formData.fullName.trim().split(/\s+/);
		const firstName = nameParts[0] || '';
		const lastName = nameParts.length > 1 ? nameParts.slice(1).join(' ') : '';
		try {
			const res = await PricingAPI.put('/complete-loan-officer-profile/', {
				first_name: firstName,
				last_name: lastName,
				phone: formData.phone,
				dre_number: formData.dreNumber,
				dre_expiry: formData.dreExpiry,
				nmls_id: formData.nmlsId,
				business_address: formData.businessAddress,
				company_name: formData.companyName,
				product_slug: PRODUCT_MENU_SLUG,
			});
			const updatedUser = res.data.user;
			const activeRole = resolvePreferredRole(updatedUser, user?.activeRole || 'loan_officer');
			const userWithMenus = await buildUserWithMenus(updatedUser, { preferredRole: activeRole, reuseExistingMenus: true });
			setUser(userWithMenus);
			clearLoanOfficerOnboardingFallback();
			setPendingSocialRegistration(false);
			if (!suppressVerificationHold && isLoanOfficerPending(userWithMenus)) {
				handleVerificationHold(userWithMenus, { redirectHome: false });
				return;
			}
			if (!suppressVerificationHold) {
				maybeShowLoanOfficerVerificationNotice(userWithMenus, activeRole);
			}
			maybeShowLoanOfficerAccountNotice(userWithMenus, activeRole);
			if (suppressRedirect) {
				return { status: 'ok', user: userWithMenus };
			}
			const redirectPath = getLoanOfficerRedirectPath(userWithMenus, { fallback: '/share-invites' }) || '/';
			router.push(redirectPath);
			return { status: 'ok', user: userWithMenus };
		} catch (error) {
			console.error('Error updating profile:', error);
			throw error;
		}
	};

	const completeAgentProfile = async (formData, options = {}) => {
		const { suppressRedirect = false, suppressVerificationHold = false } = options;
		const nameParts = formData.fullName.trim().split(/\s+/);
		const firstName = nameParts[0] || '';
		const lastName = nameParts.length > 1 ? nameParts.slice(1).join(' ') : '';
		try {
			const res = await PricingAPI.post('/complete-loan-officer-profile/', {
				first_name: firstName,
				last_name: lastName,
				phone: formData.phone,
				dre_number: formData.dreNumber,
				dre_expiry: formData.dreExpiry,
				nmls_id: formData.nmlsId,
				business_address: formData.businessAddress,
				company_name: formData.companyName,
				product_slug: PRODUCT_MENU_SLUG,
			});
			const updatedUser = res.data.user;
			const activeRole = resolvePreferredRole(updatedUser, user?.activeRole || 'loan_officer');
			const userWithMenus = await buildUserWithMenus(updatedUser, { preferredRole: activeRole, reuseExistingMenus: true });
			setUser(userWithMenus);
			clearLoanOfficerOnboardingFallback();
			setPendingSocialRegistration(false);
			if (!suppressVerificationHold && isLoanOfficerPending(userWithMenus)) {
				handleVerificationHold(userWithMenus, { redirectHome: false });
				return;
			}
			if (!suppressVerificationHold) {
				maybeShowLoanOfficerVerificationNotice(userWithMenus, activeRole);
			}
			maybeShowLoanOfficerAccountNotice(userWithMenus, activeRole);
			if (suppressRedirect) {
				return { status: 'ok', user: userWithMenus };
			}
			const redirectPath = getLoanOfficerRedirectPath(userWithMenus, { fallback: '/share-invites' }) || '/';
			router.push(redirectPath);
			return { status: 'ok', user: userWithMenus };

		} catch (error) {
			console.error('Error completing profile:', error);

			// If profile already exists, fall back to update path
			if (error.response?.data?.error === 'Profile already exists') {
				return updateAgentProfile(formData, options);
			}

			// Handle different types of errors
			if (error.response) {
				// Server responded with error status
				const errorMessage = error.response.data?.error || 'Failed to complete profile';
				const errorDetail = error.response.data?.detail;

				// Optional: Show error message to user
				// toast.error(errorDetail || errorMessage);
				console.error('Server error:', errorMessage, errorDetail);
			} else if (error.request) {
				// Network error
				console.error('Network error:', error.request);
				// toast.error('Network error. Please check your connection.');
			} else {
				// Other error
				console.error('Unexpected error:', error.message);
				// toast.error('An unexpected error occurred.');
			}
			throw error;
		}
	};

	const applyOnboardingPlan = async ({ planId, billingCycle = 'monthly', registrationType = 'organization', companyName = '', contactName = '', billingEmail = '' }, options = {}) => {
		const {
			suppressRedirect = false,
			forceVerificationHold = false,
			suppressVerificationHold = false,
		} = options;
		try {
			const workspaceId =
				user?.workspace_id ||
				user?.workspace?.id ||
				user?.organization?.workspace_id ||
				user?.subscription_context?.workspace_id ||
				user?.client_id;
			const res = await PricingAPI.post('/api/billing/onboarding/apply-plan/', {
				plan_id: planId,
				workspace_id: workspaceId,
				product_slugs: [PRODUCT_MENU_SLUG],
				billing_cycle: billingCycle,
				onboarding_type: registrationType,
				company_name: companyName,
				contact_name: contactName,
				billing_email: billingEmail || user?.email || '',
			});

			const updatedUser = res.data?.user || user;
			const activeRole = resolvePreferredRole(updatedUser, user?.activeRole || updatedUser?.activeRole || null);
			const userWithMenus = await buildUserWithMenus(updatedUser, { preferredRole: activeRole, reuseExistingMenus: true });
			setUser(userWithMenus);
			setPendingSocialRegistration(false);
			clearVerificationNotice();

			const companyPending = isCompanyPending(userWithMenus);
			const loanOfficerPending = isLoanOfficerPending(userWithMenus);
			const billingPendingVerification = userWithMenus?.subscription_context?.billing_status === 'pending_verification';
			const shouldHoldForVerification = forceVerificationHold || billingPendingVerification || companyPending || loanOfficerPending;
			if (shouldHoldForVerification) {
				const verificationMessage = registrationType === 'organization'
					? 'Your profile is under verification. Billing will start after your company profile is verified.'
					: 'Your profile is under verification. Billing will start after your profile is verified.';

				if (suppressVerificationHold) {
					return { status: 'verification-hold', ...res.data, user: userWithMenus };
				}

				if (companyPending) {
					showCompanyVerificationPopup(getCompanyVerificationStatus(userWithMenus), {
						email: userWithMenus?.email,
						note: getCompanyVerificationNote(userWithMenus),
						redirectTo: '/',
						clearAuthOnClose: true,
						customMessage: verificationMessage,
						customTitle: 'Verification in progress',
					});
					return { status: 'verification-hold', ...res.data, user: userWithMenus };
				}

				showVerificationPopup(getVerificationStatus(userWithMenus) || 'pending', {
					email: userWithMenus?.email,
					note: getVerificationNote(userWithMenus),
					redirectTo: '/',
					clearAuthOnClose: true,
					customMessage: verificationMessage,
					customTitle: 'Verification in progress',
				});
				return { status: 'verification-hold', ...res.data, user: userWithMenus };
			}

			if (suppressRedirect) {
				return { status: 'ok', ...res.data, user: userWithMenus };
			}

			const isClientAdmin = userWithMenus?.role?.includes?.('client_admin');
			const redirectPath = isClientAdmin
				? '/admin-onboarding'
				: (getLoanOfficerRedirectPath(userWithMenus, { fallback: '/share-invites' }) || '/dashboard');
			router.push(redirectPath);
			return { status: 'ok', ...res.data, user: userWithMenus };
		} catch (error) {
			console.error('Error applying onboarding plan:', error);
			throw error;
		}
	};

	useEffect(() => {
		if (typeof window === 'undefined' || onboardingCheckoutFinalizerRef.current) return;

		const currentUrl = new URL(window.location.href);
		if (currentUrl.searchParams.get('checkout_context') !== 'onboarding') return;

		const checkoutStatus = currentUrl.searchParams.get('stripe_demo_status');
		const sessionId = currentUrl.searchParams.get('session_id');

		if (checkoutStatus === 'cancelled') {
			localStorage.removeItem(ONBOARDING_CHECKOUT_STORAGE_KEY);
			clearOnboardingCheckoutReturnParams();
			return;
		}

		if (checkoutStatus !== 'success' || !sessionId) return;

		const rawPendingCheckout = localStorage.getItem(ONBOARDING_CHECKOUT_STORAGE_KEY);
		if (!rawPendingCheckout) return;

		let pendingCheckout = null;
		try {
			pendingCheckout = JSON.parse(rawPendingCheckout);
		} catch (_error) {
			localStorage.removeItem(ONBOARDING_CHECKOUT_STORAGE_KEY);
			clearOnboardingCheckoutReturnParams();
			return;
		}

		if (!pendingCheckout?.planId) return;

		onboardingCheckoutFinalizerRef.current = true;

		const finalizeOnboardingCheckout = async () => {
			try {
				await PricingAPI.post('/api/billing/demo-checkout/confirm/', {
					session_id: sessionId,
				});
				await applyOnboardingPlan({
					planId: pendingCheckout.planId,
					billingCycle: pendingCheckout.billingCycle || 'monthly',
					registrationType: pendingCheckout.registrationType || 'individual',
					companyName: pendingCheckout.companyName || '',
					contactName: pendingCheckout.contactName || '',
					billingEmail: pendingCheckout.billingEmail || '',
				}, {
					suppressRedirect: true,
					forceVerificationHold: true,
				});
				localStorage.removeItem(ONBOARDING_CHECKOUT_STORAGE_KEY);
				clearOnboardingCheckoutReturnParams();
			} catch (error) {
				onboardingCheckoutFinalizerRef.current = false;
				console.error('Error finalizing onboarding checkout:', error);
			}
		};

		finalizeOnboardingCheckout();
	}, [applyOnboardingPlan]);

	const clearAuthState = () => {
		try {
			localStorage.removeItem('accessToken');
			localStorage.removeItem('refreshToken');
			localStorage.removeItem('selectedRole');
		} catch (err) {
			console.error('Error clearing auth tokens:', err);
		}
		setUser(null);
	};

	const discardPendingSocialRegistration = async () => {
		if (!pendingSocialRegistration) return false;
		const token = typeof window !== 'undefined' ? localStorage.getItem('accessToken') : null;
		if (!token) {
			setPendingSocialRegistration(false);
			clearAuthState();
			return false;
		}
		try {
			await API.post('/discard-social-registration/');
		} catch (error) {
			console.error('Error discarding social registration:', error);
		} finally {
			setPendingSocialRegistration(false);
			clearAuthState();
		}
		return true;
	};

	// Logout function
	async function logout() {
		try {
			// const res = await API.post('/logout/');
			setPendingSocialRegistration(false);
			switchTheme('light');
			clearAuthState();
			if (typeof window !== 'undefined') {
				localStorage.setItem('app-theme', 'light');
				document.body.style.width = '';
				document.body.style.minWidth = '';
				document.body.style.maxWidth = '';
				document.body.style.overflow = '';
				document.body.style.overflowX = '';
				document.body.style.cursor = '';
				document.body.style.userSelect = '';
				document.documentElement.style.width = '';
				document.documentElement.style.minWidth = '';
				document.documentElement.style.maxWidth = '';
			}
			router.replace('/');
		} catch (err) {
			console.error('Logout failed:', err);
			// } finally {
			// 	setLoading(false);
		}
	}

	if (loading) {
		return <Loading />;
	}

	const values = {
		user, setUser, loading, CategoryList,
		login, socialLoginWithToken, socialLoginWithTokenForAgent,
		register, agentRegister, completeAgentProfile, completeOrganizationProfile, applyOnboardingPlan, logout,
		showAccessRequiredPopup,
		discardPendingSocialRegistration,
		updateAgentProfile,
		cancelLoanOfficerOnboarding,
		getLoanOfficerOnboardingFallbackRole,
		roleSelect,
		isDokrunchAdmin,
		canManageAiDocumentWorkflows,
		sideBarOpen, setSideBarOpen,
		isChartsVisible, setIsChartsVisible,
		defaultMenu
	}

	const handleNoticeClose = (notice, clearNotice) => {
		const redirectTarget = notice?.redirectTo;
		const shouldClearAuth = Boolean(notice?.clearAuthOnClose);
		clearNotice(null);
		if (shouldClearAuth) {
			try {
				localStorage.removeItem('accessToken');
				localStorage.removeItem('refreshToken');
				localStorage.removeItem('selectedRole');
			} catch (e) {
				console.error('Error clearing auth tokens:', e);
			}
			setUser(null);
		}
		if (redirectTarget) {
			router.replace(redirectTarget);
		}
	};

	const renderNoticeModal = (notice, clearNotice) => (
		<div style={{
			position: 'fixed',
			inset: 0,
			backgroundColor: 'rgba(15, 23, 42, 0.45)',
			display: 'flex',
			alignItems: 'center',
			justifyContent: 'center',
			zIndex: 1000
		}}>
			<div style={{
				background: '#ffffff',
				borderRadius: '16px',
				boxShadow: '0 20px 60px rgba(0,0,0,0.25)',
				maxWidth: '520px',
				width: '90%',
				padding: '28px',
				display: 'grid',
				gap: '16px',
				fontFamily: 'Inter, system-ui, sans-serif'
			}}>
				<div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
					<h3 style={{ margin: 0, fontSize: '20px', fontWeight: 700, color: '#0f172a' }}>
						{notice.title}
					</h3>
					<button
						onClick={() => handleNoticeClose(notice, clearNotice)}
						style={{
							background: 'transparent',
							border: 'none',
							fontSize: '18px',
							cursor: 'pointer',
							color: '#334155'
						}}
						aria-label="Close"
					>
						×
					</button>
				</div>
				<div style={{ display: 'grid', gap: '8px' }}>
					<p style={{ margin: 0, color: '#334155', lineHeight: 1.6, whiteSpace: 'pre-line' }}>
						{notice.message}
						{notice.email && (
							<>
								{' '}We will email you at{' '}
								<span style={{ color: '#2563eb', fontWeight: 700 }}>{notice.email}</span>{' '}
								as soon as verification is complete.
							</>
						)}
						{notice.showSupportEmail && (
							<>
								{' '}
								<span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
									<svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
										<path d="M3 8l9 6 9-6" stroke="#2563eb" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
										<rect x="4" y="5" width="16" height="14" rx="2" stroke="#2563eb" strokeWidth="1.6" />
									</svg>
									<span style={{ color: '#334155' }}>Need help?</span>
									<a href="mailto:support@aurus.ai" style={{ color: '#2563eb', textDecoration: 'none', fontWeight: 700 }}>
										support@aurus.ai
									</a>
								</span>
							</>
							)}
						</p>
						{notice.note && (
							<div style={{
								background: '#eff6ff',
								border: '1px solid #bfdbfe',
								borderRadius: '12px',
								padding: '12px 14px',
								color: '#1e3a8a'
							}}>
								<div style={{ fontSize: '12px', fontWeight: 700, letterSpacing: '0.02em', textTransform: 'uppercase', marginBottom: '4px' }}>
									Verification note
								</div>
								<div style={{ fontSize: '14px', lineHeight: 1.6, whiteSpace: 'pre-line' }}>
									{notice.note}
								</div>
							</div>
						)}
					</div>
				<div style={{ display: 'flex', justifyContent: 'flex-end' }}>
					<button
						onClick={() => handleNoticeClose(notice, clearNotice)}
						style={{
							background: '#0f172a',
							color: '#fff',
							border: 'none',
							borderRadius: '10px',
							padding: '10px 18px',
							fontWeight: 600,
							cursor: 'pointer'
						}}
					>
						Got it
					</button>
				</div>
			</div>
		</div>
	);

	return (
		<AuthContext.Provider value={values}>
			{children}
			{unsupportedNotice && (
				<div style={{
					position: 'fixed',
					inset: 0,
					backgroundColor: 'rgba(15, 23, 42, 0.45)',
					display: 'flex',
					alignItems: 'center',
					justifyContent: 'center',
					zIndex: 1000
				}}>
					<div style={{
						background: '#ffffff',
						borderRadius: '16px',
						boxShadow: '0 20px 60px rgba(0,0,0,0.25)',
						maxWidth: '520px',
						width: '90%',
						padding: '28px',
						display: 'grid',
						gap: '16px',
						fontFamily: 'Inter, system-ui, sans-serif'
					}}>
						<div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
							<h3 style={{ margin: 0, fontSize: '20px', fontWeight: 700, color: '#0f172a' }}>
								{unsupportedNotice.title}
							</h3>
							<button
								onClick={closeUnsupportedPopup}
								style={{
									background: 'transparent',
									border: 'none',
									fontSize: '18px',
									cursor: 'pointer',
									color: '#334155'
								}}
								aria-label="Close"
							>
								×
							</button>
						</div>
						<div style={{ display: 'grid', gap: '8px' }}>
							<p style={{ margin: 0, color: '#334155', lineHeight: 1.6, whiteSpace: 'pre-line' }}>
								{canManageAiDocumentWorkflows()
									? unsupportedNotice.message
									: 'This document is currently unsupported by the AI workflow. Your loan officer can review and route it from their side.'}
							</p>
							{unsupportedNotice.fileName && (
								<p style={{ margin: 0, color: '#475569', fontSize: '14px' }}>
									File: <span style={{ color: '#0f172a', fontWeight: 600 }}>{unsupportedNotice.fileName}</span>
								</p>
							)}
							{unsupportedNotice.documentType && (
								<p style={{ margin: 0, color: '#475569', fontSize: '14px' }}>
									Detected type: <span style={{ color: '#0f172a', fontWeight: 600 }}>{unsupportedNotice.documentType}</span>
								</p>
							)}
							{unsupportedError && (
								<p style={{ margin: 0, color: '#b91c1c', fontWeight: 600 }}>
									{unsupportedError}
								</p>
							)}
							{unsupportedSuccess && (
								<p style={{ margin: 0, color: '#166534', fontWeight: 600 }}>
									Ticket created. We will review this document.
								</p>
							)}
						</div>
						<div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
							<button
								onClick={closeUnsupportedPopup}
								style={{
									background: 'transparent',
									color: '#334155',
									border: '1px solid #cbd5e1',
									borderRadius: '10px',
									padding: '10px 18px',
									fontWeight: 600,
									cursor: 'pointer'
								}}
							>
								Close
							</button>
							{canManageAiDocumentWorkflows() && (
								<button
									onClick={handleCreateUnsupportedTicket}
									disabled={!unsupportedNotice.fileID || unsupportedSubmitting || unsupportedSuccess}
									style={{
										background: '#0f172a',
										color: '#fff',
										border: 'none',
										borderRadius: '10px',
										padding: '10px 18px',
										fontWeight: 600,
										cursor: unsupportedSubmitting || unsupportedSuccess ? 'not-allowed' : 'pointer',
										opacity: unsupportedSubmitting || unsupportedSuccess ? 0.6 : 1
									}}
								>
									{unsupportedSubmitting ? 'Creating...' : 'Create ticket'}
								</button>
							)}
						</div>
					</div>
				</div>
			)}
			{verificationNotice && renderNoticeModal(verificationNotice, setVerificationNotice)}
			{!verificationNotice && accessRequiredNotice && renderNoticeModal(accessRequiredNotice, setAccessRequiredNotice)}
			{!verificationNotice && !accessRequiredNotice && loanOfficerAccountNotice && renderNoticeModal(loanOfficerAccountNotice, setLoanOfficerAccountNotice)}
			{!verificationNotice && !accessRequiredNotice && !loanOfficerAccountNotice && loanOfficerNotice && renderNoticeModal(loanOfficerNotice, setLoanOfficerNotice)}
		</AuthContext.Provider>
	);
}
