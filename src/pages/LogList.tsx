import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { IconSearch } from '../components/Icons'
import { Thumb } from '../components/Photos'
import { PageHeader, useToast } from '../components/ui'
import { Skeleton, SwipeRow } from '../components/Micro'
import { TINT } from '../components/StatusSlider'
import { db, STATUSES, type ProblemLog, type Status } from '../lib/db'
import { changeStatus } from '../lib/logs'
import { fmtDateTime, statusClass } from '../lib/format'

export function LogItem({ log, machineCode }: { log: ProblemLog; machineCode: string }) {
  const first = useLiveQuery(async () => {
    const ps = await db.photos.where('[ownerType+ownerId]').equals(['log', log.id]).sortBy('createdAt')
    return { thumb: ps[0]?.thumb, n: ps.length }
  }, [log.id])
  return (
    <Link to={`/logs/${log.id}`} className="item">
      {first?.thumb ? <Thumb blob={first.thumb} alt="" className="thumb" /> : <div className="thumb" aria-hidden="true">—</div>}
      <div className="body">
        <div className="row between" style={{ gap: 6 }}>
          <span className="t">{log.logNo} · {machineCode}</span>
          <span className={'pill ' + statusClass(log.status)}>{log.status}{log.status === 'Closed' && log.evaluation ? ` · ${log.evaluation}` : ''}</span>
        </div>
        <div className="clamp">{log.symptom || '-'}</div>
        <div className="sub row" style={{ gap: 8 }}>
          <span>{fmtDateTime(log.foundAt)}</span>
          <span>{log.model}</span>
          <span>{log.category}</span>
          {log.severity === 'Line Stop' && <span className="pill sev-line">Line Stop</span>}
          {!!first?.n && <span>{first.n} รูป</span>}
        </div>
      </div>
    </Link>
  )
}

export default function LogList() {
  const [sp, setSp] = useSearchParams()
  const q = sp.get('q') ?? ''
  const status = sp.get('status') ?? ''
  const machine = sp.get('machine') ?? ''
  const logs = useLiveQuery(() => db.logs.orderBy('foundAt').reverse().toArray(), [])
  const machines = useLiveQuery(() => db.machines.orderBy('code').toArray(), [])
  const mCode = useMemo(() => new Map((machines ?? []).map((m) => [m.id, m.code])), [machines])
  const toast = useToast()
  const nav = useNavigate()

  async function move(l: ProblemLog, s: Status) {
    const r = await changeStatus(l, s)
    if (r === 'edit') {
      toast('ใส่ Root Cause, Corrective Action และผล OK/NG ก่อนปิดงาน')
      nav(`/logs/${l.id}/edit?status=Closed`)
    } else if (r === 'ok') toast(`${l.logNo} → ${s}`, { label: 'เลิกทำ', fn: () => void changeStatus({ ...l, status: s }, l.status) })
  }
  function actions(l: ProblemLog) {
    const i = STATUSES.indexOf(l.status)
    if (l.status === 'Closed') return [{ label: 'เปิดใหม่', tint: `rgb(${TINT.Open})`, onClick: () => move(l, 'Open') }]
    const next = STATUSES[i + 1]
    const a: { label: string; tint: string; onClick: () => void }[] = [{ label: next, tint: `rgb(${TINT[next]})`, onClick: () => move(l, next) }]
    if (next !== 'Closed') a.push({ label: 'ปิดงาน', tint: `rgb(${TINT.Closed})`, onClick: () => move(l, 'Closed') })
    return a
  }

  const set = (k: string, v: string) => {
    const n = new URLSearchParams(sp)
    if (v) n.set(k, v)
    else n.delete(k)
    setSp(n, { replace: true })
  }

  const ql = q.trim().toLowerCase()
  const rows = (logs ?? []).filter(
    (l) =>
      (!status || l.status === status) &&
      (!machine || l.machineId === machine) &&
      (!ql || [l.logNo, l.model, l.symptom, l.rootCause, l.category, l.alarmCode, l.assignee, mCode.get(l.machineId) ?? ''].join(' ').toLowerCase().includes(ql)),
  )

  return (
    <div className="page">
      <PageHeader title="รายการปัญหา" sub={<>{rows.length} รายการ · <span className="hint-swipe">ปัดซ้ายเพื่อเปลี่ยนสถานะ</span></>} actions={<div className="row" style={{ gap: 8 }}><Link className="btn" to="/board">บอร์ด</Link><Link className="btn primary" to="/logs/new">+ บันทึกปัญหา</Link></div>} />
      <div className="card glass">
        <label className="searchbox">
          <IconSearch />
          <span className="sr">ค้นหา</span>
          <input className="input" type="search" placeholder="ค้นหา Log No., Model, อาการ, Alarm…" value={q} onChange={(e) => set('q', e.target.value)} />
        </label>
        <div className="chips" aria-label="กรองสถานะ">
          <button type="button" className={'chip' + (!status ? ' on' : '')} onClick={() => set('status', '')}>ทั้งหมด</button>
          {STATUSES.map((s) => (
            <button key={s} type="button" className={'chip' + (status === s ? ' on' : '')} onClick={() => set('status', s)}>{s}</button>
          ))}
        </div>
        <div className="chips" aria-label="กรองเครื่องจักร">
          <button type="button" className={'chip' + (!machine ? ' on' : '')} onClick={() => set('machine', '')}>ทุกเครื่อง</button>
          {(machines ?? []).map((m) => (
            <button key={m.id} type="button" className={'chip' + (machine === m.id ? ' on' : '')} onClick={() => set('machine', m.id)}>{m.code}</button>
          ))}
        </div>
      </div>
      <div className="list">
        {!logs && <Skeleton rows={5} />}
        {rows.map((l) => (
          <SwipeRow key={l.id} actions={actions(l)}>
            <LogItem log={l} machineCode={mCode.get(l.machineId) ?? '-'} />
          </SwipeRow>
        ))}
        {logs && rows.length === 0 && <div className="empty glass">ไม่พบรายการ</div>}
      </div>
    </div>
  )
}
