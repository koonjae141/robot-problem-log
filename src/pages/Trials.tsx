import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { CountUp } from '../components/CountUp'
import { IconSearch } from '../components/Icons'
import { Skeleton } from '../components/Micro'
import { PageHeader } from '../components/ui'
import { db, TRIAL_STATUSES, type TrialStatus } from '../lib/db'
import { fmtDate } from '../lib/format'
import { TRIAL_LABEL } from './TrialForm'

const ST_CLASS: Record<TrialStatus, string> = { Plan: 'st-open', Testing: 'st-progress', Done: 'st-closed', Cancelled: '' }

export default function Trials() {
  const trials = useLiveQuery(() => db.trials.orderBy('createdAt').reverse().toArray(), [])
  const machines = useLiveQuery(() => db.machines.orderBy('code').toArray(), [])
  const logNo = useLiveQuery(async () => new Map((await db.logs.toArray()).map((l) => [l.id, l.logNo])), [])
  const [q, setQ] = useState('')
  const [st, setSt] = useState<TrialStatus | ''>('')
  const [mid, setMid] = useState('')
  const mcode = useMemo(() => new Map((machines ?? []).map((m) => [m.id, m.code])), [machines])
  const t = q.trim().toLowerCase()
  const rows = (trials ?? []).filter(
    (x) => (!st || x.status === st) && (!mid || x.machineId === mid) && (!t || [x.trialNo, x.title, x.model, x.owner, x.purpose, ...x.items.map((i) => i.text)].join(' ').toLowerCase().includes(t)),
  )
  const n = (s: TrialStatus) => (trials ?? []).filter((x) => x.status === s).length
  const today = new Date().toISOString().slice(0, 10)

  return (
    <div className="page">
      <PageHeader title="การทดลอง / Trial" sub={`${trials?.length ?? 0} รายการ · เปิดทดสอบแยกจากปัญหาได้`} actions={<Link className="btn primary" to="/trials/new">+ เปิดการทดลอง</Link>} />
      <section className="kpis k3" aria-label="สรุปการทดลอง">
        <button type="button" className={'kpi glass' + (st === 'Plan' ? ' on' : '')} style={{ textAlign: 'left', color: 'inherit' }} onClick={() => setSt(st === 'Plan' ? '' : 'Plan')}><div className="l">รอทดสอบ</div><div className="v" style={{ color: 'var(--amber)' }}><CountUp value={n('Plan')} /></div></button>
        <button type="button" className={'kpi glass' + (st === 'Testing' ? ' on' : '')} style={{ textAlign: 'left', color: 'inherit' }} onClick={() => setSt(st === 'Testing' ? '' : 'Testing')}><div className="l">กำลังทดสอบ</div><div className="v" style={{ color: 'var(--blue-2)' }}><CountUp value={n('Testing')} /></div></button>
        <button type="button" className={'kpi glass' + (st === 'Done' ? ' on' : '')} style={{ textAlign: 'left', color: 'inherit' }} onClick={() => setSt(st === 'Done' ? '' : 'Done')}><div className="l">เสร็จแล้ว</div><div className="v" style={{ color: 'var(--mint)' }}><CountUp value={n('Done')} /></div></button>
      </section>
      <div className="card glass">
        <label className="searchbox">
          <IconSearch />
          <span className="sr">ค้นหาการทดลอง</span>
          <input className="input" type="search" placeholder="ค้นหา Trial No., หัวข้อ, Model, ผู้ทดสอบ…" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <div className="chips" aria-label="กรองสถานะ">
          <button type="button" className={'chip' + (!st ? ' on' : '')} onClick={() => setSt('')}>ทั้งหมด</button>
          {TRIAL_STATUSES.map((s) => <button key={s} type="button" className={'chip' + (st === s ? ' on' : '')} onClick={() => setSt(s)}>{TRIAL_LABEL[s]}</button>)}
        </div>
        <div className="chips" aria-label="กรองเครื่อง">
          <button type="button" className={'chip' + (!mid ? ' on' : '')} onClick={() => setMid('')}>ทุกเครื่อง</button>
          {(machines ?? []).map((m) => <button key={m.id} type="button" className={'chip' + (mid === m.id ? ' on' : '')} onClick={() => setMid(m.id)}>{m.code}</button>)}
        </div>
      </div>
      <div className="list">
        {!trials && <Skeleton rows={4} />}
        {rows.map((x) => {
          const total = x.items.length
          const ok = x.items.filter((i) => i.result === 'OK').length
          const ng = x.items.filter((i) => i.result === 'NG').length
          const late = x.due && x.due < today && x.status !== 'Done' && x.status !== 'Cancelled'
          return (
            <Link key={x.id} to={`/trials/${x.id}`} className="item trial-row">
              <div className="body">
                <div className="row between" style={{ gap: 6 }}>
                  <span className="t">{x.trialNo}{x.machineId ? ` · ${mcode.get(x.machineId) ?? ''}` : ''}</span>
                  <span className="row" style={{ gap: 6 }}>
                    {x.result && <span className={'pill ' + (x.result === 'OK' ? 'st-closed' : 'sev-line')}>{x.result}</span>}
                    <span className={'pill ' + ST_CLASS[x.status]}>{TRIAL_LABEL[x.status]}</span>
                  </span>
                </div>
                <div className="clamp">{x.title}</div>
                <div className="tr-bar" aria-label={`ผล ${ok} OK ${ng} NG จาก ${total}`}>
                  <i className="ok" style={{ width: `${total ? (ok / total) * 100 : 0}%` }} />
                  <i className="ng" style={{ width: `${total ? (ng / total) * 100 : 0}%` }} />
                </div>
                <div className="sub row" style={{ gap: 8 }}>
                  <span>{ok + ng}/{total} ข้อ{ng ? ` · NG ${ng}` : ''}</span>
                  {x.model && <span>{x.model}</span>}
                  {x.owner && <span>ผู้ทดสอบ {x.owner}</span>}
                  {x.due && <span className={late ? 'late' : ''}>ภายใน {fmtDate(x.due)}</span>}
                  {x.logId && <span>ปัญหา {logNo?.get(x.logId) ?? ''}</span>}
                </div>
              </div>
            </Link>
          )
        })}
        {trials && !rows.length && <div className="empty glass">{trials.length ? 'ไม่พบการทดลองที่ค้นหา' : 'ยังไม่มีการทดลอง · กด “+ เปิดการทดลอง” เพื่อเริ่ม'}</div>}
      </div>
    </div>
  )
}
