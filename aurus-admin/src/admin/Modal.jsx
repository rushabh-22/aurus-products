/* Modal.jsx — React port of Shell.openModal: backdrop + card, Escape to close,
   click-outside to close. Uses the admin.css .adm-modal / .adm-backdrop styles. */
import { useEffect } from 'react'
import Icon from './Icon.jsx'

export default function Modal({ title, wide, children, footer, onClose }) {
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div
      className="adm-backdrop open"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className={'adm-modal' + (wide ? ' wide' : '')}>
        <div className="adm-modal-head">
          <h3>{title}</h3>
          <div className="sp" />
          <button className="adm-iconbtn" aria-label="Close" onClick={onClose}>
            <Icon name="x" size={16} />
          </button>
        </div>
        <div className="adm-modal-body">{children}</div>
        {footer && <div className="adm-modal-foot">{footer}</div>}
      </div>
    </div>
  )
}
