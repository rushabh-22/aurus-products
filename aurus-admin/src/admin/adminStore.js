/* adminStore.js — bridges the vanilla Store (store.js) into the React app and
   ports the per-user preference / product-context helpers from admin-shell.js. */
import './store.js' // side-effect: registers window.Store (seeds localStorage)
import './icons.js' // side-effect: registers window.AurusIcons

export const Store = window.Store

/* Names of every registered AurusIcons glyph (for the icon picker). */
export function iconNames() {
  return window.AurusIcons ? window.AurusIcons.names() : []
}

/* The product currently in config context (rail footer switcher). */
export function productObj() {
  return Store.product(getProduct())
}

/* $1,234 style money formatter (ported from Shell.money). */
export function money(n) {
  return '$' + Number(n || 0).toLocaleString('en-US')
}

const PROD_KEY = 'aurus_admin_product'
const PROD_DEFAULT_MARKER_KEY = 'aurus_admin_product_default_marker'
const PREF_KEY = 'aurus_admin_prefs'
const DEFAULT_PRODUCT =
  (import.meta.env && import.meta.env.VITE_DEFAULT_PRODUCT
    ? import.meta.env.VITE_DEFAULT_PRODUCT
    : 'loan'
  ).trim()
const DEFAULT_PRODUCT_SLUG = String(DEFAULT_PRODUCT || 'loan').trim().toLowerCase() === 'concord'
  ? 'loan'
  : String(DEFAULT_PRODUCT || 'loan').trim().toLowerCase()

export function getProduct() {
  const products = Store.products()
  const defaultProduct = products.find((p) => p.id === DEFAULT_PRODUCT_SLUG) || products[0]
  const defaultProductId = defaultProduct ? defaultProduct.id : ''
  const marker = localStorage.getItem(PROD_DEFAULT_MARKER_KEY)

  if (defaultProductId && marker !== defaultProductId) {
    localStorage.setItem(PROD_KEY, defaultProductId)
    localStorage.setItem(PROD_DEFAULT_MARKER_KEY, defaultProductId)
    return defaultProductId
  }

  const saved = localStorage.getItem(PROD_KEY)
  if (saved && products.some((p) => p.id === saved)) return saved
  return defaultProductId
}
export function setProduct(id) {
  localStorage.setItem(PROD_KEY, id)
}

export function getPrefs() {
  try {
    const r = localStorage.getItem(PREF_KEY)
    if (r) return JSON.parse(r)
  } catch {
    /* ignore */
  }
  return { railCollapsed: false, landing: 'index.html', sections: {} }
}
export function setPrefs(p) {
  try {
    localStorage.setItem(PREF_KEY, JSON.stringify(p))
  } catch {
    /* ignore */
  }
}
export function setPref(k, v) {
  const p = getPrefs()
  p[k] = v
  setPrefs(p)
}
export function sectionOpen(label) {
  return getPrefs().sections[label] !== false
}
export function setSectionOpen(label, open) {
  const p = getPrefs()
  p.sections = p.sections || {}
  p.sections[label] = open
  setPrefs(p)
}
