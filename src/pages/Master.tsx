import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { PageHeader, useToast } from '../components/ui'
import { db, DEFAULT_CATEGORIES, getSetting, removeSynced, setSetting } from '../lib/db'

export default function Master() {
  const toast = useToast()
  const parts = useLiveQuery(() => db.parts.orderBy('model').toArray(), [])
  const programs = useLiveQuery(async () => (await db.programs.toArray()).sort((a, b) => (a.model + a.main.padStart(6) + a.sub.padStart(6)).localeCompare(b.model + b.main.padStart(6) + b.sub.padStart(6))), [])
  const categories = useLiveQuery(() => getSetting<string[]>('categories', DEFAULT_CATEGORIES), [])
  const [np, setNp] = useState({ model: '', material: 'Aluminium' })
  const [ng, setNg] = useState({ model: '', main: '', sub: '', description: '' })
  const [nc, setNc] = useState('')
  const machines = useLiveQuery(() => db.machines.orderBy('code').toArray(), [])
  const [pick, setPick] = useState('')
  const machineOf = (model: string) => machines?.find((m) => m.models.includes(model))
  // dropdown groups: machine → its models; models no machine claims go under "อื่นๆ"
  const groups = useMemo(() => {
    const models = Array.from(new Set((programs ?? []).map((p) => p.model).concat((parts ?? []).map((p) => p.model))))
    const g: { label: string; models: string[] }[] = []
    for (const m of machines ?? []) {
      const ms = m.models.filter((x) => models.includes(x))
      if (ms.length) g.push({ label: `${m.code}${m.type ? ' · ' + m.type : ''}`, models: ms })
    }
    const rest = models.filter((x) => !g.some((gr) => gr.models.includes(x))).sort()
    if (rest.length) g.push({ label: 'ไม่ได้ผูกกับเครื่อง', models: rest })
    return g
  }, [machines, programs, parts])
  const sel = pick || groups[0]?.models[0] || ''
  const shown = sel === '*' ? programs ?? [] : (programs ?? []).filter((p) => p.model === sel)

  async function setPartMachine(model: string, mid: string) {
    for (const m of machines ?? []) {
      const has = m.models.includes(model)
      if (m.id === mid && !has) await db.machines.update(m.id, { models: [...m.models, model] })
      if (m.id !== mid && has) await db.machines.update(m.id, { models: m.models.filter((x) => x !== model) })
    }
  }

  async function addPart() {
    const model = np.model.trim()
    if (!model) return
    if (await db.parts.where('model').equals(model).count()) return toast('มี Model นี้แล้ว')
    await db.parts.put({ id: `p-${model}`, model, material: np.material })
    setNp({ ...np, model: '' })
  }
  async function addProg() {
    const model = ng.model || (sel === '*' ? '' : sel)
    if (!model || !ng.main.trim() || !ng.sub.trim()) return toast('ใส่ Model, Main และ Sub ให้ครบ')
    await db.programs.add({ id: `g-${model}-${ng.main.trim()}-${ng.sub.trim()}`, model, main: ng.main.trim(), sub: ng.sub.trim(), description: ng.description.trim() })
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
          <table className="t" style={{ minWidth: 480 }}>
            <thead><tr><th scope="col" style={{ width: '30%' }}>Model Name</th><th scope="col" style={{ width: '26%' }}>เครื่องจักร</th><th scope="col" style={{ width: '25%' }}>Material</th><th scope="col" style={{ width: '15%' }}><span className="sr">ลบ</span></th></tr></thead>
            <tbody>
              {(parts ?? []).map((p) => (
                <tr key={p.id}>
                  <td>{p.model}</td>
                  <td>
                    <select className="input" value={machineOf(p.model)?.id ?? ''} aria-label={`เครื่องของ ${p.model}`} onChange={(e) => setPartMachine(p.model, e.target.value)}>
                      <option value="">—</option>
                      {(machines ?? []).map((m) => <option key={m.id} value={m.id}>{m.code}</option>)}
                    </select>
                  </td>
                  <td>
                    <select className="input" value={p.material} aria-label={`Material ของ ${p.model}`} onChange={(e) => db.parts.update(p.id, { material: e.target.value })}>
                      <option>Aluminium</option><option>Zinc</option><option>อื่นๆ</option>
                    </select>
                  </td>
                  <td><button type="button" className="btn small danger" onClick={() => removeSynced('part', 'parts', p.id)}>ลบ</button></td>
                </tr>
              ))}
              <tr>
                <td colSpan={2}><input className="input" aria-label="Model ใหม่" placeholder="+ Model ใหม่" value={np.model} onChange={(e) => setNp({ ...np, model: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && addPart()} /></td>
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
        <div className="card-head">
          <h2>Robot Program ({shown.length}{sel === '*' ? '' : ` / ${programs?.length ?? 0}`})</h2>
          <select className="input" aria-label="เลือก Model" value={sel} onChange={(e) => { setPick(e.target.value); setNg((x) => ({ ...x, model: e.target.value === '*' ? '' : e.target.value })) }}>
            {groups.map((g) => (
              <optgroup key={g.label} label={g.label}>
                {g.models.map((m) => <option key={m} value={m}>{m} ({(programs ?? []).filter((p) => p.model === m).length})</option>)}
              </optgroup>
            ))}
            <option value="*">ทุก Model</option>
          </select>
        </div>
        {sel !== '*' && (
          <div className="sub">
            เครื่องจักร: {machineOf(sel) ? <span className="pill st-progress">{machineOf(sel)!.code} · {machineOf(sel)!.type || 'Robot'}</span> : <span className="pill">ยังไม่ผูกกับเครื่อง (ตั้งในตาราง Part / Model)</span>}
          </div>
        )}
        <div className="table-wrap">
          <table className="t" style={{ minWidth: sel === '*' ? 620 : 0 }}>
            <thead><tr>{sel === '*' && <th scope="col" style={{ width: '10%' }}>เครื่อง</th>}{sel === '*' && <th scope="col" style={{ width: '20%' }}>Model</th>}<th scope="col" style={{ width: '13%' }}>Main</th><th scope="col" style={{ width: '13%' }}>Sub</th><th scope="col" style={{ width: '37%' }}>Description</th><th scope="col" style={{ width: '12%' }}><span className="sr">ลบ</span></th></tr></thead>
            <tbody>
              {shown.map((p) => (
                <tr key={p.id}>
                  {sel === '*' && <td>{machineOf(p.model)?.code ?? '—'}</td>}
                  {sel === '*' && <td>{p.model}</td>}
                  <td>{p.main}</td>
                  <td>{p.sub}</td>
                  <td><input className="input" aria-label="Description" defaultValue={p.description} onBlur={(e) => e.target.value !== p.description && db.programs.update(p.id, { description: e.target.value })} /></td>
                  <td><button type="button" className="btn small danger" onClick={() => removeSynced('program', 'programs', p.id)}>ลบ</button></td>
                </tr>
              ))}
              <tr>
                {sel === '*' && <td />}
                {sel === '*' && <td>
                  <select className="input" aria-label="Model" value={ng.model} onChange={(e) => setNg({ ...ng, model: e.target.value })}>
                    <option value="">Model</option>
                    {(parts ?? []).map((p) => <option key={p.id}>{p.model}</option>)}
                  </select>
                </td>}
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
