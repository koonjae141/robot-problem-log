import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useRef, useState, type CSSProperties } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { SUB, TINT } from '../components/StatusSlider'
import { PageHeader, useToast } from '../components/ui'
import { db, STATUSES, type ProblemLog, type Status } from '../lib/db'
import { fmtDateTime } from '../lib/format'
import { changeStatus } from '../lib/logs'

interface Drag { log: ProblemLog; x: number; y: number; dx: number; dy: number; w: number; over: Status | null; vx: number }

/** Kanban: drag a card by its grip into another status column. */
export default function Board() {
  const nav = useNavigate()
  const toast = useToast()
  const logs = useLiveQuery(() => db.logs.toArray(), [])
  const machines = useLiveQuery(() => db.machines.toArray(), [])
  const [mid, setMid] = useState('')
  const [closedDays, setClosedDays] = useState(30)
  const [drag, setDrag] = useState<Drag | null>(null)
  const [landed, setLanded] = useState('')
  const last = useRef({ x: 0, t: 0 })
  const code = useMemo(() => new Map((machines ?? []).map((m) => [m.id, m.code])), [machines])
  const cols = useMemo(() => {
    const since = Date.now() - closedDays * 864e5
    const out = new Map<Status, ProblemLog[]>(STATUSES.map((s) => [s, []]))
    for (const l of logs ?? []) {
      if (mid && l.machineId !== mid) continue
      if (l.status === 'Closed' && (l.closedAt ?? 0) < since) continue
      out.get(l.status)?.push(l)
    }
    for (const list of out.values()) list.sort((a, b) => Number(b.severity === 'Line Stop') - Number(a.severity === 'Line Stop') || b.foundAt.localeCompare(a.foundAt))
    return out
  }, [logs, mid, closedDays])

  const colAt = (x: number, y: number): Status | null => {
    const el = document.elementsFromPoint(x, y).find((e) => (e as HTMLElement).dataset?.col) as HTMLElement | undefined
    return (el?.dataset.col as Status) ?? null
  }

  function start(e: React.PointerEvent, log: ProblemLog) {
    const card = (e.currentTarget as HTMLElement).closest('.kb-card') as HTMLElement
    const r = card.getBoundingClientRect()
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    last.current = { x: e.clientX, t: performance.now() }
    setDrag({ log, x: e.clientX, y: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, w: r.width, over: log.status, vx: 0 })
  }
  function move(e: React.PointerEvent) {
    if (!drag) return
    const now = performance.now()
    const vx = (e.clientX - last.current.x) / Math.max(1, now - last.current.t)
    last.current = { x: e.clientX, t: now }
    setDrag({ ...drag, x: e.clientX, y: e.clientY, over: colAt(e.clientX, e.clientY), vx })
    // auto-scroll the board near its edges (phones)
    const sc = document.querySelector('.kb') as HTMLElement | null
    if (sc) {
      const r = sc.getBoundingClientRect()
      if (e.clientX > r.right - 40) sc.scrollLeft += 14
      else if (e.clientX < r.left + 40) sc.scrollLeft -= 14
    }
  }
  async function end() {
    if (!drag) return
    const { log, over } = drag
    setDrag(null)
    if (!over || over === log.status) return
    const r = await changeStatus(log, over)
    if (r === 'edit') {
      toast('ใส่ Root Cause, Corrective Action และผล OK/NG ก่อนปิดงาน')
      nav(`/logs/${log.id}/edit?status=Closed`)
    } else if (r === 'ok') {
      setLanded(log.id)
      setTimeout(() => setLanded(''), 900)
      toast(`${log.logNo} → ${over}`)
    }
  }

  const tilt = drag ? Math.max(-12, Math.min(12, drag.vx * 14)) : 0
  return (
    <div className="page">
      <PageHeader back title="บอร์ดสถานะ" sub="จับที่ ⠿ แล้วลากการ์ดไปคอลัมน์ใหม่เพื่อเปลี่ยนสถานะ" actions={<Link className="btn" to="/logs">มุมมองรายการ</Link>} />
      <div className="chips" aria-label="กรอง">
        <button type="button" className={'chip' + (!mid ? ' on' : '')} onClick={() => setMid('')}>ทุกเครื่อง</button>
        {(machines ?? []).map((m) => <button key={m.id} type="button" className={'chip' + (mid === m.id ? ' on' : '')} onClick={() => setMid(m.id)}>{m.code}</button>)}
        <button type="button" className={'chip' + (closedDays === 30 ? ' on' : '')} onClick={() => setClosedDays((d) => (d === 30 ? 3650 : 30))}>{closedDays === 30 ? 'Closed 30 วัน' : 'Closed ทั้งหมด'}</button>
      </div>
      <div className={'kb' + (drag ? ' dragging' : '')}>
        {STATUSES.map((s) => {
          const list = cols.get(s) ?? []
          return (
            <section key={s} className={'kb-col glass' + (drag?.over === s && drag.log.status !== s ? ' over' : '')} data-col={s} style={{ '--tint': TINT[s] } as CSSProperties} aria-label={s}>
              <header className="kb-h">
                <i className="kb-dot" />
                <b>{s}</b>
                <span className="sub">{SUB[s]}</span>
                <span key={list.length} className="kb-n">{list.length}</span>
              </header>
              <div className="kb-list">
                {list.map((l, i) => (
                  <article key={l.id} className={'kb-card' + (drag?.log.id === l.id ? ' ghost' : '') + (landed === l.id ? ' landed' : '') + (l.severity === 'Line Stop' ? ' stop' : '')} style={{ ['--d' as string]: `${Math.min(i, 10) * 35}ms` }}>
                    <Link to={`/logs/${l.id}`} className="kb-body">
                      <span className="kb-t">{l.logNo} · {code.get(l.machineId) ?? '-'}</span>
                      <span className="kb-s">{l.symptom || '-'}</span>
                      <span className="sub">{fmtDateTime(l.foundAt)} · {l.category}{l.severity === 'Line Stop' ? ' · Line Stop' : ''}</span>
                    </Link>
                    <button type="button" className="kb-grip" aria-label={`ลาก ${l.logNo} เพื่อเปลี่ยนสถานะ`} onPointerDown={(e) => start(e, l)} onPointerMove={move} onPointerUp={end} onPointerCancel={() => setDrag(null)}>⠿</button>
                  </article>
                ))}
                {!list.length && <div className="kb-empty">วางการ์ดที่นี่</div>}
              </div>
            </section>
          )
        })}
      </div>
      {drag && (
        <div className="kb-float" style={{ left: drag.x - drag.dx, top: drag.y - drag.dy, width: drag.w, transform: `rotate(${tilt}deg) scale(1.04)`, '--tint': TINT[drag.over ?? drag.log.status] } as CSSProperties}>
          <span className="kb-t">{drag.log.logNo} · {code.get(drag.log.machineId) ?? '-'}</span>
          <span className="kb-s">{drag.log.symptom}</span>
          {drag.over && drag.over !== drag.log.status && <span className="kb-to">→ {drag.over}</span>}
        </div>
      )}
    </div>
  )
}
