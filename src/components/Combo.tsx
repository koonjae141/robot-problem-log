import { useEffect, useId, useMemo, useRef, useState } from 'react'

export interface ComboOption {
  value: string
  label?: string
  hint?: string
}

/**
 * Type freely or pick from the list. `value` is the text in the box; `onChange` fires on every
 * keystroke and on pick. A value that is not in the list is allowed (caller decides what to do with it).
 */
export function Combo({
  value,
  onChange,
  options,
  placeholder,
  ariaLabel,
  newHint,
}: {
  value: string
  onChange: (v: string, picked?: ComboOption) => void
  options: ComboOption[]
  placeholder?: string
  ariaLabel: string
  newHint?: (v: string) => string
}) {
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState(false)
  const [hi, setHi] = useState(0)
  const box = useRef<HTMLDivElement>(null)
  const listId = useId()

  const shown = useMemo(() => {
    const q = value.trim().toLowerCase()
    if (!typed || !q) return options
    return options.filter((o) => (o.value + ' ' + (o.label ?? '') + ' ' + (o.hint ?? '')).toLowerCase().includes(q))
  }, [options, value, typed])
  const exact = options.some((o) => o.value.toLowerCase() === value.trim().toLowerCase())

  useEffect(() => {
    if (!open) return
    const close = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [open])

  function pick(o: ComboOption) {
    onChange(o.value, o)
    setOpen(false)
    setTyped(false)
  }

  return (
    <div className={'combo' + (open ? ' open' : '')} ref={box}>
      <input
        className="input"
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        autoComplete="off"
        value={value}
        placeholder={placeholder}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setTyped(true)
          setOpen(true)
          setHi(0)
          const v = e.target.value
          const m = options.find((o) => o.value.toLowerCase() === v.trim().toLowerCase())
          onChange(v, m)
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault()
            setOpen(true)
            setHi((h) => Math.min(h + 1, shown.length - 1))
          } else if (e.key === 'ArrowUp') {
            e.preventDefault()
            setHi((h) => Math.max(h - 1, 0))
          } else if (e.key === 'Enter' && open && shown[hi]) {
            e.preventDefault()
            pick(shown[hi])
          } else if (e.key === 'Escape') setOpen(false)
        }}
      />
      <button type="button" className="combo-btn" tabIndex={-1} aria-label="เปิดรายการ" onClick={() => { setTyped(false); setOpen((o) => !o) }}>
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
      {open && (
        <div className="combo-list glass" id={listId} role="listbox">
          {shown.map((o, i) => (
            <button
              key={o.value}
              type="button"
              role="option"
              aria-selected={o.value === value}
              className={'combo-opt' + (i === hi ? ' hi' : '') + (o.value === value ? ' on' : '')}
              onPointerEnter={() => setHi(i)}
              onClick={() => pick(o)}
            >
              <span>{o.label ?? o.value}</span>
              {o.hint && <span className="muted">{o.hint}</span>}
            </button>
          ))}
          {!shown.length && !value.trim() && <div className="combo-empty muted">ยังไม่มีรายการ</div>}
          {value.trim() && !exact && newHint && <div className="combo-empty">+ {newHint(value.trim())}</div>}
        </div>
      )}
    </div>
  )
}
