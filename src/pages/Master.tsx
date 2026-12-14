import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { PageHeader, useToast } from '../components/ui'
import { db, DEFAULT_CATEGORIES, getSetting, removeSynced, setSetting, uid } from '../lib/db'

export default function Master() {
  const toast = useToast()
  const parts = useLiveQuery(() => db.parts.orderBy('model').toArray(), [])
  const programs = useLiveQuery(async () => (await db.programs.toArray()).sort((a, b) => (a.model + a.main.padStart(6) + a.sub.padStart(6)).localeCompare(b.model + b.main.padStart(6) + b.sub.padStart(6))), [])
  const categories = useLiveQuery(() => getSetting<string[]>('categories', DEFAULT_CATEGORIES), [])
  const [np, setNp] = useState({ model: '', material: 'Aluminium' })
  const [ng, setNg] = useState({ model: '', main: '', sub: '', description: '' })
  const [nc, setNc] = useState('')

  async function addPart() {
    const model = np.model.trim()
    if (!model) return
    if (await db.parts.where('model').equals(model).count()) return toast('มี Model นี้แล้ว')
    await db.parts.add({ id: uid(), model, material: np.material })
    setNp({ ...np, model: '' })
  }
  async function addProg() {
    if (!ng.model || !ng.main.trim() || !ng.sub.trim()) return toast('ใส่ Model, Main และ Sub ให้ครบ')
    await db.programs.add({ id: uid(), model: ng.model, main: ng.main.trim(), sub: ng.sub.trim(), description: ng.description.trim() })
    setNg({ ...ng, sub: '', description: '' })
  }
  async function addCat() {
    const c = nc.trim()
    if (!c || !categories || categories.includes(c)) return
    await setSetting('categories', [...categories, c])
    setNc('')
  }

  return (
    <div className="page">
      <PageHeader title="Master Data" sub="Model, Robot Program และหมวดปัญหา ที่ใช้เป็นตัวเลือกในฟอร์ม" />

      <section className="card glass">
        <h2>Part / Model ({parts?.length ?? 0})</h2>
        <div className="table-wrap">
          <table className="t">
            <thead><tr><th scope="col" style={{ width: '55%' }}>Model Name</th><th scope="col" style={{ width: '30%' }}>Material</th><th scope="col" style={{ width: '15%' }}><span className="sr">ลบ</span></th></tr></thead>
            <tbody>
              {(parts ?? []).map((p) => (
                <tr key={p.id}>
                  <td>{p.model}</td>
                  <td>
                    <select className="input" value={p.material} aria-label={`Material ของ ${p.model}`} onChange={(e) => db.parts.update(p.id, { material: e.target.value })}>
                      <option>Aluminium</option><option>Zinc</option><option>อื่นๆ</option>
                    </select>
                  </td>
                  <td><button type="button" className="btn small danger" onClick={() => removeSynced('part', 'parts', p.id)}>ลบ</button></td>
                </tr>
              ))}
              <tr>
                <td><input className="input" aria-label="Model ใหม่" placeholder="+ Model ใหม่" value={np.model} onChange={(e) => setNp({ ...np, model: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && addPart()} /></td>
                <td>
                  <select className="input" aria-label="Material" value={np.material} onChange={(e) => setNp({ ...np, material: e.target.value })}>
                    <option>Aluminium</option><option>Zinc</option><option>อื่นๆ</option>
                  </select>
                </td>
                <td><button type="button" className="btn small" onClick={addPart}>เพิ่ม</button></td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="card glass">
        <h2>Robot Program ({programs?.length ?? 0})</h2>
        <div className="table-wrap">
          <table className="t" style={{ minWidth: 560 }}>
            <thead><tr><th scope="col" style={{ width: '25%' }}>Model</th><th scope="col" style={{ width: '13%' }}>Main</th><th scope="col" style={{ width: '13%' }}>Sub</th><th scope="col" style={{ width: '37%' }}>Description</th><th scope="col" style={{ width: '12%' }}><span className="sr">ลบ</span></th></tr></thead>
            <tbody>
              {(programs ?? []).map((p) => (
                <tr key={p.id}>
                  <td>{p.model}</td>
                  <td>{p.main}</td>
                  <td>{p.sub}</td>
                  <td><input className="input" aria-label="Description" defaultValue={p.description} onBlur={(e) => e.target.value !== p.description && db.programs.update(p.id, { description: e.target.value })} /></td>
                  <td><button type="button" className="btn small danger" onClick={() => removeSynced('program', 'programs', p.id)}>ลบ</button></td>
                </tr>
              ))}
              <tr>
                <td>
                  <select className="input" aria-label="Model" value={ng.model} onChange={(e) => setNg({ ...ng, model: e.target.value })}>
                    <option value="">Model</option>
                    {(parts ?? []).map((p) => <option key={p.id}>{p.model}</option>)}
                  </select>
                </td>
                <td><input className="input" aria-label="Main" inputMode="numeric" placeholder="Main" value={ng.main} onChange={(e) => setNg({ ...ng, main: e.target.value })} /></td>
                <td><input className="input" aria-label="Sub" inputMode="numeric" placeholder="Sub" value={ng.sub} onChange={(e) => setNg({ ...ng, sub: e.target.value })} /></td>
                <td><input className="input" aria-label="Description" placeholder="เช่น pick to jig" value={ng.description} onChange={(e) => setNg({ ...ng, description: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && addProg()} /></td>
                <td><button type="button" className="btn small" onClick={addProg}>เพิ่ม</button></td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="card glass">
        <h2>หมวดปัญหา</h2>
        <div className="chips">
          {(categories ?? []).map((c) => (
            <button key={c} type="button" className="chip" title="แตะเพื่อลบ" onClick={() => categories && setSetting('categories', categories.filter((x) => x !== c))}>{c} ✕</button>
          ))}
        </div>
        <div className="row">
          <input className="input" style={{ flex: 1 }} aria-label="หมวดใหม่" placeholder="+ หมวดใหม่" value={nc} onChange={(e) => setNc(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addCat()} />
          <button type="button" className="btn" onClick={addCat}>เพิ่ม</button>
        </div>
      </section>
    </div>
  )
}
