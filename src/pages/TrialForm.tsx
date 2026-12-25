import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Lightbox, PhotoTile } from '../components/Photos'
import { Chips, Field, Group, PageHeader, useToast } from '../components/ui'
import { HoldButton, SaveButton } from '../components/Micro'
import { db, getSetting, nextTrialNo, REPORTER_DEFAULT, removeSynced, restoreSynced, snapshot, TRIAL_STATUSES, uid, type Evaluation, type Photo, type Trial, type TrialItem, type TrialStatus } from '../lib/db'
import { addAttachment } from '../lib/files'
import { fmtDate, fmtDateTime } from '../lib/format'

type Form = Omit<Trial, 'id' | 'trialNo' | 'createdAt' | 'updatedAt' | 'history'>
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10)
const EMPTY: Form = { title: '', machineId: '', model: '', program: '', purpose: '', items: [{ text: '', result: '', note: '' }], method: '', criteria: '', owner: '', requestedBy: '', planDate: today(), due: '', status: 'Plan', result: '', summary: '', logId: '', note: '' }
export const TRIAL_LABEL: Record<TrialStatus, string> = { Plan: 'วางแผน', Testing: 'กำลังทดสอบ', Done: 'เสร็จแล้ว', Cancelled: 'ยกเลิก' }

export default function TrialForm() {
  const { id } = useParams()
  const isNew = !id
  const [sp] = useSearchParams()
  const nav = useNavigate()
  const toast = useToast()
  const trial = useLiveQuery(async () => (id ? (await db.trials.get(id)) ?? null : null), [id])
  const machines = useLiveQuery(() => db.machines.orderBy('code').toArray(), [])
  const parts = useLiveQuery(() => db.parts.orderBy('model').toArray(), [])
  const logs = useLiveQuery(() => db.logs.orderBy('foundAt').reverse().limit(300).toArray(), [])
  const photos = useLiveQuery(() => (id ? db.photos.where('[ownerType+ownerId]').equals(['trial', id]).sortBy('createdAt') : []), [id])
  const [f, setF] = useState<Form>(EMPTY)
  const [loaded, setLoaded] = useState(isNew)
  const [err, setErr] = useState<Record<string, string>>({})
  const [open, setOpen] = useState<Photo | null>(null)
  const [pending, setPending] = useState<File[]>([])
  const fileRef = useRef<HTMLInputElement>(null)

  // new trial: prefill from a problem log (?log=) or a handover written on it
  useEffect(() => {
    if (!isNew) return
    ;(async () => {
      const me = String(await getSetting('userName', '')) || REPORTER_DEFAULT
      const lid = sp.get('log')
      const l = lid ? await db.logs.get(lid) : undefined
      setF((x) => ({
        ...x,
        requestedBy: me,
        ...(l
          ? {
              logId: l.id,
              machineId: l.machineId,
              model: l.model,
              program: [l.mainProgram, l.subProgram].filter(Boolean).join(' / '),
              title: `ทดสอบหลังแก้ ${l.logNo}`,
              purpose: l.symptom,
              ...(l.handover
                ? {
                    items: l.handover.items.split('\n').map((t) => t.trim()).filter(Boolean).map((text) => ({ text, result: '' as Evaluation, note: '' })),
                    method: l.handover.method,
                    criteria: l.handover.criteria,
                    owner: l.handover.to,
                    due: l.handover.due,
                    note: l.handover.note,
                  }
                : {}),
            }
          : {}),
      }))
    })()
  }, [isNew, sp])

  useEffect(() => {
    if (trial && !loaded) {
      const { id: _i, trialNo: _n, createdAt: _c, updatedAt: _u, history: _h, ...rest } = trial
      void _i; void _n; void _c; void _u; void _h
      setF({ ...EMPTY, ...rest, items: rest.items?.length ? rest.items : EMPTY.items })
      setLoaded(true)
    }
  }, [trial, loaded])

  if (!isNew && trial === null) return <div className="empty glass">ไม่พบการทดลองนี้ <Link to="/trials">กลับไปรายการ</Link></div>
  if (!loaded) return null
  const clearErr = (k: string) => err[k] && setErr(({ [k]: _drop, ...rest }) => (void _drop, rest))
  const set = <K extends keyof Form>(k: K, v: Form[K]) => {
    clearErr(k)
    setF((x) => ({ ...x, [k]: v }))
  }
  const setItem = (i: number, patch: Partial<TrialItem>) => (clearErr('items'), setF((x) => ({ ...x, items: x.items.map((it, j) => (j === i ? { ...it, ...patch } : it)) })))
  const ok = f.items.filter((i) => i.result === 'OK').length
  const ng = f.items.filter((i) => i.result === 'NG').length
  const total = f.items.filter((i) => i.text.trim()).length

  async function save() {
    const e: Record<string, string> = {}
    if (!f.title.trim()) e.title = 'ใส่หัวข้อการทดลอง'
    if (!f.items.some((i) => i.text.trim())) e.items = 'ใส่สิ่งที่ต้องทดสอบอย่างน้อย 1 ข้อ'
    setErr(e)
    if (Object.keys(e).length) {
      toast('กรอกข้อมูลที่จำเป็นให้ครบก่อนบันทึก')
      return false
    }
    const by = String(await getSetting('userName', '')) || REPORTER_DEFAULT
    const now = Date.now()
    const row = { ...f, title: f.title.trim(), items: f.items.filter((i) => i.text.trim()).map((i) => ({ ...i, text: i.text.trim() })) }
    if (isNew) {
      const tid = uid()
      await db.trials.add({ ...row, id: tid, trialNo: await nextTrialNo(), createdAt: now, updatedAt: now, history: [{ at: now, by, text: 'เปิดการทดลอง' }] })
      for (const file of pending) await addAttachment('trial', tid, file, '', 1600, 'other')
      if (row.logId) {
        const l = await db.logs.get(row.logId)
        if (l) await db.logs.update(l.id, { history: [...l.history, { at: now, by, text: `เปิดการทดลอง “${row.title}”` }], updatedAt: now })
      }
      toast('เปิดการทดลองแล้ว')
      return () => nav(`/trials/${tid}`, { replace: true })
    }
    const t = trial!
    const notes: string[] = []
    if (t.status !== row.status) notes.push(`สถานะ ${TRIAL_LABEL[t.status]} → ${TRIAL_LABEL[row.status]}`)
    if (t.result !== row.result && row.result) notes.push(`ผลรวม ${row.result}`)
    const changedItems = row.items.filter((it, i) => t.items[i]?.result !== it.result && it.result).map((it) => `${it.text}: ${it.result}`)
    if (changedItems.length) notes.push('ผล ' + changedItems.join(', '))
    if (!notes.length) notes.push('แก้ไขข้อมูล')
    await db.trials.update(t.id, { ...row, updatedAt: now, history: [...t.history, { at: now, by, text: notes.join(' · ') }] })
    toast('บันทึกแล้ว')
  }

  async function addPhotos(list: FileList | null) {
    if (!list?.length) return
    if (isNew) return setPending((p) => [...p, ...list])
    for (const file of list) await addAttachment('trial', id!, file, '', 1600, 'other')
  }

  async function remove() {
    const ids = (await db.photos.where('[ownerType+ownerId]').equals(['trial', id!]).primaryKeys()) as string[]
    const keepPhotos = await snapshot('photos', ids)
    const keep = await snapshot('trials', [id!])
    for (const pid of ids) await removeSynced('photo', 'photos', pid)
    await removeSynced('trial', 'trials', id!)
    const back = id!
    toast(`ลบ ${trial?.trialNo ?? ''} แล้ว`, {
      label: 'เลิกทำ',
      fn: async () => {
        await restoreSynced('trial', 'trials', keep)
        await restoreSynced('photo', 'photos', keepPhotos)
        nav(`/trials/${back}`)
      },
    })
    nav('/trials', { replace: true })
  }

  const link = logs?.find((l) => l.id === f.logId)
  const models = [...new Set([...(machines?.find((m) => m.id === f.machineId)?.models ?? []), ...(parts ?? []).map((p) => p.model)])]

  return (
    <div className="page">
      <PageHeader
        back
        title={isNew ? 'เปิดการทดลองใหม่' : trial!.trialNo}
        sub={isNew ? 'ทดสอบ / ทดลอง แยกจากบันทึกปัญหาได้' : `${TRIAL_LABEL[f.status]} · ${total ? `${ok + ng}/${total} ข้อ` : ''}${ng ? ` · NG ${ng}` : ''}`}
        actions={!isNew && <Link className="btn" to={`/trials/${id}/report`}>ส่ง PDF</Link>}
      />

      <section className="card glass">
        <h2>1 · หัวข้อ</h2>
        <Field label="หัวข้อการทดลอง" required error={err.title}>
          <input className="input" value={f.title} onChange={(e) => set('title', e.target.value)} placeholder="เช่น ทดลองเปลี่ยน Finger Gripper แบบใหม่ ZN4" />
        </Field>
        <div className="grid2">
          <Field label="เครื่องจักร">
            <select className="input" value={f.machineId} onChange={(e) => set('machineId', e.target.value)}>
              <option value="">ไม่ระบุ</option>
              {(machines ?? []).map((m) => <option key={m.id} value={m.id}>{m.code} · {m.name}</option>)}
            </select>
          </Field>
          <Field label="Model ชิ้นงาน">
            <input className="input" list="trial-models" value={f.model} onChange={(e) => set('model', e.target.value)} placeholder="เช่น L-325S01" />
            <datalist id="trial-models">{models.map((m) => <option key={m} value={m} />)}</datalist>
          </Field>
        </div>
        <div className="grid2">
          <Field label="Program">
            <input className="input" value={f.program} onChange={(e) => set('program', e.target.value)} placeholder="เช่น 6 / 60" />
          </Field>
          <Field label="ปัญหาที่เกี่ยวข้อง (ไม่บังคับ)">
            <select className="input" value={f.logId} onChange={(e) => set('logId', e.target.value)}>
              <option value="">ไม่ผูกกับปัญหา</option>
              {(logs ?? []).map((l) => <option key={l.id} value={l.id}>{l.logNo} · {l.symptom.slice(0, 40)}</option>)}
            </select>
          </Field>
        </div>
        {link && <div className="sub">ผูกกับ <Link to={`/logs/${link.id}`}>{link.logNo}</Link> · {link.status}</div>}
        <Field label="วัตถุประสงค์ / ที่มา">
          <textarea className="input" rows={2} value={f.purpose} onChange={(e) => set('purpose', e.target.value)} placeholder="ทดสอบเพื่ออะไร เช่น ลด Cycle time, ยืนยันการแก้ไข, ทดลองของใหม่" />
        </Field>
      </section>

      <section className="card glass">
        <div className="card-head">
          <h2>2 · สิ่งที่ต้องทดสอบ</h2>
          <span className="sub">{ok} OK · {ng} NG · เหลือ {Math.max(0, total - ok - ng)}</span>
        </div>
        <div className={'trial-items' + (err.items ? ' field' : '')}>
          {f.items.map((it, i) => (
            <div key={i} className={'trial-item ' + (it.result === 'OK' ? 'ok' : it.result === 'NG' ? 'ng' : '')}>
              <span className="ti-n">{i + 1}</span>
              <div className="ti-body">
                <input className="input" value={it.text} onChange={(e) => setItem(i, { text: e.target.value })} placeholder="รายการที่จะเทส เช่น เดินงาน Full Sequence 50 shot" aria-label={`รายการที่ ${i + 1}`} />
                <div className="row" style={{ gap: 8 }}>
                  <div className="ti-res" role="radiogroup" aria-label={`ผลรายการที่ ${i + 1}`}>
                    {(['', 'OK', 'NG'] as Evaluation[]).map((r) => (
                      <button key={r || 'none'} type="button" role="radio" aria-checked={it.result === r} className={'chip small' + (it.result === r ? ' on' : '') + (r ? ' r-' + r : '')} onClick={() => setItem(i, { result: r })}>{r || 'ยังไม่เทส'}</button>
                    ))}
                  </div>
                  <input className="input ti-note" value={it.note} onChange={(e) => setItem(i, { note: e.target.value })} placeholder="ค่าที่วัดได้ / หมายเหตุ" aria-label={`หมายเหตุรายการที่ ${i + 1}`} />
                  {f.items.length > 1 && <button type="button" className="btn small" aria-label={`ลบรายการที่ ${i + 1}`} onClick={() => set('items', f.items.filter((_, j) => j !== i))}>✕</button>}
                </div>
              </div>
            </div>
          ))}
          {err.items && <span className="err">{err.items}</span>}
        </div>
        <button type="button" className="btn small" style={{ alignSelf: 'flex-start' }} onClick={() => set('items', [...f.items, { text: '', result: '', note: '' }])}>+ เพิ่มรายการ</button>
        <Field label="วิธีทดสอบ / เงื่อนไข">
          <textarea className="input" rows={2} value={f.method} onChange={(e) => set('method', e.target.value)} placeholder="เช่น Speed 50%, กะ Day, ใช้ชิ้นงาน Lot ใหม่" />
        </Field>
        <Field label="เกณฑ์ผ่าน">
          <textarea className="input" rows={2} value={f.criteria} onChange={(e) => set('criteria', e.target.value)} placeholder="เช่น ไม่มี Alarm, จับงานไม่หลุด 50/50" />
        </Field>
      </section>

      <section className="card glass">
        <h2>3 · คนทำ และวันที่</h2>
        <div className="grid2">
          <Field label="ผู้ทดสอบ / ส่งต่อให้">
            <input className="input" value={f.owner} onChange={(e) => set('owner', e.target.value)} placeholder="ชื่อเพื่อนร่วมงาน" />
          </Field>
          <Field label="ผู้ขอทดสอบ">
            <input className="input" value={f.requestedBy} onChange={(e) => set('requestedBy', e.target.value)} />
          </Field>
          <Field label="วันที่ทดสอบ">
            <input className="input" type="date" value={f.planDate} onChange={(e) => set('planDate', e.target.value)} />
          </Field>
          <Field label="ต้องการผลภายใน">
            <input className="input" type="date" value={f.due} onChange={(e) => set('due', e.target.value)} />
          </Field>
        </div>
        <Field label="หมายเหตุ">
          <textarea className="input" rows={2} value={f.note} onChange={(e) => set('note', e.target.value)} placeholder="ข้อควรระวัง, อุปกรณ์ที่ต้องเตรียม" />
        </Field>
      </section>

      <section className="card glass">
        <h2>4 · สถานะและผลสรุป</h2>
        <Group label="สถานะ">
          <div className="chips" role="radiogroup" aria-label="สถานะ">
            {TRIAL_STATUSES.map((s) => <button key={s} type="button" role="radio" aria-checked={f.status === s} className={'chip' + (f.status === s ? ' on' : '')} onClick={() => set('status', s)}>{TRIAL_LABEL[s]}</button>)}
          </div>
        </Group>
        <Group label="ผลรวม">
          <Chips<Exclude<Evaluation, ''>> options={['OK', 'NG']} value={f.result} onChange={(v) => set('result', f.result === v ? '' : v)} label="ผลรวม" />
        </Group>
        <Field label="สรุปผล / ข้อเสนอแนะ">
          <textarea className="input" rows={3} value={f.summary} onChange={(e) => set('summary', e.target.value)} placeholder="ผลที่ได้ และจะทำอะไรต่อ" />
        </Field>
      </section>

      <section className="card glass">
        <div className="card-head">
          <h2>รูป / ไฟล์ ({(photos?.length ?? 0) + pending.length})</h2>
          <button type="button" className="btn small" onClick={() => fileRef.current?.click()}>+ เพิ่มรูป</button>
        </div>
        <input ref={fileRef} type="file" accept="image/*,application/pdf" multiple className="sr" tabIndex={-1} aria-hidden="true" onChange={(e) => { addPhotos(e.target.files); e.target.value = '' }} />
        {(photos?.length ?? 0) > 0 && <div className="photos">{photos!.map((p) => <PhotoTile key={p.id} p={p} onClick={() => setOpen(p)} />)}</div>}
        {pending.length > 0 && <div className="sub">รอบันทึก {pending.length} ไฟล์</div>}
        {!photos?.length && !pending.length && <div className="sub">รูปก่อน/ระหว่าง/หลังทดสอบ หรือใบบันทึกผลที่เขียนมือ</div>}
      </section>

      {!isNew && (
        <section className="card glass">
          <h2>ประวัติ</h2>
          <div className="hist">
            {[...trial!.history].reverse().map((h, i) => (
              <div key={i} className="row" style={{ alignItems: 'flex-start' }}>
                <span className="muted" style={{ minWidth: 128 }}>{fmtDateTime(new Date(h.at).toISOString())}</span>
                <span style={{ flex: 1 }}>{h.text} <span className="muted">· {h.by}</span></span>
              </div>
            ))}
          </div>
          <div className="sub">เปิดเมื่อ {fmtDate(trial!.createdAt)}</div>
        </section>
      )}

      <div className="stickybar glass">
        {!isNew && <HoldButton onConfirm={remove} hint="ค้างไว้">ลบ</HoldButton>}
        <button type="button" className="btn" onClick={() => nav(-1)}>ยกเลิก</button>
        <SaveButton style={{ flex: 1 }} onClick={save}>{isNew ? 'เปิดการทดลอง' : 'บันทึก'}</SaveButton>
      </div>
      {open && <Lightbox blob={open.blob} caption={open.caption} onClose={() => setOpen(null)} items={(photos ?? []).filter((p) => !p.mime || p.mime.startsWith('image/'))} startId={open.id}><button type="button" className="btn small danger" onClick={async () => { await removeSynced('photo', 'photos', open.id); setOpen(null) }}>ลบรูป</button></Lightbox>}
    </div>
  )
}
