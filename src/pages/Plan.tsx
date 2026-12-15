import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Thumb } from '../components/Photos'
import { LiquidSeg } from '../components/StatusSlider'
import { PageHeader, Sheet, useToast } from '../components/ui'
import { db, isRobot, planId, removeSynced, type Machine, type Plan } from '../lib/db'
import { addAttachment, openAttachment } from '../lib/files'

const DOW = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส']
const MONTH = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.']
const pad = (n: number) => String(n).padStart(2, '0')
const todayStr = () => {
  const d = new Date()
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export default function PlanPage() {
  const toast = useToast()
  const [month, setMonth] = useState(() => todayStr().slice(0, 7))
  const [y, m] = month.split('-').map(Number)
  const nDays = new Date(y, m, 0).getDate()
  const days = Array.from({ length: nDays }, (_, i) => `${month}-${pad(i + 1)}`)
  const today = todayStr()

  const machines = useLiveQuery(async () => (await db.machines.orderBy('code').toArray()).filter((x) => x.active), [])
  const plans = useLiveQuery(() => db.plans.where('date').between(`${month}-01`, `${month}-32`).toArray(), [month])
  const logs = useLiveQuery(() => db.logs.where('foundAt').between(`${month}-01`, `${month}-32`).toArray(), [month])
  const files = useLiveQuery(() => db.photos.where('[ownerType+ownerId]').equals(['plan', month]).sortBy('createdAt'), [month])
  const [pick, setPick] = useState<Record<string, string>>({})
  const [day, setDay] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const paint = useRef<{ machineId: string; on: boolean } | null>(null)

  const byId = useMemo(() => new Map((plans ?? []).map((p) => [p.id, p])), [plans])
  const logCount = useMemo(() => {
    const c = new Map<string, number>()
    for (const l of logs ?? []) {
      const k = `${l.machineId}|${l.foundAt.slice(0, 10)}`
      c.set(k, (c.get(k) ?? 0) + 1)
    }
    return c
  }, [logs])

  const get = (mid: string, d: string) => byId.get(planId(mid, d))
  const modelFor = (mc: Machine, d: string) => pick[mc.id] || get(mc.id, d)?.model || mc.models[0] || ''

  async function save(mc: Machine, d: string, patch: Partial<Plan>) {
    const cur = get(mc.id, d)
    const row: Plan = { id: planId(mc.id, d), machineId: mc.id, date: d, model: modelFor(mc, d), plan: false, actual: '', note: '', ...cur, ...patch, updatedAt: Date.now() }
    await db.plans.put(row)
  }
  const setPlan = (mc: Machine, d: string, on: boolean) => save(mc, d, on ? { plan: true, model: modelFor(mc, d) } : { plan: false })
  const cycleActual = (mc: Machine, d: string) => {
    const a = get(mc.id, d)?.actual ?? ''
    return save(mc, d, { actual: a === '' ? 'Y' : a === 'Y' ? 'N' : '' })
  }

  function shiftMonth(k: number) {
    const d = new Date(y, m - 1 + k, 1)
    setMonth(`${d.getFullYear()}-${pad(d.getMonth() + 1)}`)
  }

  async function attach(list: FileList | null) {
    if (!list?.length) return
    setBusy(true)
    try {
      for (const f of Array.from(list)) await addAttachment('plan', month, f)
      toast(`แนบแผนผลิต ${list.length} ไฟล์แล้ว`)
    } catch (e) {
      toast('แนบไม่สำเร็จ: ' + (e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const stats = (machines ?? []).map((mc) => {
    let planDays = 0, due = 0, ran = 0, missed = 0, unchecked = 0, extra = 0
    for (const d of days) {
      const r = get(mc.id, d)
      if (r?.plan) {
        planDays++
        if (d <= today) {
          due++
          if (r.actual === 'Y') ran++
          else if (r.actual === 'N') missed++
          else unchecked++
        }
      } else if (r?.actual === 'Y') extra++
    }
    return { mc, planDays, due, ran, missed, unchecked, extra, pct: due ? Math.round((ran / due) * 100) : null }
  })

  return (
    <div className="page">
      <PageHeader
        title="แผนผลิต"
        sub="วางแผนวันที่ขึ้น Robot แล้วติ๊ก Actual ว่าขึ้นจริงไหม"
        actions={
          <div className="row" style={{ gap: 6 }}>
            <button type="button" className="btn iconbtn glass" aria-label="เดือนก่อน" onClick={() => shiftMonth(-1)}>‹</button>
            <span style={{ fontWeight: 600, minWidth: 92, textAlign: 'center' }}>{MONTH[m - 1]} {y + 543}</span>
            <button type="button" className="btn iconbtn glass" aria-label="เดือนถัดไป" onClick={() => shiftMonth(1)}>›</button>
          </div>
        }
      />

      <section className="card glass">
        <div className="card-head">
          <h2>ไฟล์แผนผลิตเดือนนี้ ({files?.length ?? 0})</h2>
          <button type="button" className="btn" disabled={busy} onClick={() => fileRef.current?.click()}>{busy ? 'กำลังแนบ…' : '+ แนบแผนผลิต'}</button>
        </div>
        <input ref={fileRef} type="file" multiple accept="image/*,.pdf,.xlsx,.xls,.xlsm,.csv" className="sr" tabIndex={-1} aria-hidden="true" onChange={(e) => { attach(e.target.files); e.target.value = '' }} />
        {files?.length ? (
          <div className="files">
            {files.map((f) => (
              <div key={f.id} className="file glass">
                <button type="button" className="file-open" onClick={() => openAttachment(f)} aria-label={`เปิด ${f.name ?? f.caption}`}>
                  <Thumb blob={f.thumb} alt="" />
                  <span>{f.name ?? f.caption}</span>
                </button>
                <button type="button" className="btn small danger" onClick={() => removeSynced('photo', 'photos', f.id)} aria-label="ลบไฟล์">✕</button>
              </div>
            ))}
          </div>
        ) : (
          <div className="sub">แนบรูปถ่ายแผน, PDF หรือ Excel ของแผนผลิตเดือนนี้ไว้ดูประกอบ</div>
        )}
      </section>

      <section className="card glass">
        <div className="card-head">
          <h2>Gantt · Plan vs Actual</h2>
          <div className="legend">
            <span><i className="lg-plan" /> Plan</span>
            <span><i className="lg-y">✓</i> ขึ้นจริง</span>
            <span><i className="lg-n">✕</i> ไม่ได้ขึ้น</span>
            <span><i className="lg-dot" /> มีปัญหา</span>
          </div>
        </div>
        <div className="sub">แตะช่อง Plan เพื่อวาง/ลบแผน (ลากด้วยเมาส์เพื่อลงหลายวัน) · แตะช่อง Actual เพื่อติ๊ก ✓ → ✕ → ว่าง · แตะวันที่เพื่อดูรายละเอียด</div>
        <div className="gantt-wrap" onPointerUp={() => (paint.current = null)} onPointerLeave={() => (paint.current = null)}>
          <table className="gantt">
            <thead>
              <tr>
                <th className="g-side">เครื่อง</th>
                {days.map((d) => {
                  const dow = new Date(d + 'T00:00').getDay()
                  return (
                    <th key={d} className={(dow === 0 ? 'sun ' : '') + (d === today ? 'today' : '')}>
                      <button type="button" onClick={() => setDay(d)} aria-label={`วันที่ ${Number(d.slice(8))}`}>
                        <small>{DOW[dow]}</small>
                        <b>{Number(d.slice(8))}</b>
                      </button>
                    </th>
                  )
                })}
              </tr>
            </thead>
            <tbody>
              {(machines ?? []).map((mc) => (
                <MachineRows key={mc.id} mc={mc} days={days} today={today} get={get} logCount={logCount}
                  model={pick[mc.id] ?? ''}
                  onModel={(v) => setPick((p) => ({ ...p, [mc.id]: v }))}
                  onPlanDown={(d, e) => {
                    const on = !get(mc.id, d)?.plan
                    if (e.pointerType === 'mouse') paint.current = { machineId: mc.id, on }
                    setPlan(mc, d, on)
                  }}
                  onPlanEnter={(d) => {
                    const p = paint.current
                    if (p && p.machineId === mc.id && !!get(mc.id, d)?.plan !== p.on) setPlan(mc, d, p.on)
                  }}
                  onActual={(d) => cycleActual(mc, d)}
                />
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card glass">
        <h2>สรุปเดือนนี้</h2>
        <div className="plan-stats">
          {stats.map((s) => (
            <div key={s.mc.id} className="kpi glass">
              <div className="row between">
                <b>{s.mc.code}</b>
                <span className={'pill ' + (s.pct == null ? '' : s.pct >= 90 ? 'st-closed' : s.pct >= 70 ? 'st-progress' : 'st-open')}>{s.pct == null ? '—' : `${s.pct}%`}</span>
              </div>
              <div className="sub">แผน {s.planDays} วัน · ถึงวันนี้ {s.due} วัน</div>
              <div className="sub">ขึ้นจริง {s.ran} · ไม่ได้ขึ้น {s.missed} · ยังไม่ติ๊ก {s.unchecked}{s.extra ? ` · ขึ้นนอกแผน ${s.extra}` : ''}</div>
            </div>
          ))}
        </div>
      </section>

      {day && machines && (
        <Sheet onClose={() => setDay(null)} label="รายละเอียดวัน">
          <h2>{Number(day.slice(8))} {MONTH[m - 1]} {y + 543}</h2>
          {machines.map((mc) => {
            const r = get(mc.id, day)
            const dayLogs = (logs ?? []).filter((l) => l.machineId === mc.id && l.foundAt.startsWith(day))
            return (
              <div key={mc.id} className="day-row">
                <div className="row between">
                  <b>{mc.code}</b>
                  <button type="button" role="switch" aria-checked={!!r?.plan} aria-label={`แผน ${mc.code}`} className={'switch' + (r?.plan ? ' on' : '')} onClick={() => setPlan(mc, day, !r?.plan)} />
                </div>
                <div className="grid2">
                  <select className="input" aria-label={`Model ${mc.code}`} value={r?.model ?? modelFor(mc, day)} onChange={(e) => save(mc, day, { model: e.target.value })}>
                    <option value="">— Model —</option>
                    {mc.models.map((x) => <option key={x}>{x}</option>)}
                  </select>
                  <LiquidSeg compact label={`Actual ${mc.code}`} value={r?.actual ?? ''} onChange={(a) => save(mc, day, { actual: a })} options={[
                    { value: '' as const, label: '—', tint: '150,166,184' },
                    { value: 'Y' as const, label: '✓ ขึ้น', tint: '52,211,120' },
                    { value: 'N' as const, label: '✕ ไม่ขึ้น', tint: '255,84,84' },
                  ]} />
                </div>
                <input className="input" placeholder="หมายเหตุ เช่น เหตุผลที่ไม่ได้ขึ้น" defaultValue={r?.note ?? ''} onBlur={(e) => e.target.value !== (r?.note ?? '') && save(mc, day, { note: e.target.value })} />
                {dayLogs.length > 0 && (
                  <div className="sub">
                    ปัญหาวันนี้: {dayLogs.map((l) => <Link key={l.id} to={`/logs/${l.id}`} style={{ marginRight: 8 }}>{l.logNo}</Link>)}
                  </div>
                )}
              </div>
            )
          })}
          <button type="button" className="btn" onClick={() => setDay(null)}>ปิด</button>
        </Sheet>
      )}
    </div>
  )
}

function MachineRows({ mc, days, today, get, logCount, model, onModel, onPlanDown, onPlanEnter, onActual }: {
  mc: Machine
  days: string[]
  today: string
  get: (mid: string, d: string) => Plan | undefined
  logCount: Map<string, number>
  model: string
  onModel: (v: string) => void
  onPlanDown: (d: string, e: React.PointerEvent) => void
  onPlanEnter: (d: string) => void
  onActual: (d: string) => void
}) {
  return (
    <>
      <tr className="g-plan">
        <th className="g-side" rowSpan={1}>
          <div className="g-name"><b>{mc.code}</b><small>{isRobot(mc) ? 'Plan' : mc.type}</small></div>
          <select className="g-model" aria-label={`Model ที่จะวางแผน ${mc.code}`} value={model} onChange={(e) => onModel(e.target.value)}>
            <option value="">Model อัตโนมัติ</option>
            {mc.models.map((x) => <option key={x}>{x}</option>)}
          </select>
        </th>
        {days.map((d, i) => {
          const r = get(mc.id, d)
          const prev = i > 0 ? get(mc.id, days[i - 1]) : undefined
          const next = i < days.length - 1 ? get(mc.id, days[i + 1]) : undefined
          const start = r?.plan && !(prev?.plan && prev.model === r.model)
          const end = r?.plan && !(next?.plan && next.model === r.model)
          const dow = new Date(d + 'T00:00').getDay()
          return (
            <td key={d} className={(dow === 0 ? 'sun ' : '') + (d === today ? 'today' : '')}
              onPointerDown={(e) => onPlanDown(d, e)} onPointerEnter={() => onPlanEnter(d)}>
              {r?.plan && <span className={'bar' + (start ? ' s' : '') + (end ? ' e' : '')}>{start && <em>{r.model}</em>}</span>}
            </td>
          )
        })}
      </tr>
      <tr className="g-act">
        <th className="g-side"><div className="g-name"><small>Actual</small></div></th>
        {days.map((d) => {
          const r = get(mc.id, d)
          const n = logCount.get(`${mc.id}|${d}`) ?? 0
          const dow = new Date(d + 'T00:00').getDay()
          const late = r?.plan && !r.actual && d < today
          return (
            <td key={d} className={(dow === 0 ? 'sun ' : '') + (d === today ? 'today' : '') + (late ? ' late' : '')}>
              <button type="button" className={'act ' + (r?.actual === 'Y' ? 'y' : r?.actual === 'N' ? 'n' : '')} onClick={() => onActual(d)}
                aria-label={`Actual ${mc.code} วันที่ ${Number(d.slice(8))}: ${r?.actual === 'Y' ? 'ขึ้นจริง' : r?.actual === 'N' ? 'ไม่ได้ขึ้น' : 'ยังไม่ติ๊ก'}`}>
                {r?.actual === 'Y' ? '✓' : r?.actual === 'N' ? '✕' : ''}
              </button>
              {n > 0 && <i className="dot" title={`ปัญหา ${n} รายการ`} />}
            </td>
          )
        })}
      </tr>
    </>
  )
}
