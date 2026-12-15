import type { SupabaseClient } from '@supabase/supabase-js'
import { db, getSetting, setSetting, SHARED_SETTINGS, SYNC_TABLES, type SyncKind } from './db'

export const BUCKET = 'robot-photos'
const TABLE = 'records'

export type SyncState = 'off' | 'idle' | 'syncing' | 'offline' | 'error'
export interface SyncStatus {
  state: SyncState
  lastAt: number | null
  message: string
  pending: number
}

let status: SyncStatus = { state: 'off', lastAt: null, message: '', pending: 0 }
const listeners = new Set<(s: SyncStatus) => void>()
export const getSyncStatus = () => status
export function onSyncStatus(fn: (s: SyncStatus) => void) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}
function setStatus(p: Partial<SyncStatus>) {
  status = { ...status, ...p }
  listeners.forEach((l) => l(status))
}

let client: SupabaseClient | null = null
let clientKey = ''

export async function getConfig() {
  return { url: String(await getSetting('sbUrl', '')), key: String(await getSetting('sbKey', '')) }
}

async function getClient(): Promise<SupabaseClient | null> {
  const { url, key } = await getConfig()
  if (!url || !key) return null
  if (!client || clientKey !== url + key) {
    const { createClient } = await import('@supabase/supabase-js')
    client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
    clientKey = url + key
  }
  return client
}

const tableOf = (kind: SyncKind) => SYNC_TABLES.find(([k]) => k === kind)![1]
const pkOf = (kind: SyncKind) => (kind === 'setting' ? 'key' : 'id')

/** Strip local-only fields before sending a row up. */
function toData(kind: SyncKind, row: Record<string, unknown>) {
  const { _dirty, _rs, _u, _up, blob, thumb, ...rest } = row
  void _dirty; void _rs; void _u; void _up; void blob; void thumb
  if (kind === 'setting') return { key: rest.key, value: rest.value }
  return rest
}

export async function countPending() {
  let n = await db.tombstones.count()
  for (const [kind, name] of SYNC_TABLES) {
    const rows = await db.table(name).where('_dirty').equals(1).primaryKeys()
    n += kind === 'setting' ? rows.filter((k) => SHARED_SETTINGS.includes(String(k))).length : rows.length
  }
  return n
}

async function push(sb: SupabaseClient, progress: (m: string) => void) {
  // 1. deletes
  const tombs = await db.tombstones.toArray()
  if (tombs.length) {
    progress(`ส่งการลบ ${tombs.length} รายการ`)
    const { error } = await sb.from(TABLE).upsert(tombs.map((t) => ({ kind: t.kind, id: t.id, data: null, updated_at: t.at, deleted: true })))
    if (error) throw error
    const photoFiles = tombs.filter((t) => t.kind === 'photo').flatMap((t) => [`${t.id}.jpg`, `${t.id}_t.jpg`])
    if (photoFiles.length) await sb.storage.from(BUCKET).remove(photoFiles)
    await db.tombstones.bulkDelete(tombs.map((t) => t.key))
  }
  // 2. changed rows
  for (const [kind, name] of SYNC_TABLES) {
    const table = db.table(name)
    let rows = (await table.where('_dirty').equals(1).toArray()) as Record<string, unknown>[]
    if (kind === 'setting') rows = rows.filter((r) => SHARED_SETTINGS.includes(String(r.key)))
    if (!rows.length) continue
    for (let i = 0; i < rows.length; i += 100) {
      const chunk = rows.slice(i, i + 100)
      if (kind === 'photo') {
        for (let j = 0; j < chunk.length; j++) {
          const r = chunk[j]
          if (r._up) continue
          progress(`อัปโหลดรูป ${i + j + 1}/${rows.length}`)
          const up1 = await sb.storage.from(BUCKET).upload(`${r.id}.jpg`, r.blob as Blob, { upsert: true, contentType: 'image/jpeg' })
          if (up1.error) throw up1.error
          const up2 = await sb.storage.from(BUCKET).upload(`${r.id}_t.jpg`, r.thumb as Blob, { upsert: true, contentType: 'image/jpeg' })
          if (up2.error) throw up2.error
          r._up = 1
        }
      } else progress(`ส่ง ${name} ${Math.min(i + 100, rows.length)}/${rows.length}`)
      const pk = pkOf(kind)
      const { error } = await sb.from(TABLE).upsert(
        chunk.map((r) => ({ kind, id: String(r[pk]), data: toData(kind, r), updated_at: Number(r._u ?? Date.now()), deleted: false })),
      )
      if (error) throw error
      // mark clean unless edited again while we were sending
      await db.transaction('rw', table, async () => {
        for (const r of chunk) {
          const cur = (await table.get(r[pk] as string)) as Record<string, unknown> | undefined
          // a fresh negative _rs tells the db hook this write is from sync (stays clean)
          if (cur && cur._u === r._u) await table.update(r[pk] as string, { _rs: -Date.now() - Math.random(), ...(kind === 'photo' ? { _up: 1 } : {}) })
          else if (cur && kind === 'photo') await table.update(r[pk] as string, { _up: 1 })
        }
      })
    }
  }
}

interface RemoteRow {
  kind: SyncKind
  id: string
  data: Record<string, unknown> | null
  updated_at: number
  deleted: boolean
  seq: number
}

async function pull(sb: SupabaseClient, progress: (m: string) => void) {
  let last = Number(await getSetting('syncSeq', 0))
  for (;;) {
    const { data, error } = await sb.from(TABLE).select('*').gt('seq', last).order('seq', { ascending: true }).limit(200)
    if (error) throw error
    const rows = (data ?? []) as RemoteRow[]
    if (!rows.length) break
    for (const r of rows) {
      if (!SYNC_TABLES.some(([k]) => k === r.kind)) {
        last = r.seq
        continue
      }
      const table = db.table(tableOf(r.kind))
      const local = (await table.get(r.id)) as Record<string, unknown> | undefined
      if (local && local._rs === r.seq) {
        last = r.seq // already have this version
        continue
      }
      if (local && local._dirty === 1 && Number(local._u ?? 0) > Number(r.updated_at)) {
        last = r.seq // ours is newer; it will be pushed
        continue
      }
      if (!local && !r.deleted && r.data && (await mergeDuplicate(r))) {
        last = r.seq
        continue
      }
      if (r.kind === 'log' && r.data && !r.deleted) {
        const alias = await getSetting<Record<string, string>>('machineAlias', {})
        const d = r.data as { machineId?: string }
        if (d.machineId && alias[d.machineId]) r.data = { ...d, machineId: alias[d.machineId] }
      }
      if (r.deleted || !r.data) {
        if (local) await table.delete(r.id)
      } else if (r.kind === 'setting') {
        if (SHARED_SETTINGS.includes(r.id)) await table.put({ key: r.id, value: (r.data as { value: unknown }).value, _rs: r.seq, _u: r.updated_at })
      } else if (r.kind === 'photo') {
        let blob = local?.blob as Blob | undefined
        let thumb = local?.thumb as Blob | undefined
        if (!blob || !thumb) {
          progress(`ดาวน์โหลดรูป ${r.id.slice(0, 6)}…`)
          const a = await sb.storage.from(BUCKET).download(`${r.id}.jpg`)
          const b = await sb.storage.from(BUCKET).download(`${r.id}_t.jpg`)
          if (a.error || b.error) {
            if (a.error && /not.?found|404|Object not found/i.test(String(a.error.message ?? a.error))) {
              last = r.seq // file gone on server; skip
              continue
            }
            throw a.error ?? b.error
          }
          blob = a.data
          thumb = b.data
        }
        await table.put({ ...r.data, blob, thumb, _rs: r.seq, _u: r.updated_at, _up: 1 })
      } else {
        await table.put({ ...r.data, _rs: r.seq, _u: r.updated_at })
      }
      last = r.seq
    }
    await setSetting('syncSeq', last)
    progress(`รับข้อมูลถึงลำดับ ${last}`)
  }
}

/**
 * Two devices can each create "the same" master row (machine AL3, model L-336S-1…) with different ids.
 * Every device picks the same winner (fixed ids like m-AL3 first, then the smaller id), so twins
 * never delete each other. Returns true when the incoming row lost and must not be stored.
 */
const canonical = (id: string) => /^(m|p|g)-/.test(id)
const wins = (a: string, b: string) => (canonical(a) !== canonical(b) ? canonical(a) : a < b)

async function aliasMachine(from: string, to: string) {
  const a = await getSetting<Record<string, string>>('machineAlias', {})
  if (a[from] === to) return
  await setSetting('machineAlias', { ...a, [from]: to })
}

async function mergeDuplicate(r: RemoteRow): Promise<boolean> {
  const d = r.data as Record<string, string>
  let twin: { id: string } | undefined
  if (r.kind === 'machine') twin = (await db.machines.where('code').equalsIgnoreCase(String(d.code ?? '')).toArray()).find((m) => m.id !== r.id)
  else if (r.kind === 'part') twin = (await db.parts.where('model').equals(String(d.model ?? '')).toArray()).find((x) => x.id !== r.id)
  else if (r.kind === 'program') twin = (await db.programs.where('[model+main+sub]').equals([d.model, d.main, d.sub]).toArray()).find((x) => x.id !== r.id)
  if (!twin) return false
  const oldId = twin.id
  if (!wins(r.id, oldId)) {
    // ours stays; the device that owns the incoming copy will fold it into ours
    if (r.kind === 'machine') await aliasMachine(r.id, oldId)
    return true
  }
  if (r.kind === 'machine') {
    await aliasMachine(oldId, r.id)
    for (const l of await db.logs.where('machineId').equals(oldId).toArray()) await db.logs.update(l.id, { machineId: r.id })
    for (const ph of await db.photos.where('[ownerType+ownerId]').equals(['machine', oldId]).toArray()) await db.photos.update(ph.id, { ownerId: r.id })
  }
  const table = r.kind === 'machine' ? 'machines' : r.kind === 'part' ? 'parts' : 'programs'
  await db.transaction('rw', db.table(table), db.tombstones, async () => {
    await db.table(table).delete(oldId)
    await db.tombstones.put({ key: `${r.kind}:${oldId}`, kind: r.kind, id: oldId, at: Date.now() })
  })
  return false
}

let running: Promise<void> | null = null
let again = false

export function syncNow(): Promise<void> {
  if (running) {
    again = true
    return running
  }
  running = (async () => {
    try {
      do {
        again = false
        await runOnce()
      } while (again)
    } finally {
      running = null
    }
  })()
  return running
}

async function runOnce() {
  const sb = await getClient()
  if (!sb) {
    setStatus({ state: 'off', message: 'ยังไม่ได้ตั้งค่า Supabase', pending: await countPending() })
    return
  }
  if (!navigator.onLine) {
    setStatus({ state: 'offline', message: 'ออฟไลน์ จะซิงค์เมื่อมีเน็ต', pending: await countPending() })
    return
  }
  setStatus({ state: 'syncing', message: 'กำลังซิงค์…' })
  const progress = (m: string) => setStatus({ state: 'syncing', message: m })
  try {
    await push(sb, progress)
    await pull(sb, progress)
    const now = Date.now()
    await setSetting('syncLastAt', now)
    setStatus({ state: 'idle', lastAt: now, message: 'ซิงค์แล้ว', pending: await countPending() })
  } catch (e) {
    const msg = e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : String(e)
    setStatus({ state: 'error', message: 'ซิงค์ไม่สำเร็จ: ' + msg, pending: await countPending() })
  }
}

/** Checks the URL/key and that the SQL setup was run. */
export async function testConnection(url: string, key: string): Promise<string | null> {
  try {
    const { createClient } = await import('@supabase/supabase-js')
    const sb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
    const { error } = await sb.from(TABLE).select('seq').limit(1)
    if (error) return error.message.includes('records') || error.code === '42P01' || error.code === 'PGRST205' ? 'ยังไม่มีตาราง records ใน Supabase ให้รันไฟล์ SQL ก่อน' : error.message
    const b = await sb.storage.from(BUCKET).list('', { limit: 1 })
    if (b.error) return 'เข้าถึง bucket รูปไม่ได้: ' + b.error.message
    return null
  } catch (e) {
    return (e as Error).message
  }
}

export async function resetSyncCursor() {
  await setSetting('syncSeq', 0)
}

let timer: number | undefined
let debounce: number | undefined
let started = false
export async function startSync() {
  if (started) return
  started = true
  const lastAt = await getSetting<number | null>('syncLastAt', null)
  setStatus({ lastAt, pending: await countPending() })
  syncNow()
  window.clearInterval(timer)
  timer = window.setInterval(() => syncNow(), 60_000)
  window.addEventListener('online', () => syncNow())
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && syncNow())
  window.addEventListener('local-change', () => {
    window.clearTimeout(debounce)
    debounce = window.setTimeout(() => syncNow(), 2500)
  })
}
