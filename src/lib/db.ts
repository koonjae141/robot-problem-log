import Dexie, { type EntityTable } from 'dexie'

export type Status = 'Open' | 'In Progress' | 'Waiting Verify' | 'Closed'
export type Severity = 'Low' | 'Medium' | 'High' | 'Line Stop'
export type Evaluation = '' | 'OK' | 'NG'

export const STATUSES: Status[] = ['Open', 'In Progress', 'Waiting Verify', 'Closed']
export const SEVERITIES: Severity[] = ['Low', 'Medium', 'High', 'Line Stop']
export const SHIFTS = ['Day', 'Night']
export const DEFAULT_CATEGORIES = ['Gripping', 'Drop part', 'Teaching', 'Sensor', 'Alarm', 'PLC / Signal', 'Spray Auto', 'Trim Die', 'Mold / Die cast', 'Camera', 'อื่นๆ']
export const DEFAULT_MACHINE_TYPES = ['Robot', 'เครื่องฉีด Die Casting', 'เครื่องตัดครีบ Trim Press', 'Spray Auto', 'CNC / Machining', 'Conveyor', 'อื่นๆ']
export const REPORTER_DEFAULT = 'C.Supakorn (J)'
/** Program fields only make sense on robots */
export const isRobot = (m?: { type?: string }) => !m || !m.type || /robot/i.test(m.type)

export interface Machine {
  id: string
  code: string
  name: string
  type?: string // Robot, Die casting, Trim press… (blank = Robot)
  line: string
  brand: string
  robotModel: string
  location: string
  models: string[] // Part model names this machine can run
  active: boolean
  note: string
  createdAt: number
  updatedAt: number
}

export interface Part {
  id: string
  model: string
  material: string
}

export interface Program {
  id: string
  model: string
  main: string
  sub: string
  description: string
}

export interface HistoryEntry {
  at: number
  by: string
  text: string
}

export interface ProblemLog {
  id: string
  logNo: string
  foundAt: string // ISO local datetime (yyyy-mm-ddThh:mm)
  shift: string
  machineId: string
  model: string
  material: string
  mainProgram: string
  subProgram: string
  category: string
  severity: Severity
  downtimeMin: number | null
  alarmCode: string
  symptom: string
  rootCause: string
  correctiveAction: string
  preventiveAction: string
  assignee: string
  dueDate: string
  completedDate: string
  status: Status
  evaluation: Evaluation
  reporter: string
  createdAt: number
  updatedAt: number
  closedAt: number | null
  history: HistoryEntry[]
  /** Last test request / handover sent as PDF, so a colleague can pick up the work. */
  handover?: Handover
}

export type TrialStatus = 'Plan' | 'Testing' | 'Done' | 'Cancelled'
export const TRIAL_STATUSES: TrialStatus[] = ['Plan', 'Testing', 'Done', 'Cancelled']
export interface TrialItem {
  text: string
  result: Evaluation // '' | OK | NG
  note: string
}
/** A trial / test that stands on its own (may optionally point at a problem log). */
export interface Trial {
  id: string
  trialNo: string // TR-YYMM-####
  title: string
  machineId: string
  model: string
  program: string
  purpose: string
  items: TrialItem[]
  method: string
  criteria: string
  owner: string // who runs the test
  requestedBy: string
  planDate: string // yyyy-mm-dd
  due: string
  status: TrialStatus
  result: Evaluation
  summary: string
  logId: string // optional link to a problem log
  note: string
  createdAt: number
  updatedAt: number
  history: HistoryEntry[]
}

export interface Handover {
  items: string // one test item per line
  method: string
  criteria: string
  to: string
  due: string
  note: string
  at: number
  by: string
}

export type PhotoTag = 'before' | 'after' | 'machine' | 'other' | 'file'

/** One machine on one day: was it planned to run on robot, and did it actually run */
export interface Plan {
  id: string // pl-<machineId>-<yyyy-mm-dd>
  machineId: string
  date: string
  model: string
  plan: boolean
  actual: '' | 'Y' | 'N'
  note: string
  updatedAt: number
}
export const planId = (machineId: string, date: string) => `pl-${machineId}-${date}`

/** One stock movement of a spare part. qty is always positive; 'adjust' sets the count to qty. */
export interface SpareMove {
  at: number
  type: 'in' | 'out' | 'adjust'
  qty: number
  by: string
  note: string
  logId?: string
  logNo?: string
}

/** Robot spare part kept in stock. machineId '' = shared by all machines. */
export interface Spare {
  id: string
  partNo: string
  name: string
  machineId: string
  category: string
  maker: string
  spec: string
  location: string
  qty: number
  minQty: number
  unit: string
  price: number | null
  supplier: string
  note: string
  moves: SpareMove[]
  createdAt: number
  updatedAt: number
}
export const DEFAULT_SPARE_CATEGORIES = ['Gripper / Finger', 'Suction / Vacuum', 'Sensor', 'Cylinder / Valve', 'Cable / Connector', 'Servo / Motor', 'Reducer / Gear', 'Battery', 'Grease / Filter', 'อื่นๆ']
export const SPARE_UNITS = ['ชิ้น', 'ชุด', 'ตัว', 'เส้น', 'ม้วน', 'กล่อง', 'เมตร']

export interface Photo {
  id: string
  ownerType: 'log' | 'machine' | 'plan' | 'plc' | 'spare' | 'trial'
  ownerId: string
  /** attachments that are not photos (PDF, Excel, PLC project) keep their own type and name */
  mime?: string
  name?: string
  tag: PhotoTag
  caption: string
  blob: Blob
  thumb: Blob
  createdAt: number
}

export interface Setting {
  key: string
  value: unknown
}

/** Sync bookkeeping, present on every synced row. _dirty 1 = changed here, not yet pushed. _rs = remote sequence it came from. */
export interface SyncMeta {
  _dirty?: number
  _u?: number
  _rs?: number
}

export interface Tombstone {
  key: string
  kind: SyncKind
  id: string
  at: number
}

export type SyncKind = 'machine' | 'part' | 'program' | 'log' | 'photo' | 'setting' | 'plan' | 'spare' | 'trial'
export const SHARED_SETTINGS = ['categories', 'lines', 'machineTypes', 'spareCategories']

export const db = new Dexie('robot-problem-log') as Dexie & {
  machines: EntityTable<Machine, 'id'>
  parts: EntityTable<Part, 'id'>
  programs: EntityTable<Program, 'id'>
  logs: EntityTable<ProblemLog, 'id'>
  photos: EntityTable<Photo, 'id'>
  settings: EntityTable<Setting, 'key'>
  tombstones: EntityTable<Tombstone, 'key'>
  plans: EntityTable<Plan, 'id'>
  spares: EntityTable<Spare, 'id'>
  trials: EntityTable<Trial, 'id'>
}

db.version(1).stores({
  machines: 'id, code, line',
  parts: 'id, model',
  programs: 'id, model, [model+main+sub]',
  logs: 'id, logNo, machineId, status, foundAt, createdAt, category',
  photos: 'id, [ownerType+ownerId], ownerId, ownerType',
  settings: 'key',
})

db.version(2).stores({
  machines: 'id, code, line, _dirty',
  parts: 'id, model, _dirty',
  programs: 'id, model, [model+main+sub], _dirty',
  logs: 'id, logNo, machineId, status, foundAt, createdAt, category, _dirty',
  photos: 'id, [ownerType+ownerId], ownerId, ownerType, _dirty',
  settings: 'key, _dirty',
  tombstones: 'key',
}).upgrade(async (tx) => {
  // rows saved before sync existed: mark them so the first sync uploads them
  const now = Date.now()
  for (const name of ['machines', 'parts', 'programs', 'logs', 'photos', 'settings']) {
    await tx.table(name).toCollection().modify((r: Record<string, unknown>) => {
      r._dirty = 1
      r._u = Number(r.updatedAt ?? r.createdAt ?? now) || now
    })
  }
})

db.version(3).stores({}).upgrade(async (tx) => {
  // history imported with a placeholder reporter; machines get a type
  const now = Date.now()
  await tx.table('logs').toCollection().modify((l: Record<string, unknown>) => {
    if (l.reporter === 'ประวัติเริ่มต้น') {
      l.reporter = REPORTER_DEFAULT
      l._dirty = 1
      l._u = now
    }
  })
  await tx.table('machines').toCollection().modify((m: Record<string, unknown>) => {
    if (!m.type) {
      m.type = 'Robot'
      m._dirty = 1
      m._u = now
    }
  })
})

db.version(4).stores({ plans: 'id, machineId, date, _dirty' })
db.version(5)
  .stores({ spares: 'id, partNo, machineId, category, _dirty' })
  .upgrade(async (tx) => {
    // older app versions skipped unknown record kinds; pull everything once so spares saved elsewhere arrive
    await tx.table('settings').put({ key: 'syncSeq', value: 0 })
  })

db.version(6)
  .stores({ trials: 'id, trialNo, machineId, status, createdAt, logId, _dirty' })
  .upgrade(async (tx) => {
    // older app versions skipped the new 'trial' kind; pull everything once
    await tx.table('settings').put({ key: 'syncSeq', value: 0 })
  })

export const SYNC_TABLES: [SyncKind, string][] = [
  ['machine', 'machines'],
  ['part', 'parts'],
  ['program', 'programs'],
  ['log', 'logs'],
  ['photo', 'photos'],
  ['setting', 'settings'],
  ['plan', 'plans'],
  ['spare', 'spares'],
  ['trial', 'trials'],
]

function notifyLocalChange() {
  setTimeout(() => window.dispatchEvent(new Event('local-change')), 0)
}

// Every local change marks the row dirty so the sync engine pushes it.
// Rows written by the sync engine carry _rs (remote sequence) and stay clean.
for (const [kind, name] of SYNC_TABLES) {
  const t = db.table(name)
  // device-only settings (sync cursor, user name…) never wake the sync engine
  const shared = (pk: unknown) => kind !== 'setting' || SHARED_SETTINGS.includes(String(pk))
  t.hook('creating', (pk, obj) => {
    if (obj._rs === undefined) {
      obj._dirty = 1
      obj._u = obj._u ?? Date.now()
      if (shared(pk ?? obj.key)) notifyLocalChange()
    } else obj._dirty = 0
  })
  t.hook('updating', (mods, pk) => {
    if (Object.prototype.hasOwnProperty.call(mods, '_rs')) return { _dirty: 0 }
    if (shared(pk)) notifyLocalChange()
    return { _dirty: 1, _u: Date.now() }
  })
}

/** Delete a synced row and leave a tombstone so the delete reaches other devices. */
type SyncTable = 'machines' | 'parts' | 'programs' | 'logs' | 'photos' | 'plans' | 'spares' | 'trials'

export async function removeSynced(kind: SyncKind, table: SyncTable, id: string) {
  await db.transaction('rw', db.table(table), db.tombstones, async () => {
    await db.table(table).delete(id)
    await db.tombstones.put({ key: `${kind}:${id}`, kind, id, at: Date.now() })
  })
  window.dispatchEvent(new Event('local-change'))
}


/** Copy rows before a delete so an Undo can put them back. */
export async function snapshot(table: SyncTable, ids: string[]) {
  return ((await db.table(table).bulkGet(ids)) as (Record<string, unknown> | undefined)[]).filter(Boolean) as Record<string, unknown>[]
}

/** Undo a delete: put the rows back as fresh local edits and drop their tombstones. */
export async function restoreSynced(kind: SyncKind, table: SyncTable, rows: Record<string, unknown>[]) {
  if (!rows.length) return
  const now = Date.now()
  await db.transaction('rw', db.table(table), db.tombstones, async () => {
    for (const r of rows) {
      const { _rs, _dirty, _up, ...rest } = r
      void _rs
      void _dirty
      // photo files may already be gone from the server: upload again
      const row = kind === 'photo' && !rest.blob ? { ...rest, _up } : rest
      await db.table(table).put({ ...row, _u: now })
      await db.tombstones.delete(`${kind}:${String(r.id)}`)
    }
  })
  window.dispatchEvent(new Event('local-change'))
}

export const uid = () =>
  (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36))

// Seed rows use fixed ids and a very old timestamp, so every device agrees on them
// and anything already in Supabase wins over a fresh install.
db.on('populate', async (tx) => {
  const t = { createdAt: 0, updatedAt: 0, _u: 1 }
  await tx.table('machines').bulkAdd([
    { id: 'm-AL3', code: 'AL3', name: 'Robot cell AL3', type: 'Robot', line: 'AL3', brand: '', robotModel: '', location: '', models: ['L-336S-1'], active: true, note: '', ...t },
    { id: 'm-ZN4', code: 'ZN4', name: 'Robot cell ZN4', type: 'Robot', line: 'ZN4', brand: '', robotModel: '', location: '', models: [], active: true, note: '', ...t },
  ])
  await tx.table('parts').bulkAdd([{ id: 'p-L-336S-1', model: 'L-336S-1', material: 'Aluminium', _u: 1 }])
  await tx.table('programs').bulkAdd([
    { id: 'g-L-336S-1-6-60', model: 'L-336S-1', main: '6', sub: '60', description: 'pick to jig', _u: 1 },
    { id: 'g-L-336S-1-6-61', model: 'L-336S-1', main: '6', sub: '61', description: 'pick to trim', _u: 1 },
    { id: 'g-L-336S-1-6-1101', model: 'L-336S-1', main: '6', sub: '1101', description: 'Sequence start', _u: 1 },
  ])
  await tx.table('settings').bulkAdd([
    { key: 'categories', value: DEFAULT_CATEGORIES, _u: 1 },
    { key: 'lines', value: ['AL3', 'ZN4'], _u: 1 },
    { key: 'machineTypes', value: DEFAULT_MACHINE_TYPES, _u: 1 },
    { key: 'userName', value: '' },
    { key: 'deviceTag', value: '' },
  ])
})

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const s = await db.settings.get(key)
  return (s?.value as T) ?? fallback
}

export async function setSetting(key: string, value: unknown) {
  await db.settings.put({ key, value })
}

/** PL-YYMM-0001 (or PL-T1-YYMM-0001 with a device tag), running per month */
export async function nextLogNo(date = new Date()): Promise<string> {
  const yy = String(date.getFullYear()).slice(2)
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  const tag = String(await getSetting('deviceTag', '')).trim().toUpperCase()
  const prefix = tag ? `PL-${tag}-${yy}${mm}-` : `PL-${yy}${mm}-`
  const nos = await db.logs.where('logNo').startsWith(prefix).keys()
  let max = 0
  for (const k of nos) {
    const n = parseInt(String(k).slice(prefix.length), 10)
    if (n > max) max = n
  }
  return prefix + String(max + 1).padStart(4, '0')
}

export async function requestPersistence() {
  if (navigator.storage?.persist) {
    try {
      return await navigator.storage.persist()
    } catch {
      return false
    }
  }
  return false
}

export async function nextTrialNo(date = new Date()): Promise<string> {
  const yy = String(date.getFullYear()).slice(2)
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  const tag = String(await getSetting('deviceTag', '')).trim().toUpperCase()
  const prefix = tag ? `TR-${tag}-${yy}${mm}-` : `TR-${yy}${mm}-`
  const nos = await db.trials.where('trialNo').startsWith(prefix).keys()
  let max = 0
  for (const k of nos) {
    const n = parseInt(String(k).slice(prefix.length), 10)
    if (n > max) max = n
  }
  return prefix + String(max + 1).padStart(4, '0')
}
