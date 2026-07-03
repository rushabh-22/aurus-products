const ENV = (typeof import.meta !== 'undefined' && import.meta.env) || {}
const PROD_KEY = 'aurus_admin_product'

function trimBase(value) {
  return value ? String(value).trim().replace(/\/+$/, '') : ''
}

function runtimeDefaultApiBase() {
  if (typeof window === 'undefined') return ''
  const { hostname, port } = window.location
  if (!['localhost', '127.0.0.1'].includes(hostname)) return ''
  return port ? `http://${hostname}:8000` : ''
}

const API_BASE = trimBase(
  ENV.VITE_COMMON_SERVICES_API ||
    ENV.VITE_API_BASE_URL ||
    ENV.VITE_API_URL ||
    runtimeDefaultApiBase() ||
    '',
)

const ADMIN_ACCESS_KEY = 'aurus_admin.access'
const ADMIN_REFRESH_KEY = 'aurus_admin.refresh'
export const AUTH_EXPIRED_EVENT = 'aurus-admin-auth-expired'
const refreshRequests = new Map()

function defaultProductSlug() {
  return String(ENV.VITE_DEFAULT_PRODUCT || 'loan').trim().toLowerCase()
}

function normalizeProductSlug(productSlug) {
  const slug = String(productSlug || '').trim().toLowerCase()
  return slug === 'concord' ? 'loan' : slug
}

function currentProductSlug() {
  if (typeof window === 'undefined') return defaultProductSlug()
  return normalizeProductSlug(localStorage.getItem(PROD_KEY) || defaultProductSlug())
}

function inferProductSlug(path, explicitProductSlug = '') {
  if (explicitProductSlug) return String(explicitProductSlug).trim().toLowerCase()

  const productMatch =
    String(path).match(/\/api\/platform-admin\/products\/([^/?#]+)/) ||
    String(path).match(/\/api\/products\/([^/?#]+)/)
  if (productMatch) return normalizeProductSlug(decodeURIComponent(productMatch[1]))

  const queryStart = String(path).indexOf('?')
  if (queryStart >= 0) {
    const query = new URLSearchParams(String(path).slice(queryStart + 1))
    const productSlug = query.get('product_slug') || query.get('product')
    if (productSlug) return normalizeProductSlug(productSlug)
  }

  return currentProductSlug()
}

function apiBaseFor() {
  return API_BASE
}

function tokenStorageKey(productSlug, suffix) {
  return `aurus_admin.${productSlug}.${suffix}`
}

function baseStorageKey(apiBase, suffix) {
  return `aurus_admin.api.${btoa(apiBase).replace(/=+$/, '')}.${suffix}`
}

function authStorageKeys(productSlug, apiBase, suffix) {
  const slug = String(productSlug || currentProductSlug()).trim().toLowerCase()
  return [
    tokenStorageKey(slug, suffix),
    apiBase ? baseStorageKey(apiBase, suffix) : '',
    suffix === 'access' ? ADMIN_ACCESS_KEY : ADMIN_REFRESH_KEY,
    `loan.${suffix}`,
    `nexus.${suffix}`,
    `concord.${suffix}`,
    `provenza.${suffix}`,
    suffix,
    `${suffix}_token`,
    `${suffix}Token`,
  ].filter(Boolean)
}

function readToken(productSlug = '', apiBase = '') {
  if (typeof window === 'undefined') return ''

  const query = new URLSearchParams(window.location.search)
  const slug = String(productSlug || currentProductSlug()).trim().toLowerCase()
  const keys = [
    ...authStorageKeys(slug, apiBase, 'access'),
    'token',
    'authToken',
    'jwt',
  ]

  const queryToken = query.get('access') || query.get('access_token') || ''
  if (queryToken) return queryToken

  for (const k of keys) {
    const fromStorage = localStorage.getItem(k) || sessionStorage.getItem(k)
    if (fromStorage) return fromStorage
  }

  return ''
}

function readRefreshToken(productSlug = '', apiBase = '') {
  if (typeof window === 'undefined') return ''

  for (const k of authStorageKeys(productSlug, apiBase, 'refresh')) {
    const fromStorage = localStorage.getItem(k) || sessionStorage.getItem(k)
    if (fromStorage) return fromStorage
  }

  return ''
}

function storeTokens(payload, productSlug = '', apiBase = '') {
  if (typeof window === 'undefined') return
  const slug = String(productSlug || currentProductSlug()).trim().toLowerCase()
  if (payload?.access) {
    localStorage.setItem(ADMIN_ACCESS_KEY, payload.access)
    if (slug) localStorage.setItem(tokenStorageKey(slug, 'access'), payload.access)
    if (apiBase) localStorage.setItem(baseStorageKey(apiBase, 'access'), payload.access)
  }
  if (payload?.refresh) {
    localStorage.setItem(ADMIN_REFRESH_KEY, payload.refresh)
    if (slug) localStorage.setItem(tokenStorageKey(slug, 'refresh'), payload.refresh)
    if (apiBase) localStorage.setItem(baseStorageKey(apiBase, 'refresh'), payload.refresh)
  }
}

function notifyAuthExpired() {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent(AUTH_EXPIRED_EVENT))
}

function removeStoredAuthKeys(storage) {
  if (!storage) return
  Object.keys(storage).forEach((key) => {
    if (
      key === ADMIN_ACCESS_KEY ||
      key === ADMIN_REFRESH_KEY ||
      key.startsWith('aurus_admin.api.') ||
      /^aurus_admin\.[^.]+\.(access|refresh)$/.test(key) ||
      /^(loan|nexus|concord|provenza)\.(access|refresh)$/.test(key) ||
      ['access', 'access_token', 'accessToken', 'refresh', 'refresh_token', 'refreshToken', 'token', 'authToken', 'jwt'].includes(key)
    ) {
      storage.removeItem(key)
    }
  })
}

function toQuery(params) {
  if (!params) return ''
  const qp = new URLSearchParams()
  Object.entries(params).forEach(([k, v]) => {
    if (v === undefined || v === null || v === '') return
    qp.set(k, String(v))
  })
  const q = qp.toString()
  return q ? `?${q}` : ''
}

async function fetchAtBase(apiBase, path, options = {}, token = '') {
  const url = `${apiBase}${path.startsWith('/') ? path : `/${path}`}`
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  }
  if (token) headers.Authorization = `Bearer ${token}`

  const response = await fetch(url, {
    method: options.method || 'GET',
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
  })

  const payloadText = await response.text()
  let payload = null
  try {
    payload = payloadText ? JSON.parse(payloadText) : null
  } catch {
    payload = payloadText
  }

  return { response, payload }
}

async function refreshAccessToken(productSlug = '', apiBase = '') {
  const slug = normalizeProductSlug(productSlug || currentProductSlug())
  const base = apiBase || apiBaseFor(slug)
  const refresh = readRefreshToken(slug, base)
  if (!refresh) return ''

  const cacheKey = `${base}|${slug}`
  if (!refreshRequests.has(cacheKey)) {
    const refreshRequest = (async () => {
      const { response, payload } = await fetchAtBase(
        base,
        '/api/auth/token/refresh/',
        {
          method: 'POST',
          auth: false,
          body: { refresh },
          productSlug: slug,
        },
      )
      if (!response.ok || !payload?.access) {
        throw new Error((payload && (payload.detail || payload.error)) || 'Admin session expired.')
      }
      storeTokens(payload, slug, base)
      return payload.access
    })().finally(() => {
      refreshRequests.delete(cacheKey)
    })

    refreshRequests.set(cacheKey, refreshRequest)
  }

  return refreshRequests.get(cacheKey)
}

export async function requestAtBase(apiBase, path, options = {}) {
  const productSlug = inferProductSlug(path, options.productSlug)
  const skipAuth = options.auth === false
  let token = skipAuth ? '' : readToken(productSlug, apiBase)
  let { response, payload } = await fetchAtBase(apiBase, path, options, token)

  if (response.status === 401 && !skipAuth && !options._retry) {
    try {
      token = await refreshAccessToken(productSlug, apiBase)
      if (token) {
        ;({ response, payload } = await fetchAtBase(
          apiBase,
          path,
          { ...options, _retry: true },
          token,
        ))
      } else {
        clearAdminToken()
        notifyAuthExpired()
      }
    } catch {
      clearAdminToken()
      notifyAuthExpired()
    }
  }

  if (response.status === 401 && !skipAuth) {
    clearAdminToken()
    notifyAuthExpired()
  }

  if (typeof payload === 'string' && /<(!doctype html|html)[\s>]/i.test(payload.slice(0, 200))) {
    const err = new Error('Aurus Admin API returned the frontend HTML instead of JSON. Rebuild the admin frontend with COMMON_SERVICES_PUBLIC_API_URL, or use the nginx /api proxy.')
    err.status = response.status
    err.payload = payload
    throw err
  }

  if (!response.ok) {
    const message =
      (payload && (payload.detail || payload.error)) ||
      `Request failed with ${response.status}`
    const err = new Error(message)
    err.status = response.status
    err.payload = payload
    throw err
  }

  return payload
}

async function request(path, options = {}) {
  const productSlug = inferProductSlug(path, options.productSlug)
  return requestAtBase(apiBaseFor(productSlug), path, { ...options, productSlug })
}

export function apiGet(path, options = {}) {
  return request(path, { ...options, method: 'GET' })
}

export function apiPost(path, body, options = {}) {
  return request(path, { ...options, method: 'POST', body })
}

export function apiPatch(path, body, options = {}) {
  return request(path, { ...options, method: 'PATCH', body })
}

export function apiDelete(path, options = {}) {
  return request(path, { ...options, method: 'DELETE' })
}

export function hasAdminToken() {
  const productSlug = currentProductSlug()
  return !!readToken(productSlug, apiBaseFor(productSlug))
}

export function clearAdminToken() {
  if (typeof window === 'undefined') return
  removeStoredAuthKeys(localStorage)
  removeStoredAuthKeys(sessionStorage)
}

export async function loginAdmin(identifier, password) {
  const productSlug = currentProductSlug()
  const apiBase = apiBaseFor(productSlug)
  const payload = await requestAtBase(apiBase, '/api/auth/login/', {
    method: 'POST',
    auth: false,
    body: { identifier, password },
    productSlug,
  })
  storeTokens(payload, productSlug, apiBase)
  return payload
}

export function ensureAdminSession() {
  const productSlug = currentProductSlug()
  return apiGet('/api/auth/session/', { productSlug })
}

export function platformProductDetail(slug) {
  return apiGet(`/api/platform-admin/products/${encodeURIComponent(slug)}/`, { productSlug: slug })
}

export function createPlatformRole(slug, payload) {
  return apiPost(`/api/platform-admin/products/${encodeURIComponent(slug)}/roles/`, payload, { productSlug: slug })
}

export function updatePlatformRole(slug, code, payload) {
  return apiPatch(
    `/api/platform-admin/products/${encodeURIComponent(slug)}/roles/${encodeURIComponent(code)}/`,
    payload,
    { productSlug: slug },
  )
}

export function deletePlatformRole(slug, code) {
  return apiDelete(
    `/api/platform-admin/products/${encodeURIComponent(slug)}/roles/${encodeURIComponent(code)}/`,
    { productSlug: slug },
  )
}

export function createPlatformMenu(slug, payload) {
  return apiPost(`/api/platform-admin/products/${encodeURIComponent(slug)}/menus/`, payload, { productSlug: slug })
}

export function updatePlatformMenu(slug, code, payload) {
  return apiPatch(
    `/api/platform-admin/products/${encodeURIComponent(slug)}/menus/${encodeURIComponent(code)}/`,
    payload,
    { productSlug: slug },
  )
}

export function deletePlatformMenu(slug, code) {
  return apiDelete(
    `/api/platform-admin/products/${encodeURIComponent(slug)}/menus/${encodeURIComponent(code)}/`,
    { productSlug: slug },
  )
}

export function listPlatformPlans(productSlug) {
  return apiGet(`/api/platform-admin/plans/${toQuery({ product_slug: productSlug, _ts: Date.now() })}`, { productSlug })
}

export function listPlatformPlanVersions(productSlug, planId) {
  return apiGet(`/api/platform-admin/plans/${encodeURIComponent(planId)}/versions/${toQuery({ product_slug: productSlug, _ts: Date.now() })}`, { productSlug })
}

export function createPlatformPlan(productSlug, payload) {
  return apiPost('/api/platform-admin/plans/', payload, { productSlug })
}

export function updatePlatformPlan(productSlug, planId, payload) {
  return apiPatch(`/api/platform-admin/plans/${encodeURIComponent(planId)}/`, payload, { productSlug })
}

export function deletePlatformPlan(productSlug, planId) {
  return apiDelete(`/api/platform-admin/plans/${encodeURIComponent(planId)}/${toQuery({ product_slug: productSlug })}`, { productSlug })
}

export function listLoanOfficers(filterStatus) {
  const productSlug = currentProductSlug()
  return apiGet(`/api/auth/loan-officers/${toQuery({ verification_status: filterStatus })}`, { productSlug })
}

export function patchLoanOfficerVerification(userId, payload) {
  const productSlug = currentProductSlug()
  return apiPatch(`/api/auth/update-verification-status/${encodeURIComponent(userId)}/`, payload, { productSlug })
}

export function listCompanies(params) {
  const productSlug = (params && (params.product_slug || params.product)) || currentProductSlug()
  return apiGet(
    `/api/platform-admin/companies/${toQuery({ ...(params || {}), product_slug: productSlug })}`,
    { productSlug },
  )
}

export function getCompany(workspaceId) {
  const productSlug = currentProductSlug()
  return apiGet(`/api/platform-admin/companies/${encodeURIComponent(workspaceId)}/`, { productSlug })
}

export function validateProvenzaCompany(workspaceId, payload) {
  return apiPost(`/api/products/provenza/companies/${encodeURIComponent(workspaceId)}/validate/`, payload, { productSlug: 'provenza' })
}

export function platformCompanyApproval(workspaceId, payload) {
  const productSlug = currentProductSlug()
  return apiPost(
    `/api/platform-admin/companies/${encodeURIComponent(workspaceId)}/approval/`,
    {
      ...(payload || {}),
      product_slug: (payload && payload.product_slug) || productSlug,
      product_slugs: (payload && payload.product_slugs) || [productSlug],
    },
    { productSlug },
  )
}
