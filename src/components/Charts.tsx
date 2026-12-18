import { useState } from 'react'

/** Horizontal bars, one hue (magnitude). Bars fill like water when shown. */
export function HBars({ rows, unit = 'ครั้ง', onPick }: { rows: { label: string; value: number; sub?: string }[]; unit?: string; onPick?: (label: string) => void }) {
  const max = Math.max(1, ...rows.map((r) => r.value))
  if (!rows.length) return <div className="empty">ยังไม่มีข้อมูล</div>
  return (
    <div className="hbars" role="list">
      {rows.map((r, i) => (
        <button key={r.label} type="button" role="listitem" className="hbar" onClick={() => onPick?.(r.label)} title={`${r.label}: ${r.value} ${unit}`} style={{ ['--d' as string]: `${i * 60}ms` }}>
          <span className="hb-l">{r.label}</span>
          <span className="hb-track"><i style={{ width: `${(r.value / max) * 100}%` }} /></span>
          <span className="hb-v">{r.value}</span>
        </button>
      ))}
    </div>
  )
}

/** Monthly trend: one line (count), crosshair + tooltip on hover/tap. */
export function TrendLine({ points }: { points: { label: string; value: number; extra?: string }[] }) {
  const [hi, setHi] = useState<number | null>(null)
  const W = 640
  const H = 190
  const P = { l: 30, r: 12, t: 14, b: 26 }
  const max = Math.max(2, ...points.map((p) => p.value))
  const step = Math.ceil(max / 4)
  const top = step * 4
  const x = (i: number) => P.l + (i * (W - P.l - P.r)) / Math.max(1, points.length - 1)
  const y = (v: number) => P.t + (1 - v / top) * (H - P.t - P.b)
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.value).toFixed(1)}`).join('')
  const area = `${d}L${x(points.length - 1)} ${H - P.b}L${x(0)} ${H - P.b}Z`
  const pick = (cx: number, el: SVGSVGElement) => {
    const r = el.getBoundingClientRect()
    const vx = ((cx - r.left) / r.width) * W
    setHi(Math.max(0, Math.min(points.length - 1, Math.round(((vx - P.l) / (W - P.l - P.r)) * (points.length - 1)))))
  }
  const h = hi === null ? null : points[hi]
  return (
    <div className="trend">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="แนวโน้มจำนวนปัญหารายเดือน" onPointerMove={(e) => pick(e.clientX, e.currentTarget)} onPointerDown={(e) => pick(e.clientX, e.currentTarget)} onPointerLeave={() => setHi(null)}>
        <defs>
          <linearGradient id="tl-fill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#7fb6e8" stopOpacity="0.35" />
            <stop offset="1" stopColor="#7fb6e8" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0, 1, 2, 3, 4].map((k) => (
          <g key={k}>
            <line x1={P.l} x2={W - P.r} y1={y(k * step)} y2={y(k * step)} className="tl-grid" />
            <text x={P.l - 6} y={y(k * step) + 4} className="tl-ax" textAnchor="end">{k * step}</text>
          </g>
        ))}
        {points.map((p, i) => (i % 2 === points.length % 2 || points.length <= 7 ? <text key={i} x={x(i)} y={H - 8} className="tl-ax" textAnchor="middle">{p.label}</text> : null))}
        <path d={area} fill="url(#tl-fill)" className="tl-area" />
        <path d={d} className="tl-line" pathLength={1} />
        {hi !== null && <line x1={x(hi)} x2={x(hi)} y1={P.t} y2={H - P.b} className="tl-cross" />}
        {points.map((p, i) => <circle key={i} cx={x(i)} cy={y(p.value)} r={hi === i ? 6 : 4} className={'tl-dot' + (hi === i ? ' on' : '')} />)}
      </svg>
      {h && (
        <div className="tl-tip" style={{ left: `${(x(hi!) / W) * 100}%` }}>
          <b>{h.label}</b> · {h.value} ครั้ง{h.extra ? <><br />{h.extra}</> : null}
        </div>
      )}
    </div>
  )
}

/** Calendar heatmap (weeks × weekdays), one hue light→dark. */
export function Heat({ days, weeks = 18 }: { days: Map<string, number>; weeks?: number }) {
  const [hi, setHi] = useState<{ k: string; v: number } | null>(null)
  const end = new Date()
  end.setHours(0, 0, 0, 0)
  const start = new Date(end)
  start.setDate(start.getDate() - (weeks - 1) * 7 - ((end.getDay() + 6) % 7)) // Monday, `weeks` weeks back
  const max = Math.max(1, ...days.values())
  const cols: { k: string; v: number; fut: boolean }[][] = []
  const d = new Date(start)
  while (cols.length < weeks) {
    const col: { k: string; v: number; fut: boolean }[] = []
    for (let i = 0; i < 7; i++) {
      const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      col.push({ k, v: days.get(k) ?? 0, fut: d > end })
      d.setDate(d.getDate() + 1)
    }
    cols.push(col)
  }
  const lvl = (v: number) => (v === 0 ? 0 : Math.min(4, Math.ceil((v / max) * 4)))
  return (
    <div className="heat-wrap">
      <div className="heat" role="img" aria-label="จำนวนปัญหารายวัน">
        <div className="heat-days" aria-hidden="true"><span>จ</span><span /><span>พ</span><span /><span>ศ</span><span /><span>อา</span></div>
        {cols.map((c, i) => (
          <div key={i} className="heat-col">
            {c.map((cell) => (
              <span key={cell.k} className={'hc l' + lvl(cell.v) + (cell.fut ? ' fut' : '') + (hi?.k === cell.k ? ' on' : '')} onPointerEnter={() => setHi(cell)} onPointerDown={() => setHi(cell)} title={`${cell.k}: ${cell.v}`} />
            ))}
          </div>
        ))}
      </div>
      <div className="heat-foot">
        <span className="sub">{hi ? `${new Date(hi.k).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' })} · ${hi.v} ปัญหา` : `${weeks} สัปดาห์ล่าสุด · แตะช่องเพื่อดู`}</span>
        <span className="heat-legend" aria-hidden="true">น้อย <i className="hc l0" /><i className="hc l1" /><i className="hc l2" /><i className="hc l3" /><i className="hc l4" /> มาก</span>
      </div>
    </div>
  )
}

/** Ranked list with medal-style rank chips. */
export function Leader({ rows }: { rows: { label: string; sub?: string; value: number }[] }) {
  if (!rows.length) return <div className="empty">ยังไม่มีข้อมูล</div>
  return (
    <ol className="leader">
      {rows.map((r, i) => (
        <li key={r.label} style={{ ['--d' as string]: `${i * 70}ms` }}>
          <span className={'lr-rank r' + (i + 1)}>{i + 1}</span>
          <span className="lr-t"><b>{r.label}</b>{r.sub && <span className="sub">{r.sub}</span>}</span>
          <span className="lr-v">{r.value}</span>
        </li>
      ))}
    </ol>
  )
}
