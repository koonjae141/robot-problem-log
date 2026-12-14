import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { getSyncStatus, onSyncStatus, syncNow, type SyncStatus } from '../lib/sync'

export function useSyncStatus() {
  const [s, setS] = useState<SyncStatus>(getSyncStatus())
  useEffect(() => {
    const off = onSyncStatus(setS)
    return () => {
      off()
    }
  }, [])
  return s
}

const LABEL: Record<SyncStatus['state'], string> = { off: 'ยังไม่เชื่อม Supabase', idle: 'ซิงค์แล้ว', syncing: 'กำลังซิงค์', offline: 'ออฟไลน์', error: 'ซิงค์ไม่สำเร็จ' }

export function SyncBadge({ compact }: { compact?: boolean }) {
  const s = useSyncStatus()
  const time = s.lastAt ? new Date(s.lastAt).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }) : ''
  if (s.state === 'off') {
    return (
      <Link to="/settings" className={'sync sync-off' + (compact ? ' compact' : '')}>
        <i />
        {LABEL.off}
      </Link>
    )
  }
  return (
    <button type="button" className={'sync sync-' + s.state + (compact ? ' compact' : '')} onClick={() => syncNow()} title={s.message} aria-label={`${LABEL[s.state]} แตะเพื่อซิงค์`}>
      <i />
      <span>
        {LABEL[s.state]}
        {s.state === 'idle' && time ? ` ${time}` : ''}
        {s.pending > 0 && s.state !== 'syncing' ? ` · รอส่ง ${s.pending}` : ''}
      </span>
    </button>
  )
}
