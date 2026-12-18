import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { IconSearch } from '../components/Icons'
import { Thumb } from '../components/Photos'
import { StockSheet, type MoveType } from '../components/StockSheet'
import { PageHeader } from '../components/ui'
import { Skeleton, SwipeRow } from '../components/Micro'
import { CountUp } from '../components/CountUp'
import { db, type Spare } from '../lib/db'

export default function Spares() {
  const [sp, setSp] = useSearchParams()
  const logId = sp.get('log') ?? ''
  const spares = useLiveQuery(() => db.spares.toArray(), [])
  const machines = useLiveQuery(() => db.machines.orderBy('code').toArray(), [])
  const forLog = useLiveQuery(async () => (logId ? db.logs.get(logId) : undefined), [logId])
  const covers = useLiveQuery(async () => {
    const out = new Map<string, Blob>()
    for (const p of await db.photos.where('ownerType').equals('spare').sortBy('createdAt')) if (!out.has(p.ownerId)) out.set(p.ownerId, p.thumb)
    return out
  }, [])
  const [q, setQ] = useState('')
  const [mid, setMid] = useState(sp.get('m') ?? '')
  const [low, setLow] = useState(false)
  const [sheet, setSheet] = useState<{ s: Spare; t: MoveType } | null>(null)

  const mcode = useMemo(() => new Map((machines ?? []).map((m) => [m.id, m.code])), [machines])
  const rows = useMemo(() => {
    const t = q.trim().toLowerCase()
    return (spares ?? [])
      .filter((s) => !mid || s.machineId === mid || (mid !== '' && !s.machineId))
      .filter((s) => !low || s.qty <= s.minQty)
      .filter((s) => !t || [s.name, s.partNo, s.maker, s.spec, s.location, s.category, s.supplier].join(' ').toLowerCase().includes(t))
      .sort((a, b) => Number(b.qty <= b.minQty) - Number(a.qty <= a.minQty) || a.name.localeCompare(b.name, 'th'))
  }, [spares, q, mid, low])
  const lowN = (spares ?? []).filter((s) => s.qty <= s.minQty).length
  const value = (spares ?? []).reduce((a, s) => a + (s.price ?? 0) * s.qty, 0)

  return (
    <div className="page">
      <PageHeader title="อะไหล่ Robot" sub={`${spares?.length ?? 0} รายการ · ใกล้หมด ${lowN}`} actions={<Link className="btn primary" to="/spares/new">+ เพิ่มอะไหล่</Link>} />
      {forLog && (
        <div className="sync-banner">
          <span>เลือกอะไหล่ที่เบิกให้ <b>{forLog.logNo}</b> แล้วกด “เบิก”</span>
          <button type="button" className="btn small" onClick={() => { sp.delete('log'); setSp(sp, { replace: true }) }}>ยกเลิก</button>
        </div>
      )}
      <section className="kpis k3" aria-label="สรุปอะไหล่">
        <div className="kpi glass"><div className="l">รายการทั้งหมด</div><div className="v"><CountUp value={spares?.length ?? 0} /></div><div className="sub">ชิ้นรวม <CountUp value={(spares ?? []).reduce((a, s) => a + s.qty, 0)} /></div></div>
        <button type="button" className={'kpi glass' + (low ? ' on' : '')} onClick={() => setLow((v) => !v)} style={{ textAlign: 'left', color: 'inherit' }}>
          <div className="l">ใกล้หมด / ต้องสั่ง</div><div className="v" style={{ color: lowN ? '#ff8a8a' : 'var(--mint)' }}><CountUp value={lowN} /></div><div className="sub">{low ? 'กำลังกรอง · แตะเพื่อดูทั้งหมด' : 'แตะเพื่อกรอง'}</div>
        </button>
        <div className="kpi glass"><div className="l">มูลค่าคงคลัง</div><div className="v" style={{ fontSize: 26 }}>{value ? <CountUp value={Math.round(value)} /> : '-'}</div><div className="sub">บาท (เฉพาะที่ใส่ราคา)</div></div>
      </section>
      <div className="card glass">
        <label className="searchbox">
          <IconSearch />
          <span className="sr">ค้นหาอะไหล่</span>
          <input className="input" type="search" placeholder="ค้นหา ชื่อ, Part No., ยี่ห้อ, ที่เก็บ…" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <div className="chips" aria-label="กรองเครื่อง">
          <button type="button" className={'chip' + (!mid ? ' on' : '')} onClick={() => setMid('')}>ทุกเครื่อง</button>
          {(machines ?? []).map((m) => <button key={m.id} type="button" className={'chip' + (mid === m.id ? ' on' : '')} onClick={() => setMid(m.id)}>{m.code}</button>)}
          <button type="button" className={'chip' + (low ? ' on' : '')} onClick={() => setLow((v) => !v)}>ใกล้หมด</button>
        </div>
      </div>
      <div className="list">
        {rows.map((s, i) => {
          const isLow = s.qty <= s.minQty
          return (
            <SwipeRow key={s.id} actions={[
              { label: 'เบิก', tint: '#ff9f6b', onClick: () => setSheet({ s, t: 'out' }) },
              { label: 'รับ', tint: '#6fd3b8', onClick: () => setSheet({ s, t: 'in' }) },
              { label: 'นับยอด', tint: '#7fb6e8', onClick: () => setSheet({ s, t: 'adjust' }) },
            ]}>
            <div className={'item spare' + (isLow ? ' low' : '')} style={{ ['--d' as string]: `${Math.min(i, 12) * 30}ms` }}>
              <Link to={`/spares/${s.id}`} className="spare-main">
                {covers?.get(s.id) ? <Thumb blob={covers.get(s.id)} alt="" className="thumb" /> : <div className="thumb" aria-hidden="true">⚙</div>}
                <div className="body">
                  <span className="t">{s.name}</span>
                  <div className="sub mono">{s.partNo || '—'}</div>
                  <div className="sub row" style={{ gap: 6 }}>
                    <span className="pill">{s.machineId ? mcode.get(s.machineId) ?? '?' : 'ใช้ร่วม'}</span>
                    {s.category && <span>{s.category}</span>}
                    {s.location && <span>📍 {s.location}</span>}
                  </div>
                </div>
              </Link>
              <div className="spare-qty">
                <div className={'q' + (isLow ? ' low' : '')}>{s.qty}<small> {s.unit}</small></div>
                <div className="sub">min {s.minQty}</div>
                <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                  <button type="button" className="btn small" onClick={() => setSheet({ s, t: 'out' })}>เบิก</button>
                  <button type="button" className="btn small" onClick={() => setSheet({ s, t: 'in' })}>รับ</button>
                </div>
              </div>
            </div>
            </SwipeRow>
          )
        })}
        {!spares && <Skeleton rows={4} />}
        {spares && !rows.length && <div className="empty glass">{spares.length ? 'ไม่พบอะไหล่ที่ค้นหา' : 'ยังไม่มีอะไหล่ · กด “+ เพิ่มอะไหล่” เพื่อเริ่ม'}</div>}
      </div>
      {sheet && <StockSheet spare={sheet.s} initial={sheet.t} logId={logId} onClose={() => setSheet(null)} />}
    </div>
  )
}
