import { useEffect, useRef, useState, type ReactNode } from 'react'

/** Press and hold: liquid fills the button, action runs when full. */
export function HoldButton({ children, onConfirm, ms = 1100, className = 'btn danger', hint = 'กดค้างไว้' }: { children: ReactNode; onConfirm: () => void; ms?: number; className?: string; hint?: string }) {
  const [p, setP] = useState(0)
  const raf = useRef(0)
  const t0 = useRef(0)
  const done = useRef(false)
  const stop = () => {
    cancelAnimationFrame(raf.current)
    if (!done.current) setP(0)
  }
  const go = () => {
    done.current = false
    t0.current = performance.now()
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0.current) / ms)
      setP(k)
      if (k >= 1) {
        done.current = true
        navigator.vibrate?.(30)
        onConfirm()
        setTimeout(() => setP(0), 400)
      } else raf.current = requestAnimationFrame(tick)
    }
    raf.current = requestAnimationFrame(tick)
  }
  useEffect(() => () => cancelAnimationFrame(raf.current), [])
  return (
    <button
      type="button"
      className={className + ' hold' + (p > 0 ? ' holding' : '')}
      style={{ ['--p' as string]: p }}
      onPointerDown={go}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && !e.repeat && go()}
      onKeyUp={stop}
      aria-label={`${typeof children === 'string' ? children : ''} (${hint})`}
    >
      <span className="hold-fill" aria-hidden="true" />
      <span className="hold-t">{p > 0 && p < 1 ? hint + '…' : children}</span>
    </button>
  )
}

/** Async button: spinner while working, then a green ✓ drop. */
export function SaveButton({ onClick, children, className = 'btn primary', style, disabled }: { onClick: () => Promise<unknown> | unknown; children: ReactNode; className?: string; style?: React.CSSProperties; disabled?: boolean }) {
  const [st, setSt] = useState<'idle' | 'busy' | 'ok'>('idle')
  const alive = useRef(true)
  useEffect(() => () => void (alive.current = false), [])
  async function run() {
    if (st !== 'idle') return
    setSt('busy')
    try {
      const r = await onClick()
      if (!alive.current) return
      if (r === false) return setSt('idle')
      setSt('ok')
      // a returned function runs after the ✓ has been seen (e.g. navigate away)
      if (typeof r === 'function') return void setTimeout(() => (r as () => void)(), 520)
      setTimeout(() => alive.current && setSt('idle'), 1200)
    } catch {
      if (alive.current) setSt('idle')
    }
  }
  return (
    <button type="button" className={className + ' savebtn ' + st} style={style} onClick={run} disabled={disabled || st === 'busy'} aria-busy={st === 'busy'}>
      <span className="sb-label">{children}</span>
      <span className="sb-spin" aria-hidden="true" />
      <span className="sb-ok" aria-hidden="true">✓</span>
    </button>
  )
}

/** Row that slides sideways to reveal actions (touch or mouse). */
export function SwipeRow({ children, actions, className = '' }: { children: ReactNode; actions: { label: string; tint: string; onClick: () => void }[]; className?: string }) {
  const [x, setX] = useState(0)
  const [open, setOpen] = useState(false)
  const s = useRef<{ x: number; y: number; base: number; lock: 'h' | 'v' | null; moved: boolean } | null>(null)
  const W = actions.length * 92
  function down(e: React.PointerEvent) {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    s.current = { x: e.clientX, y: e.clientY, base: open ? -W : 0, lock: null, moved: false }
  }
  function move(e: React.PointerEvent) {
    const st = s.current
    if (!st) return
    const dx = e.clientX - st.x
    const dy = e.clientY - st.y
    if (!st.lock) {
      if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy) * 1.3) {
        st.lock = 'h'
        ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
      } else if (Math.abs(dy) > 8) st.lock = 'v'
    }
    if (st.lock !== 'h') return
    st.moved = true
    let nx = st.base + dx
    if (nx > 0) nx = nx * 0.25
    if (nx < -W) nx = -W + (nx + W) * 0.3
    setX(nx)
  }
  function up() {
    const st = s.current
    s.current = null
    if (!st || st.lock !== 'h') return
    const o = x < -W * 0.4
    setOpen(o)
    setX(o ? -W : 0)
  }
  return (
    <div className={'swipe ' + className + (open ? ' open' : '')}>
      <div className="swipe-acts" style={{ width: W }}>
        {actions.map((a, i) => (
          <button key={i} type="button" style={{ ['--tint' as string]: a.tint, ['--i' as string]: i }} onClick={() => { setOpen(false); setX(0); a.onClick() }}>{a.label}</button>
        ))}
      </div>
      <div
        className={'swipe-front' + (s.current ? '' : ' snap')}
        style={{ transform: `translateX(${x}px)` }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onClickCapture={(e) => {
          if (open || Math.abs(x) > 4) {
            e.preventDefault()
            e.stopPropagation()
            setOpen(false)
            setX(0)
          }
        }}
      >
        {children}
      </div>
    </div>
  )
}

/** Small count badge that bumps when the number changes. */
export function Badge({ n, tone = '' }: { n: number; tone?: string }) {
  if (!n) return null
  return <span key={n} className={'badge ' + tone}>{n > 99 ? '99+' : n}</span>
}

/** Placeholder rows while data loads. */
export function Skeleton({ rows = 4, kind = 'item' }: { rows?: number; kind?: 'item' | 'card' | 'kpi' }) {
  return (
    <div className={'skel-wrap skel-' + kind} aria-busy="true" aria-label="กำลังโหลด">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="skel glass" style={{ ['--i' as string]: i }}>
          {kind === 'item' && <><i className="sk-thumb" /><span><i className="sk-line w60" /><i className="sk-line w90" /><i className="sk-line w40" /></span></>}
          {kind === 'card' && <><i className="sk-line w40" /><i className="sk-block" /></>}
          {kind === 'kpi' && <><i className="sk-line w60" /><i className="sk-line big w40" /></>}
        </div>
      ))}
    </div>
  )
}

