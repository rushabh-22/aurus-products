/* AdminUI.jsx — shared toast + confirm dialog for admin pages, ported from
   Shell.toast / Shell.confirm. Provided once by AdminLayout; pages pull it via
   useAdminUI(). */
import { createContext, useCallback, useContext, useState } from 'react'
import Icon from './Icon.jsx'
import Modal from './Modal.jsx'

const Ctx = createContext(null)

// eslint-disable-next-line react-refresh/only-export-components
export function useAdminUI() {
  return useContext(Ctx)
}

export default function AdminUIProvider({ children }) {
  const [toast, setToast] = useState(null) // { msg, danger }
  const [confirmState, setConfirmState] = useState(null) // { opts, onYes }

  const showToast = useCallback((msg, danger = false) => {
    setToast({ msg, danger })
    setTimeout(() => setToast(null), 2000)
  }, [])

  const confirm = useCallback((opts, onYes) => {
    setConfirmState({ opts, onYes })
  }, [])

  return (
    <Ctx.Provider value={{ toast: showToast, confirm }}>
      {children}

      {toast && (
        <div className="adm-toastwrap">
          <div className="adm-toast">
            <Icon name={toast.danger ? 'x' : 'check'} size={15} />
            <span>{toast.msg}</span>
          </div>
        </div>
      )}

      {confirmState && (
        <Modal
          title={confirmState.opts.title || 'Please confirm'}
          onClose={() => setConfirmState(null)}
          footer={
            <>
              <button className="dk-btn" onClick={() => setConfirmState(null)}>
                Cancel
              </button>
              <button
                className="dk-btn primary"
                style={
                  confirmState.opts.danger
                    ? { background: 'var(--red)', borderColor: 'var(--red)', color: '#fff' }
                    : undefined
                }
                onClick={() => {
                  const cb = confirmState.onYes
                  setConfirmState(null)
                  cb && cb()
                }}
              >
                {confirmState.opts.confirmLabel || 'Confirm'}
              </button>
            </>
          }
        >
          <p style={{ margin: 0, color: 'var(--text-2)', fontSize: 13, lineHeight: 1.5 }}>
            {confirmState.opts.message}
          </p>
        </Modal>
      )}
    </Ctx.Provider>
  )
}
