import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { PhotoPicker, type DraftPhoto } from '../components/Photos'
import { Field, Group, PageHeader, useToast } from '../components/ui'
import { db, getSetting, setSetting, uid, type Machine } from '../lib/db'
import { loadDraftPhotos, saveDraftPhotos } from '../lib/photos'

type Form = Omit<Machine, 'id' | 'createdAt' | 'updatedAt'>
const empty: Form = { code: '', name: '', line: '', brand: '', robotModel: '', location: '', models: [], active: true, note: '' }

export default function MachineForm() {
  const { id } = useParams()
  const nav = useNavigate()
  const toast = useToast()
  const [f, setF] = useState<Form>(empty)
  const [photos, setPhotos] = useState<DraftPhoto[]>([])
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [newModel, setNewModel] = useState('')
  const [newMat, setNewMat] = useState('Aluminium')
  const parts = useLiveQuery(() => db.parts.orderBy('model').toArray(), [])
  const lines = useLiveQuery(() => getSetting<string[]>('lines', ['AL3', 'ZN4']), [])
  const logCount = useLiveQuery(() => (id ? db.logs.where('machineId').equals(id).count() : 0), [id])

  useEffect(() => {
    if (!id) return
    db.machines.get(id).then((m) => {
      if (!m) return
      const { id: _i, createdAt: _c, updatedAt: _u, ...rest } = m
      void _i; void _c; void _u
      setF(rest)
    })
    loadDraftPhotos('machine', id).then(setPhotos)
  }, [id])

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }))
  const toggleModel = (m: string) => set('models', f.models.includes(m) ? f.models.filter((x) => x !== m) : [...f.models, m])

  async function addModel() {
    const m = newModel.trim()
    if (!m) return
    if (!(await db.parts.where('model').equals(m).count())) await db.parts.add({ id: uid(), model: m, material: newMat })
    if (!f.models.includes(m)) set('models', [...f.models, m])
    setNewModel('')
  }

  async function save() {
    const e: Record<string, string> = {}
    const code = f.code.trim()
    if (!code) e.code = 'ใส่รหัสเครื่อง'
    else {
      const dup = (await db.machines.where('code').equalsIgnoreCase(code).toArray()).find((m) => m.id !== id)
      if (dup) e.code = 'รหัสนี้มีอยู่แล้ว'
    }
    if (!f.name.trim()) e.name = 'ใส่ชื่อเครื่อง'
    setErrors(e)
    if (Object.keys(e).length) return
    const now = Date.now()
    const mid = id ?? uid()
    const row = { ...f, code, name: f.name.trim() }
    if (id) await db.machines.update(id, { ...row, updatedAt: now })
    else await db.machines.add({ ...row, id: mid, createdAt: now, updatedAt: now })
    if (row.line && lines && !lines.includes(row.line)) await setSetting('lines', [...lines, row.line])
    await saveDraftPhotos('machine', mid, photos.map((p) => ({ ...p, tag: 'machine' })))
    toast('บันทึกเครื่องจักรแล้ว')
    nav('/machines', { replace: true })
  }

  return (
    <div className="page">
      <PageHeader back title={id ? `แก้ไข ${f.code}` : 'เพิ่มเครื่องจักร'} sub={id ? <Link to={`/logs?machine=${id}`}>ดูปัญหาของเครื่องนี้ ({logCount ?? 0})</Link> : 'Master · เครื่องจักร'} />
      <section className="card glass">
        <h2>รูปเครื่องจักร</h2>
        <PhotoPicker photos={photos} onChange={setPhotos} max={4} defaultTag="machine" tags={['machine', 'other']} />
      </section>
      <section className="card glass">
        <h2>ข้อมูลเครื่อง</h2>
        <div className="grid2">
          <Field label="รหัสเครื่อง" required error={errors.code}>
            <input className="input" value={f.code} onChange={(e) => set('code', e.target.value)} placeholder="เช่น ZN4-R01" />
          </Field>
          <Field label="Line">
            <input className="input" list="lines" value={f.line} onChange={(e) => set('line', e.target.value)} placeholder="เช่น ZN4" />
            <datalist id="lines">{(lines ?? []).map((l) => <option key={l} value={l} />)}</datalist>
          </Field>
        </div>
        <Field label="ชื่อเครื่อง" required error={errors.name}>
          <input className="input" value={f.name} onChange={(e) => set('name', e.target.value)} placeholder="เช่น Robot Take-out ZN4" />
        </Field>
        <div className="grid2">
          <Field label="ยี่ห้อ Robot"><input className="input" value={f.brand} onChange={(e) => set('brand', e.target.value)} placeholder="ยี่ห้อ" /></Field>
          <Field label="รุ่น / Controller"><input className="input" value={f.robotModel} onChange={(e) => set('robotModel', e.target.value)} placeholder="รุ่น" /></Field>
        </div>
        <Field label="ตำแหน่งในไลน์"><input className="input" value={f.location} onChange={(e) => set('location', e.target.value)} placeholder="เช่น หลังเครื่องฉีด ก่อน trim" /></Field>
        <Field label="หมายเหตุ"><textarea className="input" rows={2} value={f.note} onChange={(e) => set('note', e.target.value)} /></Field>
      </section>
      <section className="card glass">
        <Group label="Model ที่เครื่องนี้ผลิตได้ (ใช้กรองตอนบันทึกปัญหา ไม่เลือก = แสดงทุก Model)">
          <div className="chips">
            {(parts ?? []).map((p) => (
              <button key={p.id} type="button" className={'chip' + (f.models.includes(p.model) ? ' on' : '')} onClick={() => toggleModel(p.model)}>{p.model}</button>
            ))}
          </div>
        </Group>
        <div className="row" style={{ alignItems: 'flex-end' }}>
          <Field label="เพิ่ม Model ใหม่"><input className="input" value={newModel} onChange={(e) => setNewModel(e.target.value)} placeholder="Model Name" /></Field>
          <Field label="Material">
            <select className="input" value={newMat} onChange={(e) => setNewMat(e.target.value)}>
              <option>Aluminium</option><option>Zinc</option><option>อื่นๆ</option>
            </select>
          </Field>
          <button type="button" className="btn" onClick={addModel}>เพิ่ม</button>
        </div>
      </section>
      <section className="card glass row between">
        <div>
          <div style={{ fontWeight: 600 }}>สถานะ Active</div>
          <div className="sub">ปิดเมื่อเลิกใช้ ประวัติปัญหายังอยู่ครบ</div>
        </div>
        <button type="button" role="switch" aria-checked={f.active} aria-label="สถานะ Active" className={'switch' + (f.active ? ' on' : '')} onClick={() => set('active', !f.active)} />
      </section>
      <div className="stickybar glass">
        <button type="button" className="btn" onClick={() => nav(-1)}>ยกเลิก</button>
        <button type="button" className="btn primary" onClick={save}>บันทึกเครื่องจักร</button>
      </div>
    </div>
  )
}
