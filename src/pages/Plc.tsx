import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Combo } from '../components/Combo'
import { RungView } from '../components/Ladder'
import { PageHeader, Sheet, useToast } from '../components/ui'
import { db, removeSynced, type Photo } from '../lib/db'
import { addAttachment } from '../lib/files'
import { buildXref, readGx3, Sim, type LadderProject } from '../lib/ladder'
import { fmtDateTime } from '../lib/format'

const cache = new Map<string, LadderProject>()

export default function Plc() {
  const toast = useToast()
  const machines = useLiveQuery(() => db.machines.orderBy('code').toArray(), [])
  const [mid, setMid] = useState('')
  const machineId = mid || machines?.[0]?.id || ''
  const files = useLiveQuery(() => db.photos.where('[ownerType+ownerId]').equals(['plc', machineId]).reverse().sortBy('createdAt'), [machineId])
  const [fileId, setFileId] = useState('')
  const file = files?.find((f) => f.id === fileId) ?? files?.[0]
  const [proj, setProj] = useState<LadderProject | null>(null)
  const [loading, setLoading] = useState('')
  const [prog, setProg] = useState(0)
  const [sel, setSel] = useState('')
  const [query, setQuery] = useState('')
  const [sheet, setSheet] = useState('')
  const [running, setRunning] = useState(false)
  const [tick, setTick] = useState(0)
  const [flash, setFlash] = useState(-1)
  const sim = useRef<Sim | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let dead = false
    setProj(null)
    sim.current = null
    setRunning(false)
    if (!file) return
    const hit = cache.get(file.id)
    if (hit) {
      setProj(hit)
      sim.current = new Sim(hit)
      sim.current.scan()
      return
    }
    setLoading('กำลังอ่านโปรแกรม PLC…')
    readGx3(file.blob)
      .then((p) => {
        if (dead) return
        cache.set(file.id, p)
        setProj(p)
        setProg(0)
        sim.current = new Sim(p)
        sim.current.scan()
        setTick((t) => t + 1)
      })
      .catch((e) => toast('อ่านไฟล์ไม่ได้: ' + (e as Error).message))
      .finally(() => !dead && setLoading(''))
    return () => {
      dead = true
    }
  }, [file, toast])

  useEffect(() => {
    if (!running) return
    const t = window.setInterval(() => {
      sim.current?.scan(100)
      setTick((x) => x + 1)
    }, 100)
    return () => window.clearInterval(t)
  }, [running])

  const xref = useMemo(() => (proj ? buildXref(proj) : null), [proj])
  const devOptions = useMemo(() => {
    if (!xref || !proj) return []
    return [...xref.keys()].sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).map((d) => ({ value: d, hint: proj.comments[d] ?? '' }))
  }, [xref, proj])

  async function attach(f: File | undefined) {
    if (!f) return
    if (!/\.gx3$/i.test(f.name)) return toast('รองรับไฟล์โปรเจค GX Works3 (.gx3)')
    if (!machineId) return toast('เลือกเครื่องจักรก่อน')
    setLoading('กำลังแนบไฟล์…')
    try {
      const id = await addAttachment('plc', machineId, f)
      setFileId(id)
      toast('แนบไฟล์ PLC แล้ว')
    } finally {
      setLoading('')
    }
  }

  function pick(dev: string) {
    setSel(dev)
    setSheet(dev)
  }
  function jump(p: number, r: number) {
    setSheet('')
    setProg(p)
    setFlash(r)
    setTimeout(() => document.getElementById(`rung-${p}-${r}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 60)
    setTimeout(() => setFlash(-1), 2200)
  }
  function force(dev: string, v: boolean | null) {
    const s = sim.current
    if (!s) return
    if (v === null) s.forced.delete(dev)
    else s.forced.set(dev, v)
    s.scan(0)
    setTick((t) => t + 1)
  }

  const program = proj?.programs[prog]
  let n = 0

  return (
    <div className="page">
      <PageHeader title="PLC Ladder" sub="แนบโปรเจค GX Works3 (.gx3) แล้วดู ladder, ค้นว่าสัญญาณไปไหน และจำลองการทำงาน" />

      <section className="card glass">
        <div className="grid2">
          <label className="field">
            <span>เครื่องจักร</span>
            <select className="input" value={machineId} onChange={(e) => { setMid(e.target.value); setFileId('') }}>
              {(machines ?? []).map((m) => <option key={m.id} value={m.id}>{m.code} · {m.name}</option>)}
            </select>
          </label>
          <label className="field">
            <span>ไฟล์โปรแกรม ({files?.length ?? 0})</span>
            <select className="input" value={file?.id ?? ''} onChange={(e) => setFileId(e.target.value)} disabled={!files?.length}>
              {!files?.length && <option value="">ยังไม่มีไฟล์</option>}
              {(files ?? []).map((f: Photo) => <option key={f.id} value={f.id}>{f.name} · {fmtDateTime(new Date(f.createdAt).toISOString())}</option>)}
            </select>
          </label>
        </div>
        <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
          <button type="button" className="btn primary" onClick={() => fileRef.current?.click()} disabled={!!loading}>+ แนบไฟล์ .gx3</button>
          {file && <button type="button" className="btn small danger" onClick={() => { removeSynced('photo', 'photos', file.id); setFileId('') }}>ลบไฟล์นี้</button>}
          {loading && <span className="sub">{loading}</span>}
        </div>
        <input ref={fileRef} type="file" accept=".gx3" className="sr" tabIndex={-1} aria-hidden="true" onChange={(e) => { attach(e.target.files?.[0]); e.target.value = '' }} />
      </section>

      {proj && program && (
        <>
          <section className="card glass ld-tools">
            <div className="grid2">
              <label className="field">
                <span>โปรแกรม ({proj.programs.length}) · CPU {proj.cpu || '-'}</span>
                <select className="input" value={prog} onChange={(e) => setProg(Number(e.target.value))}>
                  {proj.programs.map((p, i) => <option key={p.id} value={i}>{p.title} ({p.rungs.filter((r) => r.kind === 'ladder').length})</option>)}
                </select>
              </label>
              <div className="field">
                <span>ค้นหาสัญญาณ (เช่น X17, M500, Trim)</span>
                <Combo ariaLabel="ค้นหาสัญญาณ" value={query} onChange={(v, o) => { setQuery(v); if (o) pick(o.value) }} options={devOptions} placeholder="Device หรือ comment" />
              </div>
            </div>
            <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
              <button type="button" className={'btn ' + (running ? 'danger' : 'primary')} onClick={() => setRunning((r) => !r)}>{running ? '■ STOP จำลอง' : '▶ RUN จำลอง'}</button>
              <button type="button" className="btn" onClick={() => { if (proj) { sim.current = new Sim(proj); sim.current.scan(); setTick((t) => t + 1) } }}>รีเซ็ต</button>
              {sel && <span className="pill st-progress">เลือก {sel}{proj.comments[sel] ? ` · ${proj.comments[sel]}` : ''}</span>}
              {sim.current && sim.current.forced.size > 0 && <span className="pill st-open">Force {sim.current.forced.size} จุด</span>}
            </div>
            <div className="sub">แตะ contact / coil เพื่อดูว่าสัญญาณนั้นถูกใช้ที่ไหน และสั่ง Force ON/OFF เพื่อดูว่า ladder ทำงานต่ออย่างไร (เส้นสีเขียว = มีไฟไหลผ่าน)</div>
          </section>

          <section className="card glass ld-card">
            <div className="ld-scroll">
              {program.rungs.map((r, i) => {
                if (r.kind === 'ladder') n++
                return (
                  <div key={i} id={`rung-${prog}-${i}`} className={'ld-row' + (flash === i ? ' flash' : '')}>
                    <RungView rung={r} no={n} sim={sim.current} tick={tick} comments={proj.comments} selected={sel} onPick={pick} />
                  </div>
                )
              })}
            </div>
          </section>
        </>
      )}

      {!proj && !loading && (
        <div className="empty glass">ยังไม่มีไฟล์ PLC ของเครื่องนี้ · กด “+ แนบไฟล์ .gx3” แล้วเลือกไฟล์โปรเจคจาก GX Works3</div>
      )}

      {sheet && proj && xref && (
        <Sheet onClose={() => setSheet('')} label={`สัญญาณ ${sheet}`}>
          <div className="row between">
            <h2>{sheet}</h2>
            <span className={'pill ' + (sim.current?.bit(sheet) ? 'st-closed' : '')}>{sim.current?.bit(sheet) ? 'ON' : 'OFF'}{/^[DTCRW]/.test(sheet) && sim.current ? ` · ${sim.current.word({ text: sheet, dev: sheet })}` : ''}</span>
          </div>
          {proj.comments[sheet] && <div className="muted">{proj.comments[sheet]}</div>}
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn small" onClick={() => force(sheet, true)}>Force ON</button>
            <button type="button" className="btn small" onClick={() => force(sheet, false)}>Force OFF</button>
            <button type="button" className="btn small" onClick={() => force(sheet, null)}>ปล่อย</button>
          </div>
          <h3>ถูกใช้ที่ ({xref.get(sheet)?.length ?? 0})</h3>
          <div className="xref">
            {(xref.get(sheet) ?? []).map((r, i) => (
              <button key={i} type="button" className="xref-item" onClick={() => jump(r.program, r.rung)}>
                <span className={'pill ' + (r.role === 'เขียน' ? 'st-progress' : '')}>{r.role === 'เขียน' ? 'สั่ง (Coil)' : 'อ่าน (Contact)'}</span>
                <span>{proj.programs[r.program].title} · Rung {proj.programs[r.program].rungs.slice(0, r.rung + 1).filter((x) => x.kind === 'ladder').length}</span>
                <span className="muted">{[r.elem.mnem === 'a' ? 'NO' : r.elem.mnem === 'b' ? 'NC' : r.elem.mnem, ...r.elem.ops.map((o) => o.text)].join(' ')}</span>
              </button>
            ))}
          </div>
        </Sheet>
      )}
    </div>
  )
}
