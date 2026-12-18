import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { db, getSetting, REPORTER_DEFAULT, type Spare, type SpareMove } from '../lib/db'
import { LiquidSeg } from './StatusSlider'
import { Field, Sheet, useToast } from './ui'

export type MoveType = SpareMove['type']
const OPTS = [
  { value: 'out' as const, label: 'เบิกใช้', sub: '−', tint: '255,138,92' },
  { value: 'in' as const, label: 'รับเข้า', sub: '+', tint: '52,211,120' },
  { value: 'adjust' as const, label: 'นับยอด', sub: '=', tint: '127,182,232' },
]

/** Stock in / out / count for one spare. Optionally tied to a problem log. */
export function StockSheet({ spare, initial = 'out', logId = '', onClose }: { spare: Spare; initial?: MoveType; logId?: string; onClose: () => void }) {
  const toast = useToast()
  const [type, setType] = useState<MoveType>(initial)
  const [qty, setQty] = useState(initial === 'adjust' ? spare.qty : 1)
  const [note, setNote] = useState('')
  const [log, setLog] = useState(logId)
  const logs = useLiveQuery(async () => {
    const all = await db.logs.toArray()
    return all
      .filter((l) => l.id === logId || l.status !== 'Closed' || (spare.machineId && l.machineId === spare.machineId))
      .sort((a, b) => Number(b.id === logId) - Number(a.id === logId) || Number(a.status === 'Closed') - Number(b.status === 'Closed') || b.foundAt.localeCompare(a.foundAt))
      .slice(0, 60)
  }, [spare.machineId, logId])
  const after = type === 'in' ? spare.qty + qty : type === 'out' ? spare.qty - qty : qty
  const bad = !Number.isFinite(qty) || qty < 0 || (type !== 'adjust' && qty <= 0) || after < 0

  async function save() {
    if (bad) return
    const by = String(await getSetting('userName', '')) || REPORTER_DEFAULT
    const l = logs?.find((x) => x.id === log)
    const mv: SpareMove = { at: Date.now(), type, qty, by, note: note.trim(), ...(l ? { logId: l.id, logNo: l.logNo } : {}) }
    const cur = await db.spares.get(spare.id)
    if (!cur) return
    const nq = type === 'in' ? cur.qty + qty : type === 'out' ? cur.qty - qty : qty
    await db.spares.update(spare.id, { qty: Math.max(0, nq), moves: [...(cur.moves ?? []), mv], updatedAt: mv.at })
    if (l) {
      const text = `${type === 'out' ? 'เบิก' : type === 'in' ? 'คืน/รับ' : 'นับยอด'} อะไหล่ ${spare.name}${spare.partNo ? ` (${spare.partNo})` : ''} ${qty} ${spare.unit}`
      await db.logs.update(l.id, { updatedAt: mv.at, history: [...l.history, { at: mv.at, by, text }] })
    }
    toast(`${OPTS.find((o) => o.value === type)!.label} ${spare.name} ${qty} ${spare.unit} · คงเหลือ ${Math.max(0, nq)}`)
    onClose()
  }

  return (
    <Sheet onClose={onClose} label={`เบิก/รับ ${spare.name}`}>
      <div className="row between">
        <h2 style={{ margin: 0 }}>{spare.name}</h2>
        <span className="pill">คงเหลือ {spare.qty} {spare.unit}</span>
      </div>
      {spare.partNo && <div className="sub mono">{spare.partNo}</div>}
      <LiquidSeg label="ประเภท" value={type} onChange={(v) => { setType(v); if (v === 'adjust') setQty(spare.qty); else if (type === 'adjust') setQty(1) }} options={OPTS} />
      <div className="stepper" role="group" aria-label="จำนวน">
        <button type="button" className="btn" onClick={() => setQty((q) => Math.max(0, q - 1))} aria-label="ลด">−</button>
        <input className="input" inputMode="numeric" value={qty} onChange={(e) => setQty(Number(e.target.value.replace(/[^\d.]/g, '')) || 0)} aria-label="จำนวน" />
        <button type="button" className="btn" onClick={() => setQty((q) => q + 1)} aria-label="เพิ่ม">+</button>
        <span className="sub">{spare.unit}</span>
      </div>
      <div className={'stock-after' + (after <= spare.minQty ? ' low' : '')}>หลังบันทึก คงเหลือ <b>{Math.max(0, after)}</b> {spare.unit}{after < 0 ? ' · ของไม่พอ' : after <= spare.minQty ? ' · ต่ำกว่าจุดสั่งซื้อ' : ''}</div>
      {type !== 'adjust' && (
        <Field label="ใช้กับบันทึกปัญหา (ไม่บังคับ)">
          <select className="input" value={log} onChange={(e) => setLog(e.target.value)}>
            <option value="">— ไม่ผูก —</option>
            {(logs ?? []).map((l) => <option key={l.id} value={l.id}>{l.logNo} · {l.status} · {l.symptom.slice(0, 40)}</option>)}
          </select>
        </Field>
      )}
      <Field label="หมายเหตุ">
        <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder={type === 'in' ? 'เช่น PO / ผู้ขาย' : 'เช่น เปลี่ยน Finger ซ้าย'} />
      </Field>
      <div className="row">
        <button type="button" className="btn primary" disabled={bad} onClick={save}>บันทึก</button>
        <button type="button" className="btn" onClick={onClose}>ยกเลิก</button>
      </div>
    </Sheet>
  )
}
