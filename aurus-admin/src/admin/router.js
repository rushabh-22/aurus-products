/* router.js — tiny hash-based router (#/<id> or #/<id>/<param>). Avoids a
   dependency for a handful of pages. Rail items navigate by setting the hash. */
import { useEffect, useState } from 'react'

function parse() {
  const raw = window.location.hash.replace(/^#\/?/, '')
  const [id, param] = raw.split('/')
  return { id: id || 'products', param: param || null }
}

export function currentRoute() {
  return parse().id
}

export function currentParam() {
  return parse().param
}

export function navigate(id, param) {
  window.location.hash = '#/' + id + (param ? '/' + param : '')
}

export function useHashRoute() {
  const [state, setState] = useState(parse())
  useEffect(() => {
    const onHash = () => setState(parse())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  return state
}
