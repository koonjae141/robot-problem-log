import Dexie, { type EntityTable } from 'dexie'

export type Status = 'Open' | 'In Progress' | 'Waiting Verify' | 'Closed'
export type Severity = 'Low' | 'Medium' | 'High' | 'Line Stop'
export type Evaluation = '' | 'OK' | 'NG'

export const STATUSES: Status[] = ['Open', 'In Progress', 'Waiting Verify', 'Closed']
export const SEVERITIES: Severity[] = ['Low', 'Medium', 'High', 'Line Stop']
export const SHIFTS = ['A', 'B', 'C']
export const DEFAULT_CATEGORIES = ['Gripping', 'Drop part', 'Teaching', 'Sensor', 'Alarm', 'อื่นๆ']

export interface Machine {
  id: string
  code: string
  name: string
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
}

export type PhotoTag = 'before' | 'after' | 'machine' | 'other'

export interface Photo {
  id: string
  ownerType: 'log' | 'machine'
  ownerId: string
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

export const db = new Dexie('robot-problem-log') as Dexie & {
  machines: EntityTable<Machine, 'id'>
  parts: EntityTable<Part, 'id'>
  programs: EntityTable<Program, 'id'>
  logs: EntityTable<ProblemLog, 'id'>
  photos: EntityTable<Photo, 'id'>
  settings: EntityTable<Setting, 'key'>
}

db.version(1).stores({
  machines: 'id, code, line',
  parts: 'id, model',
  programs: 'id, model, [model+main+sub]',
  logs: 'id, logNo, machineId, status, foundAt, createdAt, category',
  photos: 'id, [ownerType+ownerId], ownerId, ownerType',
  settings: 'key',
})

export const uid = () =>
  (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36))

db.on('populate', async (tx) => {
  const now = Date.now()
  await tx.table('machines').bulkAdd([
    { id: uid(), code: 'AL3', name: 'Robot cell AL3', line: 'AL3', brand: '', robotModel: '', location: '', models: ['L-336S-1'], active: true, note: '', createdAt: now, updatedAt: now },
    { id: uid(), code: 'ZN4', name: 'Robot cell ZN4', line: 'ZN4', brand: '', robotModel: '', location: '', models: [], active: true, note: '', createdAt: now, updatedAt: now },
  ])
  await tx.table('parts').bulkAdd([{ id: uid(), model: 'L-336S-1', material: 'Aluminium' }])
  await tx.table('programs').bulkAdd([
    { id: uid(), model: 'L-336S-1', main: '6', sub: '60', description: 'pick to jig' },
    { id: uid(), model: 'L-336S-1', main: '6', sub: '61', description: 'pick to trim' },
    { id: uid(), model: 'L-336S-1', main: '6', sub: '1101', description: 'Sequence start' },
  ])
  await tx.table('settings').bulkAdd([
    { key: 'categories', value: DEFAULT_CATEGORIES },
    { key: 'lines', value: ['AL3', 'ZN4'] },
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
