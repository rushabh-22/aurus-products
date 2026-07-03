/* Icon.jsx — thin React wrapper over the AurusIcons registry (icons.js).
   AurusIcons.svg(name, size) returns an SVG markup string, so we inject it. */
import './icons.js' // side-effect: registers window.AurusIcons

export default function Icon({ name, size = 18 }) {
  const html = window.AurusIcons ? window.AurusIcons.svg(name, size) : ''
  return <span className="ico-wrap" dangerouslySetInnerHTML={{ __html: html }} />
}

/* Raw markup helper for the navy-rail icon set (railIcons.js SV map). */
export function RawIcon({ html }) {
  return <span className="ico-wrap" dangerouslySetInnerHTML={{ __html: html }} />
}
