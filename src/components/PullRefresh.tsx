import { useEffect, useRef, useState } from 'react'
import { getConfig, getSyncStatus, syncNow } from '../lib/sync'
import { useToast } from './ui'

const SKIP = '.sheet, .side-panel, .kb, .ladder, .lightbox, .swipe-front, input, textarea, select, [data-nopull]'
const FULL = 72

/** Pull down at the top of a page to sync now. A liquid drop grows, then spins while syncing. */
export function PullRefresh() {
  const [y, setY] = useState(0)
  const [busy, setBusy] = useState(false)
  const st = useRef<{ y0: number; x0: number; on: boolean } | null>(null)
  const yRef = useRef(0)
  const toast = useToast()
  useEffect(() => {
    if (!matchMedia('(pointer: coarse)').matches) return
    const start = (e: TouchEvent) => {
      if (busy || window.scrollY > 0 || e.touches.length > 1) return
      if ((e.target as Element).closest?.(SKIP)) return
      st.current = { y0: e.touches[0].clientY, x0: e.touches[0].clientX, on: false }
    }
    const move = (e: TouchEvent) => {
      const s = st.current
      if (!s) return
      const dy = e.touches[0].clientY - s.y0
      const dx = Math.abs(e.touches[0].clientX - s.x0)
      if (!s.on) {
        if (dy > 10 && dy > dx * 1.5 && window.scrollY <= 0) s.on = true
        else if (dy < 0 || dx > 12) return void (st.current = null)
        else return
      }
      const v = Math.min(120, Math.max(0, dy - 10) * 0.55)
      yRef.current = v
      setY(v)
    }
    const end = async () => {
      const s = st.current
      st.current = null
      if (!s?.on) return
      const v = yRef.current
      yRef.current = 0
      if (v < FULL) return setY(0)
      setY(FULL)
      setBusy(true)
      navigator.vibrate?.(15)
      const t0 = Date.now()
      try {
        const c = await getConfig()
        if (!c.url || !c.key) toast('ยังไม่ได้เชื่อมฐานข้อมูล · ตั้งค่าในหน้า อื่นๆ')
        else {
          await syncNow()
          const e = getSyncStatus()
          toast(e.state === 'error' ? 'ซิงก์ไม่สำเร็จ' : 'ซิงก์ล่าสุดแล้ว')
        }
      } catch {
        toast('ซิงก์ไม่สำเร็จ')
      }
      await new Promise((r) => setTimeout(r, Math.max(0, 700 - (Date.now() - t0))))
      setBusy(false)
      setY(0)
    }
    window.addEventListener('touchstart', start, { passive: true })
    window.addEventListener('touchmove', move, { passive: true })
    window.addEventListener('touchend', end)
    window.addEventListener('touchcancel', end)
    return () => {
      window.removeEventListener('touchstart', start)
      window.removeEventListener('touchmove', move)
      window.removeEventListener('touchend', end)
      window.removeEventListener('touchcancel', end)
    }
  }, [busy, toast])
  const k = Math.min(1, y / FULL)
  return (
    <div className={'ptr' + (busy ? ' busy' : '') + (y === 0 ? ' idle' : '') + (k >= 1 ? ' ready' : '')} style={{ ['--y' as string]: `${y}px`, ['--k' as string]: k }} aria-hidden={!busy} role="status">
      <span className="ptr-drop" />
      {busy && <span className="sr">กำลังซิงก์</span>}
    </div>
  )
}
