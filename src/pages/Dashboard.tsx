import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { HBars, Heat, Leader, TrendLine } from '../components/Charts'
import { Thumb } from '../components/Photos'
import { PageHeader } from '../components/ui'
import { CountUp } from '../components/CountUp'
import { Skeleton } from '../components/Micro'
import { useSyncStatus } from '../components/SyncBadge'
import { useInstall } from '../lib/install'
import { db, type ProblemLog } from '../lib/db'
import { LogItem } from './LogList'

const DAY = 864e5

export default function Dashboard() {
  const logs = useLiveQuery(() => db.logs.toArray(), [])
  const machines = useLiveQuery(() => db.machines.orderBy('code').toArray(), [])
  const covers = useLiveQuery(async () => {
    const out = new Map<string, Blob>()
    const ps = await db.photos.where('ownerType').equals('machine').toArray()
    for (const p of ps) if (!out.has(p.ownerId)) out.set(p.ownerId, p.thumb)
    return out
  }, [])

  const sync = useSyncStatus()
  const nav = useNavigate()
  const [range, setRange] = useState<30 | 90 | 365>(90)
  const inst = useInstall()
  if (!logs || !machines)
    return (
      <div className="page">
        <PageHeader title="ภาพรวมปัญหาเครื่องจักร" />
        <Skeleton rows={4} kind="kpi" />
        <Skeleton rows={2} kind="card" />
      </div>
    )
  const now = new Date()
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime()
  const open = logs.filter((l) => l.status === 'Open')
  const progress = logs.filter((l) => l.status === 'In Progress')
  const verify = logs.filter((l) => l.status === 'Waiting Verify')
  const closedMonth = logs.filter((l) => l.status === 'Closed' && (l.closedAt ?? 0) >= monthStart)
  const ngMonth = closedMonth.filter((l) => l.evaluation === 'NG').length
  const closedAll = logs.filter((l) => l.status === 'Closed' && l.closedAt)
  const mttr = closedAll.length
    ? closedAll.reduce((s, l) => s + ((l.closedAt ?? 0) - new Date(l.foundAt).getTime()), 0) / closedAll.length / 36e5
    : null
  const downtimeMonth = logs.filter((l) => new Date(l.foundAt).getTime() >= monthStart).reduce((s, l) => s + (l.downtimeMin ?? 0), 0)
  const lineStop = open.filter((l) => l.severity === 'Line Stop').length

  const since = Date.now() - range * DAY
  const inRange = logs.filter((l) => new Date(l.foundAt).getTime() >= since)
  const tally = (key: (l: ProblemLog) => string) => {
    const m = new Map<string, number>()
    for (const l of inRange) { const k = key(l); if (k) m.set(k, (m.get(k) ?? 0) + 1) }
    return [...m.entries()].sort((a, b) => b[1] - a[1])
  }
  const byCat = tally((l) => l.category).slice(0, 7).map(([label, value]) => ({ label, value }))
  const mCodeOf = (id: string) => machines.find((m) => m.id === id)?.code ?? '-'
  const repeat = tally((l) => `${mCodeOf(l.machineId)} · ${l.category}`).filter(([, v]) => v > 1).slice(0, 5)
  const byModel = tally((l) => l.model).slice(0, 5)
  const months = Array.from({ length: 12 }, (_, i) => new Date(now.getFullYear(), now.getMonth() - 11 + i, 1))
  const trend = months.map((m) => {
    const key = `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}`
    const ls = logs.filter((l) => l.foundAt.startsWith(key))
    const dt = ls.reduce((a, l) => a + (l.downtimeMin ?? 0), 0)
    return { label: m.toLocaleDateString('th-TH', { month: 'short' }), value: ls.length, extra: `Downtime ${dt} นาที · Line Stop ${ls.filter((l) => l.severity === 'Line Stop').length}` }
  })
  const perDay = new Map<string, number>()
  for (const l of logs) { const k = l.foundAt.slice(0, 10); perDay.set(k, (perDay.get(k) ?? 0) + 1) }

  const recent = [...logs].sort((a, b) => b.foundAt.localeCompare(a.foundAt)).slice(0, 6)
  const openBy = new Map<string, number>()
  for (const l of logs) if (l.status !== 'Closed') openBy.set(l.machineId, (openBy.get(l.machineId) ?? 0) + 1)
  const mCode = new Map(machines.map((m) => [m.id, m.code]))

  return (
    <div className="page">
      <PageHeader
        title="ภาพรวมปัญหาเครื่องจักร"
        sub={now.toLocaleDateString('th-TH', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' })}
        actions={<Link className="btn primary" to="/logs/new">+ บันทึกปัญหา</Link>}
      />
      {sync.state === 'off' && (
        <Link to="/settings" className="sync-banner">
          <span><b>เครื่องนี้ยังไม่เชื่อมฐานข้อมูลออนไลน์</b> · ข้อมูลยังไม่ตรงกับเครื่องอื่น</span>
          <span className="btn small primary">เชื่อมเลย</span>
        </Link>
      )}
      {inst.canInstall && (
        <div className="install-banner">
          <span><b>ติดตั้งเป็นแอป</b> · เปิดจากหน้าจอโฮมได้ เต็มจอ ใช้ออฟไลน์ได้</span>
          <button type="button" className="btn small primary" onClick={() => inst.install()}>ติดตั้ง</button>
        </div>
      )}
      <section className="kpis" aria-label="ตัวชี้วัด">
        <Link to="/logs?status=Open" className="kpi glass" style={{ color: 'inherit' }}>
          <div className="l">งานเปิดอยู่ (Open)</div>
          <div className="v" style={{ color: 'var(--amber)' }}><CountUp value={open.length} /></div>
          <div className="sub">Line Stop {lineStop} รายการ</div>
        </Link>
        <Link to="/logs?status=In%20Progress" className="kpi glass" style={{ color: 'inherit' }}>
          <div className="l">กำลังแก้ไข</div>
          <div className="v" style={{ color: 'var(--blue-2)' }}><CountUp value={progress.length} /></div>
          <div className="sub">รอตรวจผล {verify.length} รายการ</div>
        </Link>
        <div className="kpi glass">
          <div className="l">ปิดงานเดือนนี้</div>
          <div className="v" style={{ color: 'var(--mint)' }}><CountUp value={closedMonth.length} /></div>
          <div className="sub">ผล NG {ngMonth} รายการ</div>
        </div>
        <div className="kpi glass">
          <div className="l">เวลาแก้เฉลี่ย (MTTR)</div>
          <div className="v">{mttr === null ? '-' : <CountUp value={mttr} decimals={1} />} <span className="sub" style={{ fontSize: 16 }}>ชม.</span></div>
          <div className="sub">Downtime เดือนนี้ {downtimeMonth} นาที</div>
        </div>
      </section>

      <section className="split">
        <div className="card glass" style={{ flex: '2 1 420px' }}>
          <div className="row between">
            <h2>เครื่องจักร</h2>
            <Link to="/machines/new">+ เพิ่มเครื่องจักร</Link>
          </div>
          <div className="machines">
            {machines.filter((m) => m.active).map((m) => (
              <Link key={m.id} to={`/logs?machine=${m.id}`} className="mcard">
                {covers?.get(m.id) ? <Thumb blob={covers.get(m.id)} alt={m.name} className="cover" /> : <div className="cover">ยังไม่มีรูปเครื่อง</div>}
                <div className="info">
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600 }}>{m.code}</div>
                    <div className="sub" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.name}</div>
                  </div>
                  <span className={'pill ' + ((openBy.get(m.id) ?? 0) ? 'st-open' : 'st-closed')}>ค้าง {openBy.get(m.id) ?? 0}</span>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="insights" aria-label="วิเคราะห์ปัญหา">
        <div className="card-head ins-head">
          <h2>วิเคราะห์ปัญหา</h2>
          <div className="row" style={{ gap: 8 }}>
            <div className="chips" role="group" aria-label="ช่วงเวลา">
              {([30, 90, 365] as const).map((r) => <button key={r} type="button" className={'chip' + (range === r ? ' on' : '')} onClick={() => setRange(r)}>{r === 365 ? '1 ปี' : `${r} วัน`}</button>)}
            </div>
            <Link to="/board" className="btn small">บอร์ดสถานะ ›</Link>
          </div>
        </div>
        <div className="ins-grid">
          <div className="card glass ins-trend">
            <h3>แนวโน้มปัญหา 12 เดือน</h3>
            <TrendLine points={trend} />
          </div>
          <div className="card glass">
            <h3>แยกตามหมวด <span className="sub">({inRange.length} ครั้ง)</span></h3>
            <HBars rows={byCat} onPick={(c) => nav(`/logs?q=${encodeURIComponent(c)}`)} />
          </div>
          <div className="card glass">
            <h3>ปัญหาซ้ำบ่อย (เครื่อง · หมวด)</h3>
            <Leader rows={repeat.map(([label, value]) => ({ label, value, sub: 'เกิดซ้ำ' }))} />
          </div>
          <div className="card glass">
            <h3>Model ที่มีปัญหามากสุด</h3>
            <Leader rows={byModel.map(([label, value]) => ({ label, value }))} />
          </div>
          <div className="card glass ins-heat">
            <h3>ปฏิทินปัญหา</h3>
            <Heat days={perDay} />
          </div>
        </div>
      </section>

      <section className="card glass">
        <div className="row between">
          <h2>ปัญหาล่าสุด</h2>
          <Link to="/logs">ดูทั้งหมด</Link>
        </div>
        {recent.length === 0 ? (
          <div className="empty">
            ยังไม่มีบันทึก เริ่มจากกด <Link to="/logs/new">+ บันทึกปัญหา</Link>
          </div>
        ) : (
          <div className="list">
            {recent.map((l) => (
              <LogItem key={l.id} log={l} machineCode={mCode.get(l.machineId) ?? '-'} />
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
