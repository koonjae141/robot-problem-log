import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { IconBack } from './Icons'

type ToastAction = { label: string; fn: () => void }
const ToastCtx = createContext<(msg: string, action?: ToastAction) => void>(() => {})
export const useToast = () => useContext(ToastCtx)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [t, setT] = useState<{ msg: string; action?: ToastAction; k: number } | null>(null)
  const timer = useRef(0)
  const show = useCallback((msg: string, action?: ToastAction) => {
    window.clearTimeout(timer.current)
    const k = Date.now()
    setT({ msg, action, k })
    timer.current = window.setTimeout(() => setT(null), action ? 5000 : 2400)
  }, [])
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {t && (
        <div key={t.k} className={'toast glass' + (t.action ? ' has-act' : '')} role="status">
          <span>{t.msg}</span>
          {t.action && (
            <button
              type="button"
              className="toast-act"
              onClick={() => {
                window.clearTimeout(timer.current)
                setT(null)
                t.action!.fn()
              }}
            >
              {t.action.label}
            </button>
          )}
          {t.action && <i className="toast-timer" aria-hidden="true" />}
        </div>
      )}
    </ToastCtx.Provider>
  )
}

export function PageHeader({ title, sub, back, actions }: { title: string; sub?: ReactNode; back?: boolean; actions?: ReactNode }) {
  const nav = useNavigate()
  const [small, setSmall] = useState(false)
  useEffect(() => {
    // two thresholds: the header's own height change can't flip it back and forth
    const on = () => setSmall((was) => (was ? window.scrollY > 24 : window.scrollY > 88))
    on()
    window.addEventListener('scroll', on, { passive: true })
    return () => window.removeEventListener('scroll', on)
  }, [])
  return (
    <header className={'topbar' + (small ? ' small' : '')}>
      {back && (
        <button type="button" className="btn iconbtn glass" aria-label="กลับ" onClick={() => nav(-1)}>
          <IconBack />
        </button>
      )}
      <div className="grow">
        <h1>{title}</h1>
        {sub && <div className="sub">{sub}</div>}
      </div>
      {actions}
    </header>
  )
}

export function Chips<T extends string>({ options, value, onChange, label }: { options: readonly T[]; value: T | ''; onChange: (v: T) => void; label: string }) {
  return (
    <div className="chips" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o} type="button" role="radio" aria-checked={value === o} className={'chip' + (value === o ? ' on' : '')} onClick={() => onChange(o)}>
          {o}
        </button>
      ))}
    </div>
  )
}

export function Field({ label, required, children, error }: { label: string; required?: boolean; children: ReactNode; error?: string }) {
  return (
    <label className="field">
      <span>
        {label} {required && <b>*</b>}
      </span>
      {children}
      {error && <span className="err">{error}</span>}
    </label>
  )
}

export function Group({ label, required, children, error }: { label: string; required?: boolean; children: ReactNode; error?: string }) {
  return (
    <div className="field" role="group" aria-label={label}>
      <span>
        {label} {required && <b>*</b>}
      </span>
      {children}
      {error && <span className="err">{error}</span>}
    </div>
  )
}

export function Sheet({ onClose, children, label }: { onClose: () => void; children: ReactNode; label: string }) {
  return (
    <div className="sheet-bg" onClick={onClose}>
      <div className="sheet glass" role="dialog" aria-modal="true" aria-label={label} onClick={(e) => e.stopPropagation()}>
        {children}
      </div>
    </div>
  )
}
