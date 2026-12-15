import { useLiveQuery } from 'dexie-react-hooks'
import { Link } from 'react-router-dom'
import { Thumb } from '../components/Photos'
import { PageHeader } from '../components/ui'
import { db } from '../lib/db'

export default function Machines() {
  const machines = useLiveQuery(() => db.machines.orderBy('code').toArray(), [])
  const covers = useLiveQuery(async () => {
    const out = new Map<string, Blob>()
    for (const p of await db.photos.where('ownerType').equals('machine').sortBy('createdAt')) if (!out.has(p.ownerId)) out.set(p.ownerId, p.thumb)
    return out
  }, [])
  const counts = useLiveQuery(async () => {
    const m = new Map<string, { open: number; all: number }>()
    for (const l of await db.logs.toArray()) {
      const c = m.get(l.machineId) ?? { open: 0, all: 0 }
      c.all++
      if (l.status !== 'Closed') c.open++
      m.set(l.machineId, c)
    }
    return m
  }, [])
  return (
    <div className="page">
      <PageHeader title="เครื่องจักร" sub={`${machines?.length ?? 0} เครื่อง`} actions={<Link className="btn primary" to="/machines/new">+ เพิ่มเครื่องจักร</Link>} />
      <div className="machines">
        {(machines ?? []).map((m) => (
          <Link key={m.id} to={`/machines/${m.id}`} className={'mcard glass' + (m.active ? '' : ' off')}>
            {covers?.get(m.id) ? <Thumb blob={covers.get(m.id)} alt={m.name} className="cover" /> : <div className="cover">ยังไม่มีรูป · แตะเพื่อเพิ่ม</div>}
            <div className="info">
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 600 }}>{m.code} {!m.active && <span className="pill">Inactive</span>}</div>
                <div className="sub">{m.name}{m.line ? ` · Line ${m.line}` : ''}</div>
                <div className="sub"><span className="pill">{m.type || 'Robot'}</span> {[m.brand, m.robotModel].filter(Boolean).join(' ')}</div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <span className={'pill ' + ((counts?.get(m.id)?.open ?? 0) ? 'st-open' : 'st-closed')}>ค้าง {counts?.get(m.id)?.open ?? 0}</span>
                <div className="sub" style={{ marginTop: 4 }}>ทั้งหมด {counts?.get(m.id)?.all ?? 0}</div>
              </div>
            </div>
          </Link>
        ))}
      </div>
    </div>
  )
}
