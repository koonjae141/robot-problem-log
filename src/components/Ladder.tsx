import { memo } from 'react'
import type { Elem, Rung, Sim } from '../lib/ladder'

const CW = 92
const RH = 70
const L = 34 // left gutter (rung no + rail)
const TOP = 30

const cut = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s)

function devOf(e: Elem) {
  return e.ops[0]?.dev ?? e.ops[0]?.digit?.base
}

export const RungView = memo(function RungView({ rung, no, sim, tick, comments, selected, onPick }: {
  rung: Rung
  no: number
  sim: Sim | null
  tick: number
  comments: Record<string, string>
  selected: string
  onPick: (dev: string) => void
}) {
  void tick // re-render on each simulator scan
  if (rung.kind === 'statement') return <div className="ld-stmt">{rung.text}</div>
  if (rung.kind === 'end') return <div className="ld-end">END</div>
  const W = L + rung.cols * CW + 14
  const H = TOP + rung.rows * RH - 18
  const x = (c: number) => L + c * CW
  const y = (r: number) => TOP + r * RH
  const powered = sim?.power.get(rung)
  const on = (c: number, r: number) => !!powered?.has(`${c},${r}`)
  const wire = (p: boolean) => (p ? 'ld-w on' : 'ld-w')

  return (
    <svg className="ld-rung" width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Rung ${no}`}>
      <text x={4} y={TOP + 4} className="ld-no">{no}</text>
      <line x1={L} x2={L} y1={4} y2={H - 4} className={wire(!!sim)} />
      <line x1={x(rung.cols)} x2={x(rung.cols)} y1={4} y2={H - 4} className="ld-w" />
      {rung.verts.map((v, i) => (
        <line key={'v' + i} x1={x(v.col)} x2={x(v.col)} y1={y(v.row - 1)} y2={y(v.row)} className={wire(on(v.col, v.row) && on(v.col, v.row - 1))} />
      ))}
      {rung.elems.map((e, i) => {
        const x0 = x(e.col)
        const x1 = x(e.col + e.w)
        const yy = y(e.row)
        const pin = on(e.col, e.row)
        const dev = devOf(e)
        const sel = !!dev && dev === selected
        const cmt = dev ? comments[dev] : undefined
        const pick = dev ? () => onPick(dev) : undefined
        if (e.pos === 'line') return <line key={i} x1={x0} x2={x1} y1={yy} y2={yy} className={wire(pin)} />
        if (e.pos === 'contact' && (e.mnem === 'a' || e.mnem === 'b')) {
          const a = x0 + CW * 0.36
          const b = x0 + CW * 0.64
          const closed = sim?.closed.get(e)
          const pout = on(e.col + 1, e.row)
          return (
            <g key={i} className={'ld-el' + (sel ? ' sel' : '')} onClick={pick}>
              <rect x={x0 + 2} y={yy - 30} width={CW - 4} height={60} className="ld-hit" />
              <line x1={x0} x2={a} y1={yy} y2={yy} className={wire(pin)} />
              <line x1={b} x2={x1} y1={yy} y2={yy} className={wire(pout)} />
              {closed && <rect x={a} y={yy - 9} width={b - a} height={18} className="ld-closed" />}
              <line x1={a} x2={a} y1={yy - 11} y2={yy + 11} className="ld-c" />
              <line x1={b} x2={b} y1={yy - 11} y2={yy + 11} className="ld-c" />
              {e.mnem === 'b' && <line x1={a - 3} x2={b + 3} y1={yy + 10} y2={yy - 10} className="ld-c" />}
              {e.edge !== 'a' && <path d={e.edge === 'p' ? `M${(a + b) / 2} ${yy + 7}V${yy - 7}m-4 4l4-4 4 4` : `M${(a + b) / 2} ${yy - 7}V${yy + 7}m-4 -4l4 4 4-4`} className="ld-c" fill="none" />}
              <text x={(x0 + x1) / 2} y={yy - 16} className="ld-dev">{e.ops[0]?.text}</text>
              {cmt && <text x={(x0 + x1) / 2} y={yy + 25} className="ld-cmt">{cut(cmt, 14)}</text>}
            </g>
          )
        }
        if (e.pos === 'contact') {
          const pout = on(e.col + e.w, e.row)
          return (
            <g key={i} className={'ld-el' + (sel ? ' sel' : '')} onClick={pick}>
              <line x1={x0} x2={x0 + 6} y1={yy} y2={yy} className={wire(pin)} />
              <line x1={x1 - 6} x2={x1} y1={yy} y2={yy} className={wire(pout)} />
              <rect x={x0 + 6} y={yy - 14} width={x1 - x0 - 12} height={28} rx={6} className={'ld-box' + (sim?.closed.get(e) ? ' on' : '')} />
              <text x={(x0 + x1) / 2} y={yy + 4} className="ld-boxt">{[e.mnem, ...e.ops.map((o) => o.text)].join(' ')}</text>
              {cmt && <text x={(x0 + x1) / 2} y={yy + 28} className="ld-cmt">{cut(cmt, 22)}</text>}
            </g>
          )
        }
        // coil side
        const rx = x(rung.cols)
        const isOut = e.mnem === 'OUT' || /^OUT__/.test(e.mnem)
        const bitOn = dev && sim ? sim.bit(dev) : false
        if (isOut && e.ops.length === 1) {
          const cx = rx - 34
          return (
            <g key={i} className={'ld-el' + (sel ? ' sel' : '')} onClick={pick}>
              <rect x={x0 + 2} y={yy - 30} width={rx - x0 - 4} height={60} className="ld-hit" />
              <line x1={x0} x2={cx - 13} y1={yy} y2={yy} className={wire(pin)} />
              <line x1={cx + 13} x2={rx} y1={yy} y2={yy} className={wire(pin)} />
              <path d={`M${cx - 6} ${yy - 12}a14 14 0 0 0 0 24M${cx + 6} ${yy - 12}a14 14 0 0 1 0 24`} className={'ld-c' + (bitOn ? ' coil-on' : '')} fill="none" />
              {bitOn && <circle cx={cx} cy={yy} r={6} className="ld-dot" />}
              <text x={cx} y={yy - 18} className="ld-dev">{e.ops[0]?.text}</text>
              {cmt && <text x={cx - 20} y={yy + 27} className="ld-cmt" textAnchor="end">{cut(cmt, 24)}</text>}
            </g>
          )
        }
        const bw = Math.min(rx - x0 - 14, Math.max(120, 28 + [e.mnem, ...e.ops.map((o) => o.text)].join(' ').length * 7.2))
        const bx = rx - bw - 6
        return (
          <g key={i} className={'ld-el' + (sel ? ' sel' : '')} onClick={pick}>
            <line x1={x0} x2={bx} y1={yy} y2={yy} className={wire(pin)} />
            <line x1={bx + bw} x2={rx} y1={yy} y2={yy} className="ld-w" />
            <rect x={bx} y={yy - 14} width={bw} height={28} rx={6} className={'ld-box' + (pin ? ' on' : '')} />
            <text x={bx + bw / 2} y={yy + 4} className="ld-boxt">{[e.mnem.replace(/__\d+$/, ''), ...e.ops.map((o) => o.text)].join(' ')}</text>
            {(cmt || e.note) && <text x={bx + bw / 2} y={yy + 28} className="ld-cmt">{cut(e.note || cmt || '', 26)}</text>}
          </g>
        )
      })}
    </svg>
  )
})
