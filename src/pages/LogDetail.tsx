import { useLiveQuery } from 'dexie-react-hooks'
import { useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Lightbox, PhotoTile } from '../components/Photos'
import { addAttachment, openAttachment } from '../lib/files'
import { changeStatus } from '../lib/logs'
import { StatusSlider } from '../components/StatusSlider'
import { PageHeader, useToast } from '../components/ui'
import { HoldButton } from '../components/Micro'
import { TRIAL_LABEL } from './TrialForm'
import { db, getSetting, REPORTER_DEFAULT, removeSynced, restoreSynced, snapshot, type Photo, type Status } from '../lib/db'
import { fmtDate, fmtDateTime, statusClass } from '../lib/format'

export default function LogDetail() {
  const { id } = useParams()
  const nav = useNavigate()
  const toast = useToast()
  const log = useLiveQuery(() => db.logs.get(id!), [id])
  const machine = useLiveQuery(async () => (log ? db.machines.get(log.machineId) : undefined), [log?.machineId])
  const photos = useLiveQuery(() => db.photos.where('[ownerType+ownerId]').equals(['log', id!]).sortBy('createdAt'), [id])
  const [open, setOpen] = useState<Photo | null>(null)
  const [attaching, setAttaching] = useState('')
  const used = useLiveQuery(async () => {
    const out: { spareId: string; name: string; partNo: string; unit: string; type: string; qty: number; at: number }[] = []
    for (const sp of await db.spares.toArray()) for (const m of sp.moves ?? []) if (m.logId === id) out.push({ spareId: sp.id, name: sp.name, partNo: sp.partNo, unit: sp.unit, type: m.type, qty: m.qty, at: m.at })
    return out.sort((a, b) => a.at - b.at)
  }, [id])
  const reportRef = useRef<HTMLInputElement>(null)
  const trials = useLiveQuery(() => db.trials.where('logId').equals(id!).toArray(), [id])

  if (log === undefined) return null
  if (log === null || !log) return <div className="empty glass">ไม่พบบันทึกนี้ <Link to="/logs">กลับไปรายการ</Link></div>

  const before = (photos ?? []).filter((p) => p.tag === 'before')
  const after = (photos ?? []).filter((p) => p.tag === 'after')
  const reports = (photos ?? []).filter((p) => p.tag === 'file')
  const others = (photos ?? []).filter((p) => p.tag !== 'before' && p.tag !== 'after' && p.tag !== 'file')
  const show = (p: Photo) => (p.mime && !p.mime.startsWith('image/') ? openAttachment(p) : setOpen(p))

  async function attachReports(list: FileList | null) {
    if (!log || !list?.length) return
    const files = [...list]
    const day = new Date().toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' })
    try {
      for (let i = 0; i < files.length; i++) {
        setAttaching(`กำลังแนบ ${i + 1}/${files.length}…`)
        await addAttachment('log', log.id, files[i], `รายงาน ${day}${files.length > 1 ? ` (${i + 1})` : ''}`, 2400)
      }
      const now = Date.now()
      const by = String(await getSetting('userName', '')) || REPORTER_DEFAULT
      await db.logs.update(log.id, { updatedAt: now, history: [...log.history, { at: now, by, text: `แนบรูปรายงาน ${files.length} ไฟล์` }] })
      toast(`แนบรูปรายงาน ${files.length} ไฟล์แล้ว`)
    } catch (e) {
      toast('แนบไม่สำเร็จ: ' + (e as Error).message)
    } finally {
      setAttaching('')
    }
  }

  async function quickStatus(s: Status) {
    if (!log) return
    const r = await changeStatus(log, s)
    if (r === 'edit') {
      nav(`/logs/${log.id}/edit?status=Closed`)
      toast('ใส่ Root Cause, Corrective Action และผล OK/NG ก่อนปิดงาน')
    } else if (r === 'ok') toast(`เปลี่ยนสถานะเป็น ${s}`)
  }

  async function remove() {
    const ids = (await db.photos.where('[ownerType+ownerId]').equals(['log', log!.id]).primaryKeys()) as string[]
    const keepPhotos = await snapshot('photos', ids)
    const keepLog = await snapshot('logs', [log!.id])
    for (const pid of ids) await removeSynced('photo', 'photos', pid)
    await removeSynced('log', 'logs', log!.id)
    const back = log!.id
    toast(`ลบ ${log!.logNo} แล้ว`, {
      label: 'เลิกทำ',
      fn: async () => {
        await restoreSynced('log', 'logs', keepLog)
        await restoreSynced('photo', 'photos', keepPhotos)
        nav(`/logs/${back}`)
      },
    })
    nav('/logs', { replace: true })
  }

  return (
    <div className="page">
      <PageHeader
        back
        title={log.logNo}
        sub={<span className="row" style={{ gap: 8 }}><span className={'pill ' + statusClass(log.status)}>{log.status}</span>{log.evaluation && <span className={'pill ' + (log.evaluation === 'OK' ? 'st-closed' : 'sev-line')}>{log.evaluation}</span>}{log.severity === 'Line Stop' && <span className="pill sev-line">Line Stop</span>}</span>}
        actions={<div className="row" style={{ gap: 8 }}><Link className="btn" to={`/logs/${log.id}/report`}>ส่งรีพอร์ต PDF</Link><Link className="btn primary" to={`/logs/${log.id}/edit`}>แก้ไข</Link></div>}
      />

      <section className="card glass">
        <h2>อาการที่พบ</h2>
        <div style={{ whiteSpace: 'pre-wrap', fontSize: 16 }}>{log.symptom}</div>
        <dl className="dl">
          <dt>พบเมื่อ</dt><dd>{fmtDateTime(log.foundAt)}{log.shift ? ` · กะ ${log.shift}` : ""}</dd>
          <dt>เครื่องจักร</dt><dd>{machine ? `${machine.code} · ${machine.name}` : '-'}</dd>
          <dt>Model</dt><dd>{log.model} {log.material && <span className="muted">({log.material})</span>}</dd>
          <dt>Program</dt><dd>{log.mainProgram || '-'} / {log.subProgram || '-'}</dd>
          <dt>หมวด</dt><dd>{log.category} · {log.severity}</dd>
          <dt>Downtime</dt><dd>{log.downtimeMin != null ? `${log.downtimeMin} นาที` : '-'}</dd>
          <dt>Alarm</dt><dd>{log.alarmCode || '-'}</dd>
          <dt>ผู้บันทึก</dt><dd>{log.reporter || '-'}</dd>
        </dl>
      </section>

      <section className="card glass handover">
        <div className="card-head">
          <h2>ส่งต่องาน / ทดสอบ</h2>
          <div className="row" style={{ gap: 8 }}>
            <Link className="btn small" to={`/trials/new?log=${log.id}`}>+ เปิดการทดลอง</Link>
            <Link className="btn small primary" to={`/logs/${log.id}/report?kind=test`}>{log.handover ? 'แก้ใบขอทดสอบ' : '+ ใบขอทดสอบ'}</Link>
          </div>
        </div>
        {log.handover ? (
          <>
            <div className="sub">ส่งให้ <b>{log.handover.to || '-'}</b>{log.handover.due ? ` · ต้องการภายใน ${fmtDate(log.handover.due)}` : ''} · {fmtDateTime(new Date(log.handover.at).toISOString())} โดย {log.handover.by}</div>
            <ol className="handover-items">{log.handover.items.split('\n').map((x) => x.trim()).filter(Boolean).map((x, i) => <li key={i}>{x}</li>)}</ol>
          </>
        ) : (
          !trials?.length && <div className="sub">เขียนสิ่งที่ต้องเทสต่อ แล้วส่งเป็น PDF ให้เพื่อนร่วมงาน (LINE / อีเมล) มีช่อง OK/NG และช่องเซ็นให้กรอกต่อ</div>
        )}
        {!!trials?.length && (
          <div className="list">
            {trials.map((t) => (
              <Link key={t.id} to={`/trials/${t.id}`} className="item"><div className="body"><span className="t">{t.trialNo} · {t.title}</span><span className="sub">{TRIAL_LABEL[t.status]}{t.result ? ` · ${t.result}` : ''} · {t.items.filter((i) => i.result).length}/{t.items.length} ข้อ</span></div></Link>
            ))}
          </div>
        )}
      </section>

      <section className="card glass">
        <div className="card-head">
          <h2>รูปรายงาน / ไฟล์ ({reports.length})</h2>
          <button type="button" className="btn small primary" disabled={!!attaching} onClick={() => reportRef.current?.click()}>{attaching || '+ แนบรูปรายงาน'}</button>
        </div>
        <input ref={reportRef} type="file" accept="image/*,application/pdf" multiple className="sr" tabIndex={-1} aria-hidden="true" onChange={(e) => { attachReports(e.target.files); e.target.value = '' }} />
        {reports.length ? (
          <div className="photos">{reports.map((p) => <PhotoTile key={p.id} p={p} onClick={() => show(p)} />)}</div>
        ) : (
          <div className="sub">ถ่ายหรือเลือกรูปใบ Trial Report / รายงานที่เขียนมือ แนบเข้าบันทึกนี้ได้ทีละหลายรูป (PDF ได้)</div>
        )}
      </section>

      <section className="card glass">
        <h2>รูปภาพ ({(photos?.length ?? 0) - reports.length})</h2>
        {(photos?.length ?? 0) - reports.length === 0 ? (
          <div className="empty">ยังไม่มีรูป <Link to={`/logs/${log.id}/edit`}>เพิ่มรูป</Link></div>
        ) : (
          <>
            <div className="ba">
              <div>
                <h3 style={{ color: 'var(--amber)' }}>ก่อนแก้</h3>
                <div className="photos">{before.map((p) => <PhotoTile key={p.id} p={p} onClick={() => setOpen(p)} />)}</div>
                {!before.length && <div className="sub">—</div>}
              </div>
              <div>
                <h3 style={{ color: 'var(--mint)' }}>หลังแก้</h3>
                <div className="photos">{after.map((p) => <PhotoTile key={p.id} p={p} onClick={() => setOpen(p)} />)}</div>
                {!after.length && <div className="sub">—</div>}
              </div>
            </div>
            {others.length > 0 && <div className="photos">{others.map((p) => <PhotoTile key={p.id} p={p} onClick={() => show(p)} />)}</div>}
          </>
        )}
      </section>

      <section className="card glass">
        <h2>การแก้ไข</h2>
        <dl className="dl">
          <dt>Root Cause</dt><dd>{log.rootCause || '-'}</dd>
          <dt>Corrective</dt><dd>{log.correctiveAction || '-'}</dd>
          <dt>Preventive</dt><dd>{log.preventiveAction || '-'}</dd>
          <dt>ผู้รับผิดชอบ</dt><dd>{log.assignee || '-'}</dd>
          <dt>กำหนดเสร็จ</dt><dd>{log.dueDate ? fmtDate(log.dueDate) : '-'}</dd>
          <dt>เสร็จจริง</dt><dd>{log.completedDate ? fmtDate(log.completedDate) : '-'}</dd>
        </dl>
        <div className="sub">ลากหยดน้ำ หรือแตะสถานะเพื่อเปลี่ยน</div>
        <StatusSlider value={log.status} onChange={quickStatus} label="เปลี่ยนสถานะ" />
      </section>

      <section className="card glass">
        <div className="card-head">
          <h2>อะไหล่ที่ใช้ ({used?.length ?? 0})</h2>
          <Link className="btn small" to={`/spares?log=${log.id}&m=${log.machineId}`}>+ เบิกอะไหล่</Link>
        </div>
        {!used?.length && <div className="sub">ยังไม่มีการเบิกอะไหล่สำหรับงานนี้</div>}
        <div className="moves">
          {(used ?? []).map((u, i) => (
            <Link key={i} to={`/spares/${u.spareId}`} className={'move ' + u.type} style={{ color: 'inherit' }}>
              <span className="mv-q">{u.type === 'out' ? '−' : u.type === 'in' ? '+' : '='}{u.qty}</span>
              <span className="mv-t"><b>{u.name}</b><span className="sub">{u.partNo ? u.partNo + ' · ' : ''}{u.qty} {u.unit} · {fmtDateTime(new Date(u.at).toISOString())}</span></span>
            </Link>
          ))}
        </div>
      </section>

      <section className="card glass">
        <h2>ประวัติ</h2>
        <div className="list">
          {[...log.history].reverse().map((h, i) => (
            <div key={i} className="row" style={{ alignItems: 'flex-start', gap: 12, fontSize: 14 }}>
              <span className="muted" style={{ minWidth: 128 }}>{fmtDateTime(new Date(h.at).toISOString())}</span>
              <span style={{ flex: 1 }}>{h.text} <span className="muted">· {h.by}</span></span>
            </div>
          ))}
        </div>
        <div className="row" style={{ alignItems: 'center' }}>
          <HoldButton className="btn danger small" onConfirm={remove}>ลบบันทึกนี้</HoldButton>
          <span className="sub">กดค้างไว้ เพื่อลบ · เลิกทำได้ 5 วินาที</span>
        </div>
      </section>

      {open && <Lightbox blob={open.blob} caption={open.caption} onClose={() => setOpen(null)} items={(photos ?? []).filter((p) => !p.mime || p.mime.startsWith('image/'))} startId={open.id} />}
    </div>
  )
}
