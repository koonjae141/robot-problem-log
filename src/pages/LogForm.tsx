import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Combo } from '../components/Combo'
import { LiquidSeg, StatusSlider } from '../components/StatusSlider'
import { PhotoPicker, type DraftPhoto } from '../components/Photos'
import { Chips, Field, Group, PageHeader, useToast } from '../components/ui'
import { SaveButton } from '../components/Micro'
import { db, DEFAULT_CATEGORIES, DEFAULT_MACHINE_TYPES, getSetting, isRobot, nextLogNo, REPORTER_DEFAULT, setSetting, SEVERITIES, SHIFTS, STATUSES, uid, type Evaluation, type ProblemLog, type Severity, type Status } from '../lib/db'
import { guessShift, nowLocalInput } from '../lib/format'
import { loadDraftPhotos, saveDraftPhotos } from '../lib/photos'

const SEV_TINT: Record<string, string> = { Low: '94,200,190', Medium: '96,165,250', High: '245,160,70', 'Line Stop': '255,84,84' }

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
  const [params] = useSearchParams()
  const [machineText, setMachineText] = useState('')
  const [newType, setNewType] = useState('Robot')
  const [newMat, setNewMat] = useState('Aluminium')
  const [catAdd, setCatAdd] = useState<string | null>(null)

  const machines = useLiveQuery(() => db.machines.orderBy('code').toArray(), [])
  const parts = useLiveQuery(() => db.parts.orderBy('model').toArray(), [])
  const programs = useLiveQuery(() => db.programs.toArray(), [])
  const categories = useLiveQuery(() => getSetting<string[]>('categories', DEFAULT_CATEGORIES), [])
  const machineTypes = useLiveQuery(() => getSetting<string[]>('machineTypes', DEFAULT_MACHINE_TYPES), [])
  const assignees = useLiveQuery(async () => Array.from(new Set((await db.logs.toArray()).map((l) => l.assignee).filter(Boolean))), [])

  useEffect(() => {
    if (id) {
      db.logs.get(id).then((l) => {
        if (!l) return
        setOrig(l)
        setLogNo(l.logNo)
        const { id: _i, logNo: _n, createdAt: _c, updatedAt: _u, closedAt: _cl, history: _h, ...rest } = l
        void _i; void _n; void _c; void _u; void _cl; void _h
        const want = params.get('status') as Status | null
        setF(want && STATUSES.includes(want) ? { ...rest, status: want } : rest)
        db.machines.get(l.machineId).then((m) => setMachineText(m?.code ?? ''))
        setLoaded(true)
      })
      loadDraftPhotos('log', id).then(setPhotos)
    } else {
      nextLogNo().then(setLogNo)
      getSetting('userName', '').then((u) => setF((x) => ({ ...x, reporter: String(u) || REPORTER_DEFAULT })))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }))

  const machine = machines?.find((m) => m.id === f.machineId)
  const newMachine = !machine && machineText.trim() !== ''
  const modelOptions = useMemo(() => {
    const all = parts ?? []
    const list = machine?.models.length ? all.filter((p) => machine.models.includes(p.model)) : all
    return list.map((p) => ({ value: p.model, hint: p.material }))
  }, [parts, machine])
  const knownPart = parts?.find((p) => p.model === f.model.trim())
  const newModel = f.model.trim() !== '' && !knownPart
  const robot = machine ? isRobot(machine) : newMachine ? /robot/i.test(newType) : true

  function pickMachine(text: string) {
    setMachineText(text)
    const m = machines?.find((x) => x.code.toLowerCase() === text.trim().toLowerCase())
    setF((x) => ({ ...x, machineId: m?.id ?? '' }))
    if (m && m.models.length && f.model && !m.models.includes(f.model)) pickModel('')
  }

  async function addCategory() {
    const c = (catAdd ?? '').trim()
    setCatAdd(null)
    if (!c) return
    const list = categories ?? DEFAULT_CATEGORIES
    if (!list.includes(c)) await setSetting('categories', [...list, c])
    set('category', c)
  }

  /** machine / model typed but not in master yet: create them so they show up next time */
  async function ensureMasters(): Promise<string> {
    let mid = f.machineId
    const code = machineText.trim()
    if (!mid && code) {
      const exist = await db.machines.where('code').equalsIgnoreCase(code).first()
      if (exist) mid = exist.id
      else {
        mid = `m-${code.replace(/\s+/g, '-')}`
        const now = Date.now()
        await db.machines.put({ id: mid, code, name: code, type: newType, line: '', brand: '', robotModel: '', location: '', models: [], active: true, note: '', createdAt: now, updatedAt: now })
        if (machineTypes && !machineTypes.includes(newType)) await setSetting('machineTypes', [...machineTypes, newType])
      }
    }
    const model = f.model.trim()
    if (model) {
      if (!(await db.parts.where('model').equals(model).count())) await db.parts.put({ id: `p-${model}`, model, material: newMat })
      const m = await db.machines.get(mid)
      if (m && m.models.length && !m.models.includes(model)) await db.machines.update(mid, { models: [...m.models, model] })
    }
    return mid
  }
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
    if (!f.machineId && !machineText.trim()) e.machineId = 'เลือกหรือพิมพ์เครื่องจักร'
    if (!f.model.trim()) e.model = 'เลือกหรือพิมพ์ Model'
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
      return false
    }
    setSaving(true)
    try {
      const machineId = await ensureMasters()
      const material = f.material || (newModel ? newMat : knownPart?.material ?? '')
      Object.assign(f, { machineId, model: f.model.trim(), material })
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
      return () => nav(`/logs/${logId}`, { replace: true })
    } catch (err) {
      toast('บันทึกไม่สำเร็จ: ' + (err as Error).message)
      return false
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
            <LiquidSeg compact label="กะ" value={f.shift} onChange={(v) => set('shift', v)} options={SHIFTS.map((s) => ({ value: s, label: s === 'Day' ? '☀ Day' : '☾ Night', tint: s === 'Day' ? '245,192,96' : '120,130,235' }))} />
          </Group>
        </div>
        <Field label="เครื่องจักร (พิมพ์หรือเลือก)" required error={errors.machineId}>
          <Combo
            ariaLabel="เครื่องจักร"
            value={machineText}
            onChange={(v) => pickMachine(v)}
            placeholder="เช่น AL3"
            options={machines.filter((m) => m.active || m.id === f.machineId).map((m) => ({ value: m.code, hint: [m.type || 'Robot', m.name !== m.code ? m.name : ''].filter(Boolean).join(' · ') }))}
            newHint={(v) => `เพิ่มเครื่องใหม่ "${v}" ตอนบันทึก`}
          />
        </Field>
        {newMachine && (
          <Field label="ประเภทเครื่องใหม่">
            <select className="input" value={newType} onChange={(e) => setNewType(e.target.value)}>
              {(machineTypes ?? DEFAULT_MACHINE_TYPES).map((t) => <option key={t}>{t}</option>)}
            </select>
          </Field>
        )}
        <Field label="Model ชิ้นงาน (พิมพ์หรือเลือก)" required error={errors.model}>
          <Combo
            ariaLabel="Model"
            value={f.model}
            onChange={(v, o) => (o ? pickModel(o.value) : setF((x) => ({ ...x, model: v, material: '', mainProgram: '', subProgram: '' })))}
            placeholder="เช่น L-336S-1"
            options={modelOptions}
            newHint={(v) => `เพิ่ม Model ใหม่ "${v}" ตอนบันทึก`}
          />
        </Field>
        {newModel && (
          <Field label="Material ของ Model ใหม่">
            <select className="input" value={newMat} onChange={(e) => setNewMat(e.target.value)}>
              <option>Aluminium</option><option>Zinc</option><option>อื่นๆ</option>
            </select>
          </Field>
        )}
        {f.material && <div className="sub">Material: <span className="pill st-progress">{f.material}</span></div>}
        {robot && <div className="grid2">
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
        </div>}
        {robot && seqDesc && <div className="sub">Sequence: {seqDesc}</div>}
      </section>

      <section className="card glass">
        <h2>2 · ปัญหาที่พบ</h2>
        <Group label="หมวดปัญหา" required error={errors.category}>
          <div className="chips">
            <Chips label="หมวดปัญหา" options={categories ?? DEFAULT_CATEGORIES} value={f.category} onChange={(v) => set('category', v)} />
            {catAdd === null ? (
              <button type="button" className="chip add-chip" onClick={() => setCatAdd('')}>+ เพิ่มหมวด</button>
            ) : (
              <span className="cat-add">
                <input
                  className="input"
                  autoFocus
                  aria-label="ชื่อหมวดใหม่"
                  placeholder="ชื่อหมวดใหม่"
                  value={catAdd}
                  onChange={(e) => setCatAdd(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') { e.preventDefault(); addCategory() }
                    if (e.key === 'Escape') setCatAdd(null)
                  }}
                  onBlur={addCategory}
                />
              </span>
            )}
          </div>
        </Group>
        <Group label="ความรุนแรง" required>
          <LiquidSeg compact label="ความรุนแรง" value={f.severity} onChange={(v) => set('severity', v as Severity)} options={SEVERITIES.map((s) => ({ value: s, label: s, tint: SEV_TINT[s] }))} />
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
          <StatusSlider value={f.status} onChange={(s) => set('status', s)} />
        </Group>
        <div className="grid2">
          <Group label="ผลประเมิน (Evaluation)" required={f.status === 'Closed'} error={errors.evaluation}>
            <LiquidSeg compact label="ผลประเมิน" value={f.evaluation} onChange={(v) => set('evaluation', v as Evaluation)} options={[
              { value: '', label: '—', tint: '150,166,184' },
              { value: 'OK', label: '✓ OK', tint: '52,211,120' },
              { value: 'NG', label: '✕ NG', tint: '255,84,84' },
            ]} />
          </Group>
          <Field label="วันที่เสร็จจริง">
            <input className="input" type="date" value={f.completedDate} onChange={(e) => set('completedDate', e.target.value)} />
          </Field>
        </div>
      </section>

      <div className="stickybar glass">
        <button type="button" className="btn" onClick={() => nav(-1)} disabled={saving}>ยกเลิก</button>
        <SaveButton onClick={() => save()}>บันทึก</SaveButton>
      </div>
    </div>
  )
}
