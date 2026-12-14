import { createContext, useCallback, useContext, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { IconBack } from './Icons'

const ToastCtx = createContext<(msg: string) => void>(() => {})
export const useToast = () => useContext(ToastCtx)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState<string | null>(null)
  const show = useCallback((m: string) => {
    setMsg(m)
    window.setTimeout(() => setMsg(null), 2400)
  }, [])
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {msg && (
        <div className="toast glass" role="status">
          {msg}
        </div>
      )}
    </ToastCtx.Provider>
  )
}

export function PageHeader({ title, sub, back, actions }: { title: string; sub?: ReactNode; back?: boolean; actions?: ReactNode }) {
  const nav = useNavigate()
  return (
    <header className="topbar">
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
