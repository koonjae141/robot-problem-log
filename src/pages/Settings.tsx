import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Field, PageHeader, Sheet, useToast } from '../components/ui'
import { exportBackup, exportExcel, importBackup } from '../lib/backup'
import { db, getSetting, setSetting } from '../lib/db'

export default function Settings() {
  const toast = useToast()
  const fileRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState('')
  const [pending, setPending] = useState<File | null>(null)
  const [usage, setUsage] = useState('')
  const [persisted, setPersisted] = useState<boolean | null>(null)
  const userName = useLiveQuery(() => getSetting('userName', ''), [])
  const deviceTag = useLiveQuery(() => getSetting('deviceTag', ''), [])
  const lite = useLiveQuery(() => getSetting('lite', false), [])
  const counts = useLiveQuery(async () => ({ logs: await db.logs.count(), photos: await db.photos.count(), machines: await db.machines.count() }), [])

  useEffect(() => {
    navigator.storage?.estimate?.().then((e) => setUsage(`${((e.usage ?? 0) / 1048576).toFixed(1)} MB จาก ~${((e.quota ?? 0) / 1073741824).toFixed(1)} GB`))
    navigator.storage?.persisted?.().then(setPersisted)
  }, [counts])

  async function run(label: string, fn: (p: (m: string) => void) => Promise<void>) {
    setBusy(label)
    try {
      await fn(setBusy)
      toast('เสร็จแล้ว')
    } catch (e) {
      toast('ไม่สำเร็จ: ' + (e as Error).message)
    } finally {
      setBusy('')
    }
  }

  return (
    <div className="page">
      <PageHeader title="ตั้งค่า / Export" sub={counts ? `ในเครื่องนี้: ${counts.logs} บันทึก · ${counts.photos} รูป · ${counts.machines} เครื่องจักร` : ''} />

      <section className="card glass">
        <h2>ส่งออกรายงาน</h2>
        <div className="sub">ไฟล์ .xlsx เปิดใน Excel 2013 ได้ มีชีต Problem_Log, Machine_Master, Part_Master, Program_Master (รูปไม่รวมในไฟล์ Excel)</div>
        <button type="button" className="btn primary" disabled={!!busy} onClick={() => run('กำลังสร้างไฟล์ Excel…', () => exportExcel())}>Export Excel (.xlsx)</button>
      </section>

      <section className="card glass">
        <h2>Backup และย้ายข้อมูลข้ามเครื่อง</h2>
        <div className="sub">
          ข้อมูลและรูปเก็บอยู่ในเบราว์เซอร์ของเครื่องนี้เท่านั้น ถ้าล้างข้อมูลเบราว์เซอร์หรือลบแอป ข้อมูลจะหาย ควรกด Backup เป็นประจำ (เช่น ทุกสิ้นสัปดาห์) แล้วเก็บไฟล์ไว้ใน Drive หรือคอมพิวเตอร์
        </div>
        <div className="row">
          <button type="button" className="btn primary" disabled={!!busy} onClick={() => run('กำลังสร้าง backup…', (p) => exportBackup(p))}>ดาวน์โหลด Backup (.json)</button>
          <button type="button" className="btn" disabled={!!busy} onClick={() => fileRef.current?.click()}>นำเข้า Backup</button>
        </div>
        <input ref={fileRef} type="file" accept="application/json,.json" className="sr" tabIndex={-1} aria-hidden="true" onChange={(e) => { setPending(e.target.files?.[0] ?? null); e.target.value = '' }} />
        <div className="sub">พื้นที่ที่ใช้: {usage || '-'} · ป้องกันเบราว์เซอร์ลบข้อมูลอัตโนมัติ: {persisted === null ? '-' : persisted ? 'เปิดแล้ว' : 'ยังไม่เปิด (ติดตั้งแอปลงหน้าจอโฮมจะช่วยได้)'}</div>
        {busy && <div role="status">{busy}</div>}
      </section>

      <section className="card glass">
        <h2>เครื่องนี้</h2>
        <div className="grid2">
          <Field label="ชื่อผู้ใช้ (ใส่เป็นผู้บันทึกอัตโนมัติ)">
            <input className="input" key={String(userName)} defaultValue={String(userName ?? '')} onBlur={(e) => setSetting('userName', e.target.value.trim())} placeholder="ชื่อ" />
          </Field>
          <Field label="รหัสอุปกรณ์ (ใส่ใน Log No. กันเลขซ้ำเมื่อรวมข้อมูลหลายเครื่อง)">
            <input className="input" key={String(deviceTag)} defaultValue={String(deviceTag ?? '')} maxLength={4} onBlur={(e) => setSetting('deviceTag', e.target.value.trim().toUpperCase())} placeholder="เช่น T1" />
          </Field>
        </div>
        <div className="row between">
          <div>
            <div style={{ fontWeight: 600 }}>โหมดลดเอฟเฟกต์</div>
            <div className="sub">ปิดเอฟเฟกต์กระจกเบลอ สำหรับเครื่องสเปกต่ำ</div>
          </div>
          <button type="button" role="switch" aria-checked={!!lite} aria-label="โหมดลดเอฟเฟกต์" className={'switch' + (lite ? ' on' : '')} onClick={async () => { await setSetting('lite', !lite); window.dispatchEvent(new CustomEvent('lite-mode', { detail: !lite })) }} />
        </div>
        <Link className="btn" to="/master">Master Data (Model / Program / หมวดปัญหา)</Link>
      </section>

      <section className="card glass">
        <h2>ติดตั้งเป็นแอป</h2>
        <div className="sub">iPhone/iPad: เปิดใน Safari → ปุ่มแชร์ → “เพิ่มไปยังหน้าจอโฮม” · Android: Chrome → เมนู ⋮ → “ติดตั้งแอป” หลังติดตั้งแล้วเปิดใช้ได้แม้ไม่มีเน็ต</div>
      </section>

      {pending && (
        <Sheet onClose={() => setPending(null)} label="นำเข้า Backup">
          <h2>นำเข้า {pending.name}</h2>
          <div className="muted">“รวมข้อมูล” จะเพิ่มบันทึกจากไฟล์เข้ากับข้อมูลในเครื่องนี้ (บันทึกเดียวกันจะเก็บฉบับที่แก้ล่าสุด) “แทนที่ทั้งหมด” จะลบข้อมูลในเครื่องนี้ก่อน</div>
          <button type="button" className="btn primary" onClick={() => { const f = pending; setPending(null); run('กำลังนำเข้า…', (p) => importBackup(f, 'merge', p)) }}>รวมข้อมูล</button>
          <button type="button" className="btn danger" onClick={() => { const f = pending; setPending(null); run('กำลังนำเข้า…', (p) => importBackup(f, 'replace', p)) }}>แทนที่ทั้งหมด</button>
          <button type="button" className="btn" onClick={() => setPending(null)}>ยกเลิก</button>
        </Sheet>
      )}
    </div>
  )
}
