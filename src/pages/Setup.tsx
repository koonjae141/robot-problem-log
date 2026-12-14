import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { PageHeader } from '../components/ui'
import { setSetting } from '../lib/db'
import { resetSyncCursor, startSync, syncNow, testConnection } from '../lib/sync'

/** Opened from a setup link (#/setup?u=…&k=…) to connect this device to Supabase in one tap. */
export default function Setup() {
  const [sp] = useSearchParams()
  const nav = useNavigate()
  const [msg, setMsg] = useState('กำลังตรวจสอบการเชื่อมต่อ…')
  const [ok, setOk] = useState(false)
  useEffect(() => {
    const u = sp.get('u') ?? ''
    const k = sp.get('k') ?? ''
    if (!u || !k) {
      setMsg('ลิงก์ไม่ครบ')
      return
    }
    testConnection(u, k).then(async (err) => {
      if (err) return setMsg(err)
      await setSetting('sbUrl', u)
      await setSetting('sbKey', k)
      await resetSyncCursor()
      setOk(true)
      setMsg('เชื่อมต่อแล้ว กำลังดึงข้อมูลจาก Supabase…')
      await startSync()
      await syncNow()
      nav('/', { replace: true })
    })
  }, [sp, nav])
  return (
    <div className="page">
      <PageHeader title="ตั้งค่าเครื่องนี้" />
      <div className="card glass">
        <div role="status">{msg}</div>
        {!ok && <Link to="/settings" className="btn">ไปหน้าตั้งค่า</Link>}
      </div>
    </div>
  )
}
