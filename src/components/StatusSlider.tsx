import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { STATUSES, type Status } from '../lib/db'

export const TINT: Record<Status, string> = {
  Open: '255,183,77',
  'In Progress': '96,165,250',
  'Waiting Verify': '178,140,255',
  Closed: '72,220,170',
}
export const SUB: Record<Status, string> = {
  Open: 'เปิดอยู่',
  'In Progress': 'กำลังแก้',
  'Waiting Verify': 'รอตรวจผล',
  Closed: 'ปิดงาน',
}

const reduced = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/**
 * Status bar with a liquid-glass drop. Drag it (it trails the pointer like water being pulled) or tap
 * a status; on release it floats to the nearest status and settles with a little wobble.
 */
export function StatusSlider({ value, onChange, label = 'สถานะงาน' }: { value: Status; onChange: (s: Status) => void; label?: string }) {
  return <LiquidSeg value={value} onChange={onChange} label={label} options={STATUSES.map((s) => ({ value: s, label: s, sub: SUB[s], tint: TINT[s] }))} />
}

export interface LiquidOption<T extends string> {
  value: T
  label: string
  sub?: string
  tint: string // "r,g,b"
}

export function LiquidSeg<T extends string>({ value, onChange, label, options, compact }: { value: T; onChange: (s: T) => void; label: string; options: LiquidOption<T>[]; compact?: boolean }) {
  const N = options.length
  const VALS = options.map((o) => o.value)
  const track = useRef<HTMLDivElement>(null)
  const drop = useRef<HTMLDivElement>(null)
  const tail = useRef<HTMLDivElement>(null)
  const shine = useRef<HTMLDivElement>(null)
  const sim = useRef({ x: 0, v: 0, tx: 0, tailX: 0, tailV: 0, w: 0, seg: 0, drag: false, moved: false, startX: 0, grab: 0, raf: 0 })
  const [hover, setHover] = useState<T>(value)
  const gooId = useId().replace(/:/g, '')
  const idx = Math.max(0, VALS.indexOf(value))

  const segX = useCallback((i: number) => i * sim.current.seg, [])

  const paint = useCallback(() => {
    const s = sim.current
    const stretch = Math.min(Math.abs(s.v) / 1400, 0.5)
    const dir = Math.sign(s.v)
    const t = `translateX(${s.x}px) scale(${1 + stretch}, ${1 - stretch * 0.38})`
    if (drop.current) {
      drop.current.style.transform = t
      drop.current.style.transformOrigin = dir >= 0 ? '30% 50%' : '70% 50%'
    }
    if (shine.current) {
      shine.current.style.transform = t
      shine.current.style.transformOrigin = dir >= 0 ? '30% 50%' : '70% 50%'
    }
    if (tail.current) {
      const gap = Math.abs(s.x - s.tailX)
      const k = Math.max(0.35, 1 - gap / (s.seg * 2.2))
      tail.current.style.transform = `translateX(${s.tailX}px) scale(${k}, ${k})`
    }
    const near = VALS[Math.max(0, Math.min(N - 1, Math.round(s.x / (s.seg || 1))))]
    setHover((h) => (h === near ? h : near))
  }, [])

  const loop = useCallback(() => {
    const s = sim.current
    cancelAnimationFrame(s.raf)
    let last = performance.now()
    const step = (now: number) => {
      const dt = Math.min(0.032, (now - last) / 1000)
      last = now
      // dragging: soft and laggy (water being pulled); released: springy settle
      const k = s.drag ? 90 : 260
      const c = s.drag ? 16 : 20
      const a = k * (s.tx - s.x) - c * s.v
      s.v += a * dt
      s.x += s.v * dt
      const ta = 140 * (s.x - s.tailX) - 18 * s.tailV
      s.tailV += ta * dt
      s.tailX += s.tailV * dt
      paint()
      const still = Math.abs(s.tx - s.x) < 0.3 && Math.abs(s.v) < 4 && Math.abs(s.x - s.tailX) < 0.3 && Math.abs(s.tailV) < 4
      if (still && !s.drag) {
        s.x = s.tailX = s.tx
        s.v = s.tailV = 0
        paint()
        return
      }
      s.raf = requestAnimationFrame(step)
    }
    s.raf = requestAnimationFrame(step)
  }, [paint])

  const goTo = useCallback(
    (i: number, animate = true) => {
      const s = sim.current
      s.tx = segX(i)
      if (!animate || reduced()) {
        s.x = s.tailX = s.tx
        s.v = s.tailV = 0
        paint()
      } else loop()
    },
    [segX, paint, loop],
  )

  // measure
  useLayoutEffect(() => {
    const el = track.current
    if (!el) return
    const measure = () => {
      const s = sim.current
      s.w = el.clientWidth
      s.seg = (s.w - 8) / N
      for (const d of [drop.current, tail.current, shine.current]) if (d) d.style.width = `${s.seg}px`
      goTo(Math.max(0, VALS.indexOf(value)), false)
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // follow outside changes (and snap back if a change was refused)
  useEffect(() => {
    if (!sim.current.drag) goTo(idx)
  }, [idx, goTo])

  useEffect(() => () => cancelAnimationFrame(sim.current.raf), [])

  const localX = (clientX: number) => {
    const r = track.current!.getBoundingClientRect()
    return clientX - r.left - 4
  }

  function commit(i: number) {
    goTo(i)
    const s = VALS[i]
    if (s !== value) onChange(s)
  }

  return (
    <div className={'lq' + (compact ? ' compact' : '')} role="radiogroup" aria-label={label}>
      <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
        <filter id={gooId}>
          <feGaussianBlur in="SourceGraphic" stdDeviation="7" result="b" />
          <feColorMatrix in="b" mode="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 22 -9" />
        </filter>
      </svg>
      <div
        ref={track}
        className="lq-track"
        style={{ ['--tint' as string]: options[Math.max(0, VALS.indexOf(hover))].tint, gridTemplateColumns: `repeat(${N}, 1fr)` }}
        onPointerDown={(e) => {
          if (e.button !== 0) return
          const s = sim.current
          s.drag = true
          s.moved = false
          s.startX = e.clientX
          // grab the drop where the finger is; anywhere else, the drop gets pulled toward the finger
          const lx = localX(e.clientX)
          s.grab = lx >= s.x && lx <= s.x + s.seg ? lx - s.x : s.seg / 2
          s.tx = Math.max(0, Math.min(s.w - 8 - s.seg, lx - s.grab))
          ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
          loop()
        }}
        onPointerMove={(e) => {
          const s = sim.current
          if (!s.drag) return
          if (Math.abs(e.clientX - s.startX) > 4) s.moved = true
          s.tx = Math.max(0, Math.min(s.w - 8 - s.seg, localX(e.clientX) - s.grab))
        }}
        onPointerUp={(e) => {
          const s = sim.current
          if (!s.drag) return
          s.drag = false
          const i = s.moved
            ? Math.max(0, Math.min(N - 1, Math.round(s.tx / s.seg)))
            : Math.max(0, Math.min(N - 1, Math.floor(localX(e.clientX) / s.seg)))
          commit(i)
        }}
        onPointerCancel={() => {
          sim.current.drag = false
          goTo(idx)
        }}
      >
        <div className="lq-goo" style={{ filter: `url(#${gooId})` }} aria-hidden="true">
          <div ref={tail} className="lq-blob" />
          <div ref={drop} className="lq-blob" />
        </div>
        <div ref={shine} className="lq-shine" aria-hidden="true" />
        {options.map((o, i) => (
          <button
            key={o.value || '_'}
            type="button"
            role="radio"
            aria-checked={value === o.value}
            className={'lq-opt' + (hover === o.value ? ' on' : '')}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
                e.preventDefault()
                commit(Math.min(i + 1, N - 1))
              } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
                e.preventDefault()
                commit(Math.max(i - 1, 0))
              }
            }}
            onClick={(e) => {
              // pointer clicks are handled on the track; this covers keyboard Enter/Space
              if (e.detail === 0) commit(i)
            }}
          >
            <b>{o.label}</b>
            {o.sub && <small>{o.sub}</small>}
          </button>
        ))}
      </div>
    </div>
  )
}
