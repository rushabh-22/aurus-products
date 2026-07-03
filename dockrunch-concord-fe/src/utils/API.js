import axios from "axios";
import router from 'next/router';

const normalizeBaseUrl = (value) => String(value || '').trim().replace(/\/+$/, '');
const commonServicesBaseURL = normalizeBaseUrl(
    process.env.NEXT_PUBLIC_COMMON_SERVICES_API_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    process.env.NEXT_PUBLIC_PRICING_API_URL ||
    'http://localhost:8000'
);
const baseURL = commonServicesBaseURL;
const appendApiPath = (value, apiPath) => {
    const base = normalizeBaseUrl(value);
    if (!base) return apiPath;
    return base.endsWith(apiPath) ? base : `${base}${apiPath}`;
};

const pricingBaseURL = commonServicesBaseURL;
const authBaseURL = appendApiPath(commonServicesBaseURL, '/api/legacy-auth');

const LEGACY_AUTH_PATHS = [
    '/check-auth/',
    '/get-menus-by-role/',
    '/update-logo/',
    '/complete-loan-officer-profile/',
    '/loan-officer-profile/',
    '/client-users/',
    '/client-metrics/',
    '/client-seat-limit/',
    '/loan-officers/',
    '/verification-status/',
    '/update-verification-status/',
];

const LEGACY_CORE_PATHS = [
    '/get-categories/',
    '/get-loans/',
    '/get-loan/',
    '/save-form-data/',
    '/reset-loan-application/',
    '/register-upload/',
    '/check-status/',
    '/get-results/',
    '/assign-category/',
    '/verify-identities/',
    '/update-document-status/',
    '/bulk-update-document-status/',
    '/update-raw-data/',
    '/delete-file-loan-data/',
    '/delete-file/',
    '/bulk-delete-files/',
    '/unsupported-documents/',
];

const rewriteSharedBackendPath = (config) => {
    const rawUrl = String(config.url || '');
    if (!rawUrl || /^https?:\/\//i.test(rawUrl) || rawUrl.startsWith('/api/')) return config;

    const path = rawUrl.startsWith('/') ? rawUrl : `/${rawUrl}`;
    if (LEGACY_AUTH_PATHS.some((prefix) => path.startsWith(prefix))) {
        config.url = `/api/legacy-auth${path}`;
    } else if (LEGACY_CORE_PATHS.some((prefix) => path.startsWith(prefix))) {
        config.url = `/api/core${path}`;
    }
    return config;
};

const attachAuthToken = (config) => {
    config.headers = config.headers || {};
    const token = typeof window !== 'undefined' ? localStorage.getItem('accessToken') : null;
    if (token) {
        config.headers['Authorization'] = `Bearer ${token}`;
    }
    return config;
};

export const AuthAPI = axios.create({
    baseURL: authBaseURL,
    headers: { 'Content-Type': 'application/json' },
});

export const API = axios.create({
    baseURL,
    headers: { 'Content-Type': 'application/json' },
});

export const PricingAPI = axios.create({
    baseURL: pricingBaseURL,
    headers: { 'Content-Type': 'application/json' },
});

API.interceptors.request.use((config) => attachAuthToken(rewriteSharedBackendPath(config)));
PricingAPI.interceptors.request.use((config) => attachAuthToken(rewriteSharedBackendPath(config)));

export const getPricingBaseUrls = () => Array.from(
    new Set(
        [
            pricingBaseURL,
            baseURL,
            typeof window !== 'undefined' ? window.location.origin : null,
            '',
        ]
            .filter((value) => value !== null && value !== undefined)
            .map((value) => String(value).trim())
            .filter(Boolean)
    )
);

const handleLogout = () => {
    localStorage.removeItem('accessToken');
    localStorage.removeItem('refreshToken');
    // Optional: clear user context if using context
    router.push('/');
};

const createAuthRefreshHandler = (apiClient) => async (error) => {
    const originalRequest = error.config;

    if (
        originalRequest &&
        error.response?.status === 401 &&
        !originalRequest._retry &&
        typeof window !== 'undefined'
    ) {
        originalRequest._retry = true;

        try {
            const refreshToken = localStorage.getItem('refreshToken');
            if (!refreshToken) {
                handleLogout();
                return Promise.reject(error);
            }

            const res = await AuthAPI.post('token/refresh/', {
                refresh: refreshToken,
            });

            const newAccessToken = res.data.access;
            localStorage.setItem('accessToken', newAccessToken);

            // Update the Authorization header and retry original request
            originalRequest.headers['Authorization'] = `Bearer ${newAccessToken}`;
            return apiClient(originalRequest);
        } catch (err) {
            console.error('Token refresh failed:', err);
            handleLogout();
        }
    }

    return Promise.reject(error);
};

// Add response interceptors to handle token refresh
API.interceptors.response.use(response => response, createAuthRefreshHandler(API));
PricingAPI.interceptors.response.use(response => response, createAuthRefreshHandler(PricingAPI));

// export const DocProcessingAPI = axios.create({
//     baseURL: process.env.NEXT_PUBLIC_FASTAPI_SERVICE_URL || 'http://localhost:8001/api/v1/documents',
//     headers: {
//         'Content-Type': 'application/json',
//         'Authorization': `Bearer ${process.env.NEXT_PUBLIC_FASTAPI_AUTH_TOKEN}`
//     }
// });
