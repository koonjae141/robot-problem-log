import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { PhotoPicker, type DraftPhoto } from '../components/Photos'
import { Chips, Field, Group, PageHeader, useToast } from '../components/ui'
import { db, DEFAULT_CATEGORIES, getSetting, nextLogNo, SEVERITIES, SHIFTS, STATUSES, uid, type Evaluation, type ProblemLog, type Severity, type Status } from '../lib/db'
import { guessShift, nowLocalInput } from '../lib/format'
import { loadDraftPhotos, saveDraftPhotos } from '../lib/photos'

type Form = Omit<ProblemLog, 'id' | 'logNo' | 'createdAt' | 'updatedAt' | 'closedAt' | 'history'>

const empty = (): Form => ({
  foundAt: nowLocalInput(),
  shift: guessShift(),
  machineId: '',
  model: '',
  material: '',
  mainProgram: '',
  subProgram: '',
  category: '',
  severity: 'Medium',
  downtimeMin: null,
  alarmCode: '',
  symptom: '',
  rootCause: '',
  correctiveAction: '',
  preventiveAction: '',
  assignee: '',
  dueDate: '',
  completedDate: '',
  status: 'Open',
  evaluation: '',
  reporter: '',
})

const LABEL: Partial<Record<keyof Form, string>> = {
  status: 'สถานะ', rootCause: 'Root Cause', correctiveAction: 'Corrective Action', symptom: 'อาการ', assignee: 'ผู้รับผิดชอบ', evaluation: 'ผลประเมิน', category: 'หมวดปัญหา', severity: 'ความรุนแรง', model: 'Model', machineId: 'เครื่องจักร', dueDate: 'กำหนดเสร็จ', completedDate: 'วันที่เสร็จ', preventiveAction: 'Preventive Action',
}

export default function LogForm() {
  const { id } = useParams()
  const nav = useNavigate()
  const toast = useToast()
  const [f, setF] = useState<Form>(empty)
  const [orig, setOrig] = useState<ProblemLog | null>(null)
  const [logNo, setLogNo] = useState('')
  const [photos, setPhotos] = useState<DraftPhoto[]>([])
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const [loaded, setLoaded] = useState(!id)

  const machines = useLiveQuery(() => db.machines.orderBy('code').toArray(), [])
  const parts = useLiveQuery(() => db.parts.orderBy('model').toArray(), [])
  const programs = useLiveQuery(() => db.programs.toArray(), [])
  const categories = useLiveQuery(() => getSetting<string[]>('categories', DEFAULT_CATEGORIES), [])
  const assignees = useLiveQuery(async () => Array.from(new Set((await db.logs.toArray()).map((l) => l.assignee).filter(Boolean))), [])

  useEffect(() => {
    if (id) {
      db.logs.get(id).then((l) => {
        if (!l) return
        setOrig(l)
        setLogNo(l.logNo)
        const { id: _i, logNo: _n, createdAt: _c, updatedAt: _u, closedAt: _cl, history: _h, ...rest } = l
        void _i; void _n; void _c; void _u; void _cl; void _h
        setF(rest)
        setLoaded(true)
      })
      loadDraftPhotos('log', id).then(setPhotos)
    } else {
      nextLogNo().then(setLogNo)
      getSetting('userName', '').then((u) => setF((x) => ({ ...x, reporter: String(u) })))
    }
  }, [id])

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }))

  const machine = machines?.find((m) => m.id === f.machineId)
  const modelOptions = useMemo(() => {
    const all = (parts ?? []).map((p) => p.model)
    if (machine?.models.length) return all.filter((m) => machine.models.includes(m))
    return all
  }, [parts, machine])
  const progForModel = (programs ?? []).filter((p) => p.model === f.model)
  const mains = Array.from(new Set(progForModel.map((p) => p.main)))
  const subs = progForModel.filter((p) => p.main === f.mainProgram)
  const seqDesc = progForModel.find((p) => p.main === f.mainProgram && p.sub === f.subProgram)?.description

  function pickModel(model: string) {
    const part = parts?.find((p) => p.model === model)
    setF((x) => ({ ...x, model, material: part?.material ?? '', mainProgram: '', subProgram: '' }))
  }

  function validate(): boolean {
    const e: Record<string, string> = {}
    if (!f.machineId) e.machineId = 'เลือกเครื่องจักร'
    if (!f.model) e.model = 'เลือก Model'
    if (!f.category) e.category = 'เลือกหมวดปัญหา'
    if (!f.symptom.trim()) e.symptom = 'ใส่อาการที่พบ'
    if (f.status === 'Closed') {
      if (!f.rootCause.trim()) e.rootCause = 'ต้องใส่ Root Cause ก่อนปิดงาน'
      if (!f.correctiveAction.trim()) e.correctiveAction = 'ต้องใส่ Corrective Action ก่อนปิดงาน'
      if (!f.evaluation) e.evaluation = 'เลือกผลประเมิน OK / NG'
    }
    setErrors(e)
    return Object.keys(e).length === 0
  }

  async function save(asDraftOpen = false) {
    if (!asDraftOpen && !validate()) {
      toast('กรอกข้อมูลที่จำเป็นให้ครบก่อนบันทึก')
      return
    }
    setSaving(true)
    try {
      const now = Date.now()
      const by = f.reporter || 'ไม่ระบุ'
      const closedAt = f.status === 'Closed' ? orig?.closedAt ?? now : null
      const completedDate = f.status === 'Closed' && !f.completedDate ? nowLocalInput().slice(0, 10) : f.completedDate
      let logId = id
      if (orig && id) {
        const changes = (Object.keys(LABEL) as (keyof Form)[])
          .filter((k) => String(orig[k] ?? '') !== String((k === 'completedDate' ? completedDate : f[k]) ?? ''))
          .map((k) => (k === 'status' ? `สถานะ ${orig.status} → ${f.status}` : `แก้ ${LABEL[k]}`))
        const pc = photos.filter((p) => !p.id && !p.removed).length
        if (pc) changes.push(`เพิ่มรูป ${pc} รูป`)
        const rc = photos.filter((p) => p.id && p.removed).length
        if (rc) changes.push(`ลบรูป ${rc} รูป`)
        const history = changes.length ? [...orig.history, { at: now, by, text: changes.join(', ') }] : orig.history
        await db.logs.update(id, { ...f, completedDate, closedAt, updatedAt: now, history })
      } else {
        logId = uid()
        const no = await nextLogNo(new Date(f.foundAt))
        await db.logs.add({ ...f, completedDate, id: logId, logNo: no, createdAt: now, updatedAt: now, closedAt, history: [{ at: now, by, text: 'สร้างบันทึก' }] })
      }
      await saveDraftPhotos('log', logId!, photos)
      toast('บันทึกแล้ว')
      nav(`/logs/${logId}`, { replace: true })
    } catch (err) {
      toast('บันทึกไม่สำเร็จ: ' + (err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  if (!loaded || !machines || !parts) return null

  return (
    <div className="page">
      <PageHeader back title={id ? 'แก้ไขบันทึกปัญหา' : 'บันทึกปัญหาใหม่'} sub={`${logNo || '…'} · กะ ${f.shift}`} />

      <section className="card glass">
        <h2>1 · เครื่องจักรและชิ้นงาน</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
          <Field label="วันเวลาที่พบ" required>
            <input className="input" type="datetime-local" value={f.foundAt} onChange={(e) => set('foundAt', e.target.value)} />
          </Field>
          <Group label="กะ">
            <div className="seg">
              {SHIFTS.map((s) => (
                <button key={s} type="button" className={f.shift === s ? 'on' : ''} onClick={() => set('shift', s)}>{s}</button>
              ))}
            </div>
          </Group>
        </div>
        <Group label="เครื่องจักร" required error={errors.machineId}>
          <div className="chips">
            {machines.filter((m) => m.active || m.id === f.machineId).map((m) => (
              <button key={m.id} type="button" className={'chip' + (f.machineId === m.id ? ' on' : '')} onClick={() => { set('machineId', m.id); if (m.models.length && f.model && !m.models.includes(f.model)) pickModel('') }}>
                {m.code}
              </button>
            ))}
            <Link className="chip" style={{ display: 'inline-flex', alignItems: 'center' }} to="/machines/new">+ เพิ่มเครื่อง</Link>
          </div>
        </Group>
        <Field label="Model" required error={errors.model}>
          <select className="input" value={f.model} onChange={(e) => pickModel(e.target.value)}>
            <option value="">— เลือก Model —</option>
            {modelOptions.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
        </Field>
        {f.material && <div className="sub">Material: <span className="pill st-progress">{f.material}</span></div>}
        <div className="grid2">
          <Field label="Main Program">
            {mains.length ? (
              <select className="input" value={f.mainProgram} onChange={(e) => setF((x) => ({ ...x, mainProgram: e.target.value, subProgram: '' }))}>
                <option value="">—</option>
                {mains.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            ) : (
              <input className="input" inputMode="numeric" value={f.mainProgram} onChange={(e) => set('mainProgram', e.target.value)} placeholder="เช่น 6" />
            )}
          </Field>
          <Field label="Sub Program">
            {subs.length ? (
              <select className="input" value={f.subProgram} onChange={(e) => set('subProgram', e.target.value)}>
                <option value="">—</option>
                {subs.map((p) => <option key={p.id} value={p.sub}>{p.sub} · {p.description}</option>)}
              </select>
            ) : (
              <input className="input" inputMode="numeric" value={f.subProgram} onChange={(e) => set('subProgram', e.target.value)} placeholder="เช่น 60" />
            )}
          </Field>
        </div>
        {seqDesc && <div className="sub">Sequence: {seqDesc}</div>}
      </section>

      <section className="card glass">
        <h2>2 · ปัญหาที่พบ</h2>
        <Group label="หมวดปัญหา" required error={errors.category}>
          <Chips label="หมวดปัญหา" options={categories ?? DEFAULT_CATEGORIES} value={f.category} onChange={(v) => set('category', v)} />
        </Group>
        <Group label="ความรุนแรง" required>
          <div className="seg">
            {SEVERITIES.map((s) => (
              <button key={s} type="button" className={(f.severity === s ? 'on' : '') + (s === 'Line Stop' ? ' warn' : '')} onClick={() => set('severity', s as Severity)}>{s}</button>
            ))}
          </div>
        </Group>
        <div className="grid2">
          <Field label="Downtime (นาที)">
            <input className="input" type="number" inputMode="numeric" min={0} value={f.downtimeMin ?? ''} onChange={(e) => set('downtimeMin', e.target.value === '' ? null : Number(e.target.value))} placeholder="เช่น 25" />
          </Field>
          <Field label="Alarm Code">
            <input className="input" value={f.alarmCode} onChange={(e) => set('alarmCode', e.target.value)} placeholder="เช่น SRVO-050" />
          </Field>
        </div>
        <Field label="อาการที่พบ (Issue Found)" required error={errors.symptom}>
          <textarea className="input" rows={3} value={f.symptom} onChange={(e) => set('symptom', e.target.value)} placeholder="เช่น Gripper จับชิ้นงานไม่แน่น ชิ้นงานเอียงตอนวางลง jig" />
        </Field>
        <Field label="ผู้บันทึก">
          <input className="input" value={f.reporter} onChange={(e) => set('reporter', e.target.value)} placeholder="ชื่อผู้บันทึก" />
        </Field>
      </section>

      <section className="card glass">
        <h2>3 · รูปภาพ</h2>
        <PhotoPicker photos={photos} onChange={setPhotos} defaultTag={f.status === 'Closed' || f.status === 'Waiting Verify' ? 'after' : 'before'} />
      </section>

      <section className="card glass">
        <h2>4 · การแก้ไขและติดตาม</h2>
        <Field label="Root Cause" error={errors.rootCause}>
          <textarea className="input" rows={2} value={f.rootCause} onChange={(e) => set('rootCause', e.target.value)} placeholder="สาเหตุ" />
        </Field>
        <Field label="Corrective Action" error={errors.correctiveAction}>
          <textarea className="input" rows={2} value={f.correctiveAction} onChange={(e) => set('correctiveAction', e.target.value)} placeholder="วิธีแก้" />
        </Field>
        <Field label="Preventive Action">
          <textarea className="input" rows={2} value={f.preventiveAction} onChange={(e) => set('preventiveAction', e.target.value)} placeholder="ป้องกันการเกิดซ้ำ" />
        </Field>
        <div className="grid2">
          <Field label="ผู้รับผิดชอบ (Assigned To)">
            <input className="input" list="assignees" value={f.assignee} onChange={(e) => set('assignee', e.target.value)} placeholder="ชื่อ" />
            <datalist id="assignees">{(assignees ?? []).map((a) => <option key={a} value={a} />)}</datalist>
          </Field>
          <Field label="กำหนดเสร็จ">
            <input className="input" type="date" value={f.dueDate} onChange={(e) => set('dueDate', e.target.value)} />
          </Field>
        </div>
        <Group label="สถานะงาน">
          <div className="chips">
            {STATUSES.map((s) => (
              <button key={s} type="button" className={'chip' + (f.status === s ? ' on' : '')} onClick={() => set('status', s as Status)}>{s}</button>
            ))}
          </div>
        </Group>
        <div className="grid2">
          <Group label="ผลประเมิน (Evaluation)" required={f.status === 'Closed'} error={errors.evaluation}>
            <div className="seg">
              {(['', 'OK', 'NG'] as Evaluation[]).map((v) => (
                <button key={v || 'none'} type="button" className={f.evaluation === v ? 'on' : ''} onClick={() => set('evaluation', v)}>{v || '—'}</button>
              ))}
            </div>
          </Group>
          <Field label="วันที่เสร็จจริง">
            <input className="input" type="date" value={f.completedDate} onChange={(e) => set('completedDate', e.target.value)} />
          </Field>
        </div>
      </section>

      <div className="stickybar glass">
        <button type="button" className="btn" onClick={() => nav(-1)} disabled={saving}>ยกเลิก</button>
        <button type="button" className="btn primary" onClick={() => save()} disabled={saving}>{saving ? 'กำลังบันทึก…' : 'บันทึก'}</button>
      </div>
    </div>
  )
}
