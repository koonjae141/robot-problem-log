import { useEffect, useState } from 'react'
import { db } from '../lib/db'

/**
 * The local database can be held by another window of the app (a Chrome tab plus the installed app,
 * or a tab Android froze in the background). Then every read waits forever and pages look empty.
 * This checks that reads come back and tells the person what to do instead of spinning.
 */
export function DbWatch() {
  const [stuck, setStuck] = useState(false)
  const [other, setOther] = useState(false)
  useEffect(() => {
    let alive = true
    const probe = async () => {
      const ok = await Promise.race([
        db.transaction('r', [db.logs, db.photos, db.settings, db.spares], async () => {
          await db.logs.limit(1).toArray()
          await db.photos.limit(1).primaryKeys()
          await db.settings.get('syncSeq')
          await db.spares.limit(1).primaryKeys()
          return true
        }).catch(() => true),
        new Promise<false>((r) => setTimeout(() => r(false), 8000)),
      ])
      if (alive) setStuck(!ok)
    }
    probe()
    const t = setInterval(probe, 15000)
    const onBlocked = () => alive && setStuck(true)
    db.on('blocked', onBlocked)
    // one window holds this lock; a second window sees it taken
    let release: () => void = () => {}
    const locks = (navigator as Navigator & { locks?: LockManager }).locks
    locks?.request('robot-log-window', { ifAvailable: true }, (lock) => {
      if (!lock) {
        if (alive) setOther(true)
        return
      }
      return new Promise<void>((r) => (release = r))
    })
    return () => {
      alive = false
      clearInterval(t)
      db.on('blocked').unsubscribe(onBlocked)
      release()
    }
  }, [])
  if (stuck)
    return (
      <div className="db-stuck" role="alertdialog" aria-label="ฐานข้อมูลในเครื่องค้าง">
        <div className="card glass">
          <h2>ข้อมูลในเครื่องถูกล็อกอยู่</h2>
          <div className="sub">
            มีหน้าต่างอื่นของแอปนี้เปิดค้างไว้ (แท็บ Chrome อื่น หรือแอปที่ติดตั้งไว้) ทำให้หน้านี้อ่านข้อมูลไม่ได้
          </div>
          <ol className="sub" style={{ margin: 0, paddingLeft: 20 }}>
            <li>ปิดแท็บอื่นของ Robot Problem Log ทั้งหมด และปัดปิดแอปที่ติดตั้งไว้จากหน้าแอปล่าสุด</li>
            <li>ถ้ายังไม่หาย ปิด Chrome ให้หมด (ปัดทิ้งจากแอปล่าสุด) แล้วเปิดใหม่</li>
          </ol>
          <div className="sub">ข้อมูลที่ซิงก์ขึ้น Supabase แล้วไม่หาย</div>
          <button type="button" className="btn primary" onClick={() => location.reload()}>โหลดใหม่</button>
        </div>
      </div>
    )
  if (other)
    return (
      <div className="sync-banner db-other" role="status">
        <span>แอปนี้เปิดอยู่ในอีกหน้าต่างด้วย ควรใช้หน้าต่างเดียว เพื่อไม่ให้ข้อมูลค้าง</span>
        <button type="button" className="btn small" onClick={() => setOther(false)}>ปิด</button>
      </div>
    )
  return null
}
