import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { IconBox, IconFlask, IconDb, IconLadder, IconRobot } from '../components/Icons'
import { Field, PageHeader, Sheet, useToast } from '../components/ui'
import { exportBackup, exportExcel, importBackup } from '../lib/backup'
import { db, getSetting, setSetting } from '../lib/db'
import { useSyncStatus } from '../components/SyncBadge'
import { getConfig, resetSyncCursor, syncNow, testConnection } from '../lib/sync'
import { applyImport, planImport, type ImportPlan } from '../lib/importExcel'
import { fmtDateTime } from '../lib/format'
import { useInstall } from '../lib/install'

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
  const sync = useSyncStatus()
  const inst = useInstall()
  const xlsRef = useRef<HTMLInputElement>(null)
  const [plan, setPlan] = useState<ImportPlan | null>(null)
  const machineCodes = useLiveQuery(async () => new Map((await db.machines.toArray()).map((m) => [m.id, m.code])), [])

  async function pickExcel(file: File | undefined) {
    if (!file) return
    setBusy('กำลังอ่านไฟล์ Excel…')
    try {
      setPlan(await planImport(file))
    } catch (e) {
      toast('อ่านไฟล์ไม่ได้: ' + (e as Error).message)
    } finally {
      setBusy('')
    }
  }
  const [sb, setSb] = useState({ url: '', key: '' })
  const [sbMsg, setSbMsg] = useState('')
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    getConfig().then(setSb)
  }, [])

  const [paste, setPaste] = useState('')
  const [qr, setQr] = useState('')
  function setupLink() {
    const base = location.href.split('#')[0]
    return `${base}#/setup?u=${encodeURIComponent(sb.url.trim())}&k=${encodeURIComponent(sb.key.trim())}`
  }
  async function toggleQr() {
    if (qr) return setQr('')
    const QR = await import('qrcode')
    setQr(await QR.toDataURL(setupLink(), { margin: 1, width: 560, errorCorrectionLevel: 'L', color: { dark: '#0B1622', light: '#ffffff' } }))
  }
  async function connectFromPaste() {
    const t = paste.trim()
    const q = t.includes('?') ? t.slice(t.indexOf('?') + 1) : ''
    const sp = new URLSearchParams(q)
    const u = sp.get('u') ?? ''
    const k = sp.get('k') ?? ''
    if (!u || !k) return setSbMsg('ลิงก์ไม่ถูกต้อง ให้คัดลอก "ลิงก์ตั้งค่า" จากเครื่องที่เชื่อมแล้วมาวาง')
    setSb({ url: u, key: k })
    setPaste('')
    await saveSupabase(u, k)
  }

  async function saveSupabase(u?: string, k?: string) {
    const url = (u ?? sb.url).trim().replace(/\/+$/, '')
    const key = (k ?? sb.key).trim()
    if (!url || !key) {
      await setSetting('sbUrl', '')
      await setSetting('sbKey', '')
      setSbMsg('ปิดการซิงค์แล้ว')
      syncNow()
      return
    }
    setSbMsg('กำลังทดสอบ…')
    const err = await testConnection(url, key)
    if (err) return setSbMsg(err)
    const changed = url !== (await getSetting('sbUrl', ''))
    await setSetting('sbUrl', url)
    await setSetting('sbKey', key)
    if (changed) await resetSyncCursor()
    setSbMsg('เชื่อมต่อสำเร็จ กำลังซิงค์…')
    await syncNow()
    setSbMsg('')
  }

  async function copySetupLink() {
    const link = setupLink()
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
      setTimeout(() => setCopied(false), 2500)
    } catch {
      window.prompt('คัดลอกลิงก์นี้', link)
    }
  }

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

      <nav className="quick" aria-label="เมนูอื่นๆ">
        <Link className="quick-item glass" to="/machines"><IconRobot /><span>เครื่องจักร</span></Link>
        <Link className="quick-item glass" to="/trials"><IconFlask /><span>การทดลอง</span></Link>
        <Link className="quick-item glass" to="/spares"><IconBox /><span>อะไหล่ Robot</span></Link>
        <Link className="quick-item glass" to="/plc"><IconLadder /><span>PLC Ladder</span></Link>
        <Link className="quick-item glass" to="/master"><IconDb /><span>Master Data</span></Link>
      </nav>

      <section className="card glass">
        <div className="card-head">
          <h2>ติดตั้งเป็นแอป</h2>
          {inst.installed ? <span className="pill st-closed">ติดตั้งแล้ว</span> : inst.canInstall ? <button type="button" className="btn small primary" onClick={() => inst.install()}>ติดตั้งแอป</button> : null}
        </div>
        {!inst.installed && !inst.canInstall && (
          <div className="sub">
            Android / แท็บเล็ต: เปิดลิงก์ด้วย <b>Chrome</b> (ไม่ใช่ในแอป LINE หรือ Facebook) แล้วกดเมนู ⋮ มุมขวาบน เลือก “ติดตั้งแอป” หรือ “เพิ่มลงหน้าจอหลัก” ·
            iPhone / iPad: เปิดด้วย Safari กดปุ่มแชร์ แล้วเลือก “เพิ่มไปยังหน้าจอโฮม”
          </div>
        )}
      </section>

      <section className="card glass">
        <div className="row between">
          <h2>ฐานข้อมูลออนไลน์ (Supabase)</h2>
          <span className={'pill ' + (sync.state === 'idle' ? 'st-closed' : sync.state === 'error' ? 'sev-line' : sync.state === 'syncing' ? 'st-progress' : '')}>{sync.state === 'off' ? 'ยังไม่เชื่อม' : sync.message}</span>
        </div>
        <div className="sub">
          ข้อมูลและรูปบันทึกในเครื่องก่อนเสมอ (ใช้ offline ได้) แล้วซิงค์ขึ้น Supabase อัตโนมัติเมื่อมีเน็ต ทุกเครื่องที่ใส่ค่าเดียวกันจะเห็นข้อมูลชุดเดียวกัน
          ตั้งค่าครั้งแรก: สร้างโปรเจคที่ supabase.com แล้วรันไฟล์ <a href="https://github.com/koonjae141/robot-problem-log/blob/main/supabase/schema.sql" target="_blank" rel="noreferrer">supabase/schema.sql</a> ใน SQL Editor จากนั้นคัดลอก Project URL และ anon public key จาก Project Settings → API มาใส่ด้านล่าง
        </div>
        {sync.state === 'off' && (
          <div className="connect-box">
            <b>เชื่อมเครื่องนี้ให้เห็นข้อมูลชุดเดียวกับเครื่องอื่น</b>
            <span className="sub">บนเครื่องที่เชื่อมแล้ว กด “คัดลอกลิงก์ตั้งค่า” หรือ “แสดง QR” แล้วส่งลิงก์มาเครื่องนี้ (เช่นทาง LINE) วางลงช่องนี้ หรือสแกน QR ด้วยกล้อง</span>
            <div className="row" style={{ flexWrap: 'nowrap' }}>
              <input className="input" autoComplete="off" value={paste} onChange={(e) => setPaste(e.target.value)} placeholder="วางลิงก์ตั้งค่าที่นี่" />
              <button type="button" className="btn primary" disabled={!paste.trim()} onClick={connectFromPaste}>เชื่อม</button>
            </div>
          </div>
        )}
        <Field label="Project URL">
          <input className="input" inputMode="url" autoComplete="off" value={sb.url} onChange={(e) => setSb({ ...sb, url: e.target.value })} placeholder="https://xxxx.supabase.co" />
        </Field>
        <Field label="anon public key">
          <input className="input" autoComplete="off" value={sb.key} onChange={(e) => setSb({ ...sb, key: e.target.value })} placeholder="eyJhbGciOi…" />
        </Field>
        {sbMsg && <div role="status" className={sbMsg.startsWith('เชื่อม') || sbMsg.startsWith('กำลัง') || sbMsg.startsWith('ปิด') ? 'sub' : 'err'}>{sbMsg}</div>}
        <div className="row">
          <button type="button" className="btn primary" onClick={() => saveSupabase()}>ทดสอบและบันทึก</button>
          <button type="button" className="btn" disabled={sync.state === 'off'} onClick={() => syncNow()}>ซิงค์ตอนนี้</button>
          <button type="button" className="btn" disabled={sync.state === 'off' || !sb.url} onClick={copySetupLink}>{copied ? 'คัดลอกแล้ว ✓' : 'คัดลอกลิงก์ตั้งค่าเครื่องอื่น'}</button>
          <button type="button" className="btn" disabled={sync.state === 'off' || !sb.url} onClick={toggleQr}>{qr ? 'ซ่อน QR' : 'แสดง QR'}</button>
        </div>
        {qr && (
          <div className="qr-box">
            <img src={qr} alt="QR ลิงก์ตั้งค่า Supabase" width={240} height={240} />
            <span className="sub">สแกนด้วยกล้องมือถือ แล้วเปิดลิงก์ เครื่องนั้นจะเชื่อมและดึงข้อมูลทั้งหมดอัตโนมัติ · ถ้าใช้แอปที่ “เพิ่มลงหน้าจอโฮม” บน iPhone ให้คัดลอกลิงก์ไปวางในช่องตั้งค่าของแอปแทน (Safari กับแอปบนหน้าจอโฮมเก็บข้อมูลแยกกัน)</span>
          </div>
        )}
        <div className="sub">
          รอส่งขึ้น Supabase: {sync.pending} รายการ · ลิงก์ตั้งค่ามี key อยู่ในลิงก์ ส่งเฉพาะในทีม ·{' '}
          <button type="button" className="linkbtn" disabled={sync.state === 'off'} onClick={async () => { await resetSyncCursor(); syncNow() }}>ดึงข้อมูลทั้งหมดใหม่</button>
        </div>
      </section>

      <section className="card glass">
        <h2>ส่งออกรายงาน</h2>
        <div className="sub">ไฟล์ .xlsx เปิดใน Excel 2013 ได้ มีชีต Problem_Log, Machine_Master, Part_Master, Program_Master (รูปไม่รวมในไฟล์ Excel)</div>
        <div className="row">
          <button type="button" className="btn primary" disabled={!!busy} onClick={() => run('กำลังสร้างไฟล์ Excel…', () => exportExcel())}>Export Excel (.xlsx)</button>
          <button type="button" className="btn" disabled={!!busy} onClick={() => xlsRef.current?.click()}>นำเข้า Excel (.xlsx / .xlsm)</button>
        </div>
        <div className="sub">นำเข้าได้ทั้งไฟล์ Robot Gripping Problem Log เดิม (ชีต 1_Problem_Log, 3_Part_Master, 4_Program_Master) และไฟล์ที่ Export จากแอปนี้ รายการที่มีอยู่แล้วจะถูกข้าม</div>
        <input ref={xlsRef} type="file" accept=".xlsx,.xlsm,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel.sheet.macroEnabled.12" className="sr" tabIndex={-1} aria-hidden="true" onChange={(e) => { pickExcel(e.target.files?.[0]); e.target.value = '' }} />
        {busy && <div role="status">{busy}</div>}
      </section>

      <section className="card glass">
        <h2>Backup และย้ายข้อมูลข้ามเครื่อง</h2>
        <div className="sub">
          ถ้ายังไม่เชื่อม Supabase ข้อมูลและรูปจะอยู่ในเครื่องนี้เท่านั้น ล้างข้อมูลเบราว์เซอร์แล้วจะหาย ควรกด Backup เป็นประจำ ไฟล์ Backup ยังใช้ย้ายข้อมูลหรือเก็บสำรองได้แม้เชื่อม Supabase แล้ว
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

      {plan && (
        <Sheet onClose={() => setPlan(null)} label="นำเข้า Excel">
          <h2>ตรวจก่อนนำเข้า</h2>
          <div className="sub">ชีตที่อ่าน: {plan.sheetsUsed.join(', ') || '-'}</div>
          <dl className="dl">
            <dt>บันทึกปัญหาใหม่</dt><dd><b>{plan.logs.length}</b> รายการ</dd>
            <dt>ข้าม (มีอยู่แล้ว)</dt><dd>{plan.skipped} รายการ</dd>
            <dt>เครื่องจักรใหม่</dt><dd>{plan.newMachines.length ? plan.newMachines.map((m) => m.code).join(', ') : '-'}</dd>
            <dt>Model ใหม่</dt><dd>{plan.newParts.length ? plan.newParts.map((p) => p.model).join(', ') : '-'}</dd>
            <dt>Program ใหม่</dt><dd>{plan.newPrograms.length} รายการ</dd>
          </dl>
          {plan.warnings.map((w) => <div key={w} className="err">{w}</div>)}
          {plan.logs.length > 0 && (
            <div className="list">
              {plan.logs.slice(0, 5).map((l) => (
                <div key={l.id} className="item" style={{ display: 'block' }}>
                  <div className="sub">{fmtDateTime(l.foundAt)} · {machineCodes?.get(l.machineId) ?? plan.newMachines.find((m) => m.id === l.machineId)?.code} · {l.model} · {l.status}{l.evaluation ? ` (${l.evaluation})` : ''}</div>
                  <div className="clamp">{l.symptom}</div>
                </div>
              ))}
              {plan.logs.length > 5 && <div className="sub">และอีก {plan.logs.length - 5} รายการ</div>}
            </div>
          )}
          <div className="sub">ผล Evaluation OK จะเป็นสถานะ Closed ส่วน NG หรือว่างจะเป็น Open · หมวดปัญหาที่ไม่มีในไฟล์จะใส่เป็น Gripping</div>
          <button type="button" className="btn primary" disabled={!plan.logs.length && !plan.newParts.length && !plan.newPrograms.length} onClick={() => { const p = plan; setPlan(null); run('กำลังนำเข้า…', () => applyImport(p)) }}>
            นำเข้า {plan.logs.length} รายการ
          </button>
          <button type="button" className="btn" onClick={() => setPlan(null)}>ยกเลิก</button>
        </Sheet>
      )}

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
