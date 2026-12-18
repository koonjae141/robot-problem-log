import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Combo } from '../components/Combo'
import { Lightbox, PhotoTile } from '../components/Photos'
import { StockSheet, type MoveType } from '../components/StockSheet'
import { Field, PageHeader, Sheet, useToast } from '../components/ui'
import { db, DEFAULT_SPARE_CATEGORIES, getSetting, removeSynced, setSetting, SPARE_UNITS, uid, type Photo, type Spare } from '../lib/db'
import { addAttachment } from '../lib/files'
import { fmtDateTime } from '../lib/format'

const EMPTY: Omit<Spare, 'id' | 'createdAt' | 'updatedAt'> = { partNo: '', name: '', machineId: '', category: '', maker: '', spec: '', location: '', qty: 0, minQty: 1, unit: 'ชิ้น', price: null, supplier: '', note: '', moves: [] }

export default function SpareForm() {
  const { id } = useParams()
  const isNew = !id
  const nav = useNavigate()
  const toast = useToast()
  const spare = useLiveQuery(async () => (id ? (await db.spares.get(id)) ?? null : null), [id])
  const machines = useLiveQuery(() => db.machines.orderBy('code').toArray(), [])
  const cats = useLiveQuery(() => getSetting<string[]>('spareCategories', DEFAULT_SPARE_CATEGORIES), [])
  const photos = useLiveQuery(() => (id ? db.photos.where('[ownerType+ownerId]').equals(['spare', id]).sortBy('createdAt') : []), [id])
  const [f, setF] = useState(EMPTY)
  const [loaded, setLoaded] = useState(isNew)
  const [err, setErr] = useState<Record<string, string>>({})
  const [sheet, setSheet] = useState<MoveType | null>(null)
  const [open, setOpen] = useState<Photo | null>(null)
  const [del, setDel] = useState(false)
  const [pending, setPending] = useState<File[]>([])
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (spare && !loaded) {
      const { id: _i, createdAt: _c, updatedAt: _u, ...rest } = spare
      void _i; void _c; void _u
      setF({ ...EMPTY, ...rest })
      setLoaded(true)
    }
  }, [spare, loaded])

  if (!isNew && spare === null) return <div className="empty glass">ไม่พบอะไหล่นี้ <Link to="/spares">กลับไปรายการ</Link></div>
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }))

  async function save() {
    const e: Record<string, string> = {}
    if (!f.name.trim()) e.name = 'ใส่ชื่ออะไหล่'
    setErr(e)
    if (Object.keys(e).length) return
    const now = Date.now()
    if (f.category && !(cats ?? []).includes(f.category)) await setSetting('spareCategories', [...(cats ?? DEFAULT_SPARE_CATEGORIES), f.category.trim()])
    const sid = id ?? uid()
    if (isNew) {
      const cur = await db.spares.get(sid)
      const moves = f.qty > 0 ? [{ at: now, type: 'adjust' as const, qty: f.qty, by: String(await getSetting('userName', '')) || 'C.Supakorn (J)', note: 'ยอดเริ่มต้น' }] : []
      await db.spares.put({ ...f, name: f.name.trim(), partNo: f.partNo.trim(), moves: cur?.moves ?? moves, id: sid, createdAt: now, updatedAt: now })
      for (const file of pending) await addAttachment('spare', sid, file, '', 1600, 'other')
      toast('เพิ่มอะไหล่แล้ว')
      nav(`/spares/${sid}`, { replace: true })
    } else {
      // stock count/moves are owned by the stock sheet; don't overwrite them from the form
      const { qty: _q, moves: _m, ...info } = f
      void _q; void _m
      await db.spares.update(sid, { ...info, name: f.name.trim(), partNo: f.partNo.trim(), updatedAt: now })
      toast('บันทึกแล้ว')
    }
  }

  async function addPhotos(list: FileList | null) {
    if (!list?.length) return
    if (isNew) return setPending((p) => [...p, ...list])
    for (const file of list) await addAttachment('spare', id!, file, '', 1600, 'other')
  }

  async function remove() {
    for (const pid of await db.photos.where('[ownerType+ownerId]').equals(['spare', id!]).primaryKeys()) await removeSynced('photo', 'photos', pid)
    await removeSynced('spare', 'spares', id!)
    toast('ลบแล้ว')
    nav('/spares', { replace: true })
  }

  const moves = [...(spare?.moves ?? [])].reverse()
  const low = spare ? spare.qty <= spare.minQty : false
  return (
    <div className="page">
      <PageHeader back title={isNew ? 'เพิ่มอะไหล่' : f.name || 'อะไหล่'} sub={isNew ? 'อะไหล่ Robot' : f.partNo || 'อะไหล่ Robot'} />

      {!isNew && spare && (
        <section className={'card glass stock-card' + (low ? ' low' : '')}>
          <div className="row between">
            <div>
              <div className="sub">คงเหลือ</div>
              <div className="stock-big">{spare.qty}<small> {spare.unit}</small></div>
              <div className="sub">จุดสั่งซื้อ (min) {spare.minQty} {spare.unit}{low ? ' · ต้องสั่งเพิ่ม' : ''}</div>
            </div>
            <div className="row" style={{ gap: 8 }}>
              <button type="button" className="btn primary" onClick={() => setSheet('out')}>เบิกใช้</button>
              <button type="button" className="btn" onClick={() => setSheet('in')}>รับเข้า</button>
              <button type="button" className="btn" onClick={() => setSheet('adjust')}>นับยอด</button>
            </div>
          </div>
        </section>
      )}

      <section className="card glass">
        <h2>ข้อมูลอะไหล่</h2>
        <Field label="ชื่ออะไหล่" required error={err.name}>
          <input className="input" value={f.name} onChange={(e) => set('name', e.target.value)} placeholder="เช่น Finger Gripper ซ้าย / Proximity Sensor" />
        </Field>
        <div className="grid2">
          <Field label="Part No. / รหัส">
            <input className="input mono" value={f.partNo} onChange={(e) => set('partNo', e.target.value)} placeholder="เช่น A05B-2255-K010" />
          </Field>
          <Field label="ใช้กับเครื่อง">
            <select className="input" value={f.machineId} onChange={(e) => set('machineId', e.target.value)}>
              <option value="">ใช้ร่วมทุกเครื่อง</option>
              {(machines ?? []).map((m) => <option key={m.id} value={m.id}>{m.code} · {m.name}</option>)}
            </select>
          </Field>
        </div>
        <div className="grid2">
          <div className="field">
            <span>หมวดอะไหล่ (พิมพ์หรือเลือก)</span>
            <Combo ariaLabel="หมวดอะไหล่" value={f.category} onChange={(v) => set('category', v)} options={(cats ?? DEFAULT_SPARE_CATEGORIES).map((c) => ({ value: c }))} placeholder="เช่น Sensor" newHint={(v) => `เพิ่มหมวดใหม่ “${v}”`} />
          </div>
          <Field label="ยี่ห้อ / ผู้ผลิต">
            <input className="input" value={f.maker} onChange={(e) => set('maker', e.target.value)} placeholder="เช่น FANUC, SMC, Keyence" />
          </Field>
        </div>
        <Field label="Spec / รุ่น / ขนาด">
          <input className="input" value={f.spec} onChange={(e) => set('spec', e.target.value)} placeholder="เช่น Ø20 stroke 50 / PNP 24V" />
        </Field>
        <div className="grid2">
          <Field label="ที่เก็บ">
            <input className="input" value={f.location} onChange={(e) => set('location', e.target.value)} placeholder="เช่น ตู้ A ชั้น 2" />
          </Field>
          <Field label="ผู้ขาย / Supplier">
            <input className="input" value={f.supplier} onChange={(e) => set('supplier', e.target.value)} placeholder="เช่น IRD" />
          </Field>
        </div>
        <div className="grid3">
          {isNew && (
            <Field label="จำนวนเริ่มต้น">
              <input className="input" inputMode="numeric" value={f.qty} onChange={(e) => set('qty', Number(e.target.value.replace(/[^\d.]/g, '')) || 0)} />
            </Field>
          )}
          <Field label="จุดสั่งซื้อ (min)">
            <input className="input" inputMode="numeric" value={f.minQty} onChange={(e) => set('minQty', Number(e.target.value.replace(/[^\d.]/g, '')) || 0)} />
          </Field>
          <Field label="หน่วย">
            <select className="input" value={f.unit} onChange={(e) => set('unit', e.target.value)}>
              {[...new Set([...SPARE_UNITS, f.unit])].map((u) => <option key={u}>{u}</option>)}
            </select>
          </Field>
          <Field label="ราคา/หน่วย (บาท)">
            <input className="input" inputMode="decimal" value={f.price ?? ''} onChange={(e) => set('price', e.target.value === '' ? null : Number(e.target.value.replace(/[^\d.]/g, '')) || 0)} placeholder="-" />
          </Field>
        </div>
        <Field label="หมายเหตุ">
          <textarea className="input" value={f.note} onChange={(e) => set('note', e.target.value)} placeholder="เช่น ใช้แทนกันได้กับ… / Lead time 2 สัปดาห์" />
        </Field>
      </section>

      <section className="card glass">
        <div className="card-head">
          <h2>รูปอะไหล่ ({(photos?.length ?? 0) + pending.length})</h2>
          <button type="button" className="btn small" onClick={() => fileRef.current?.click()}>+ เพิ่มรูป</button>
        </div>
        <input ref={fileRef} type="file" accept="image/*" multiple className="sr" tabIndex={-1} aria-hidden="true" onChange={(e) => { addPhotos(e.target.files); e.target.value = '' }} />
        {!!photos?.length && <div className="photos">{photos.map((p) => <PhotoTile key={p.id} p={p} onClick={() => setOpen(p)} />)}</div>}
        {!!pending.length && <div className="sub">รอบันทึก {pending.length} รูป</div>}
        {!photos?.length && !pending.length && <div className="sub">ถ่ายรูปอะไหล่ / ป้าย Part No. ไว้ช่วยหาตอนสั่งซื้อ</div>}
      </section>

      {!isNew && (
        <section className="card glass">
          <h2>ประวัติเบิก / รับ ({moves.length})</h2>
          {!moves.length && <div className="sub">ยังไม่มีการเคลื่อนไหว</div>}
          <div className="moves">
            {moves.map((m, i) => (
              <div key={i} className={'move ' + m.type}>
                <span className="mv-q">{m.type === 'out' ? '−' : m.type === 'in' ? '+' : '='}{m.qty}</span>
                <span className="mv-t">
                  <span>
                    <b>{m.type === 'out' ? 'เบิกใช้' : m.type === 'in' ? 'รับเข้า' : 'นับยอด'}</b>
                    {m.logId && <> · <Link to={`/logs/${m.logId}`}>{m.logNo}</Link></>}
                    {m.note && <> · {m.note}</>}
                  </span>
                  <span className="sub">{fmtDateTime(new Date(m.at).toISOString())} · {m.by}</span>
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="stickybar glass">
        {!isNew && <button type="button" className="btn danger" onClick={() => setDel(true)}>ลบ</button>}
        <button type="button" className="btn" onClick={() => nav(-1)}>ยกเลิก</button>
        <button type="button" className="btn primary" style={{ flex: 1 }} onClick={save}>{isNew ? 'บันทึกอะไหล่' : 'บันทึกข้อมูล'}</button>
      </div>

      {sheet && spare && <StockSheet spare={spare} initial={sheet} onClose={() => setSheet(null)} />}
      {open && <Lightbox blob={open.blob} caption={open.caption} onClose={() => setOpen(null)}><button type="button" className="btn small danger" onClick={async () => { await removeSynced('photo', 'photos', open.id); setOpen(null) }}>ลบรูป</button></Lightbox>}
      {del && (
        <Sheet onClose={() => setDel(false)} label="ยืนยันลบ">
          <h2>ลบ {f.name}?</h2>
          <div className="sub">ประวัติเบิก/รับของอะไหล่นี้จะหายไปด้วย</div>
          <div className="row"><button type="button" className="btn danger" onClick={remove}>ลบ</button><button type="button" className="btn" onClick={() => setDel(false)}>ยกเลิก</button></div>
        </Sheet>
      )}
    </div>
  )
}
