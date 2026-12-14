import { db, getSetting, nextLogNo, setSetting, uid, type Machine, type ProblemLog, type Severity, type Status } from './db'
import { nowLocalInput, pad } from './format'

type Cell = string | number | Date | null
type Row = Cell[]

export interface ImportPlan {
  logs: ProblemLog[]
  updates: ProblemLog[]
  skipped: number
  newMachines: Machine[]
  newParts: { model: string; material: string }[]
  newPrograms: { model: string; main: string; sub: string; description: string }[]
  sheetsUsed: string[]
  warnings: string[]
}

// header text (lower-case, no spaces) → field. Covers the old .xlsm, this app's export, and Thai labels.
const ALIASES: Record<string, string[]> = {
  logNo: ['logno', 'logno.', 'เลขที่', 'lognumber'],
  date: ['date', 'วันที่', 'วันเวลาที่พบ', 'founddate'],
  shift: ['shift', 'กะ'],
  machine: ['machineline', 'machine', 'line', 'เครื่องจักร', 'เครื่อง'],
  model: ['modelname', 'model', 'รุ่น'],
  material: ['material', 'วัสดุ'],
  main: ['mainprogram', 'mainprog', 'mainprog.', 'main'],
  sub: ['subprogram', 'subprog', 'subprog.', 'sub'],
  category: ['category', 'หมวดปัญหา', 'หมวด'],
  severity: ['severity', 'ความรุนแรง'],
  downtime: ['downtime(min)', 'downtime', 'downtime(นาที)'],
  alarm: ['alarmcode', 'alarm'],
  issue: ['issuefound', 'issue', 'อาการที่พบ', 'อาการ', 'problem'],
  root: ['rootcause', 'สาเหตุ'],
  corrective: ['correctiveaction', 'corrective', 'วิธีแก้'],
  assignee: ['assignedto', 'assignee', 'ผู้รับผิดชอบ'],
  due: ['duedate', 'กำหนดเสร็จ'],
  completed: ['completiondate', 'completeddate', 'วันที่เสร็จ'],
  preventive: ['preventiveaction', 'preventive'],
  status: ['status', 'สถานะ'],
  evaluation: ['evaluation', 'eva', 'evaluation/eva', 'ผลประเมิน'],
  reporter: ['reporter', 'ผู้บันทึก'],
}
// old 1_Problem_Log columns A..M when no header row is found
const OLD_ORDER = ['date', 'machine', 'model', 'material', 'main', 'sub', 'issue', 'root', 'corrective', 'assignee', 'completed', 'preventive', 'evaluation']

const norm = (v: Cell) => String(v ?? '').toLowerCase().replace(/[\s_]/g, '')
const str = (v: Cell) => (v instanceof Date ? v.toISOString() : String(v ?? '')).trim()

function findHeader(rows: Row[]): { idx: number; map: Map<string, number> } | null {
  for (let i = 0; i < Math.min(rows.length, 12); i++) {
    const map = new Map<string, number>()
    rows[i].forEach((c, col) => {
      const n = norm(c)
      if (!n) return
      for (const [field, names] of Object.entries(ALIASES)) if (!map.has(field) && names.includes(n)) map.set(field, col)
    })
    if (map.has('model') && (map.has('issue') || map.has('date'))) return { idx: i, map }
  }
  return null
}

/** Excel dates arrive as Date, serial numbers, or text like 14/12/2026 08:20 (day first). */
function toLocalDateTime(v: Cell): string {
  if (v == null || v === '') return ''
  let d: Date | null = null
  if (v instanceof Date) d = new Date(v.getUTCFullYear(), v.getUTCMonth(), v.getUTCDate(), v.getUTCHours(), v.getUTCMinutes())
  else if (typeof v === 'number' && v > 20000 && v < 80000) {
    const ms = Math.round((v - 25569) * 864e5)
    const u = new Date(ms)
    d = new Date(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate(), u.getUTCHours(), u.getUTCMinutes())
  } else {
    const s = String(v).trim()
    const m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})(?:[ T]+(\d{1,2}):(\d{2}))?/)
    if (m) {
      let y = Number(m[3])
      if (y < 100) y += 2000
      if (y > 2400) y -= 543 // Buddhist year
      d = new Date(y, Number(m[2]) - 1, Number(m[1]), Number(m[4] ?? 0), Number(m[5] ?? 0))
    } else {
      const t = Date.parse(s)
      if (!isNaN(t)) d = new Date(t)
    }
  }
  if (!d || isNaN(d.getTime())) return ''
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

const SEV: Severity[] = ['Low', 'Medium', 'High', 'Line Stop']
const STAT: Status[] = ['Open', 'In Progress', 'Waiting Verify', 'Closed']

async function readWorkbook(file: File): Promise<Map<string, Row[]>> {
  // browser build of exceljs (reads .xlsx and .xlsm; macros are ignored)
  const mod = (await import('exceljs/dist/exceljs.min.js')) as unknown as { default?: unknown; Workbook?: unknown }
  const ExcelJS = (mod.default ?? mod) as { Workbook: new () => { xlsx: { load(b: ArrayBuffer): Promise<void> }; worksheets: { name: string; eachRow(o: { includeEmpty: boolean }, cb: (r: { values: unknown[] }, n: number) => void): void }[] } }
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(await file.arrayBuffer())
  const out = new Map<string, Row[]>()
  for (const ws of wb.worksheets) {
    const rows: Row[] = []
    ws.eachRow({ includeEmpty: true }, (r, n) => {
      const vals = (r.values as unknown[]).slice(1).map((v): Cell => {
        if (v == null) return null
        if (v instanceof Date || typeof v === 'number' || typeof v === 'string') return v
        if (typeof v === 'boolean') return String(v)
        const o = v as { result?: unknown; text?: unknown; richText?: { text: string }[] }
        if (o.richText) return o.richText.map((t) => t.text).join('')
        if (o.result !== undefined) return o.result as Cell
        if (o.text !== undefined) return String(o.text)
        return String(v)
      })
      rows[n - 1] = vals
    })
    out.set(ws.name, Array.from(rows, (r) => r ?? []))
  }
  return out
}

export async function planImport(file: File): Promise<ImportPlan> {
  const sheets = await readWorkbook(file)
  const plan: ImportPlan = { logs: [], updates: [], skipped: 0, newMachines: [], newParts: [], newPrograms: [], sheetsUsed: [], warnings: [] }

  const machines = await db.machines.toArray()
  const parts = await db.parts.toArray()
  const programs = await db.programs.toArray()
  const existingLogs = await db.logs.toArray()
  const byNo = new Map(existingLogs.map((l) => [l.logNo, l]))
  const sig = (l: { foundAt: string; machineId: string; model: string; symptom: string }) => `${l.foundAt.slice(0, 16)}|${l.machineId}|${l.model}|${l.symptom.trim().toLowerCase()}`
  const sigs = new Set(existingLogs.map(sig))

  const partMat = new Map(parts.map((p) => [p.model, p.material]))
  const addPart = (model: string, material: string) => {
    if (!model || partMat.has(model)) return
    partMat.set(model, material)
    plan.newParts.push({ model, material })
  }
  const progKey = new Set(programs.map((p) => `${p.model}|${p.main}|${p.sub}`))
  const addProg = (model: string, main: string, sub: string, description = '') => {
    if (!model || !main || !sub) return
    const k = `${model}|${main}|${sub}`
    if (progKey.has(k)) return
    progKey.add(k)
    plan.newPrograms.push({ model, main, sub, description })
  }
  const machineId = (code: string): string => {
    const c = code.trim() || 'ไม่ระบุ'
    const found = [...machines, ...plan.newMachines].find((m) => m.code.toLowerCase() === c.toLowerCase())
    if (found) return found.id
    const now = Date.now()
    const m: Machine = { id: `m-${c.replace(/\s+/g, '-')}`, code: c, name: `Robot cell ${c}`, line: c, brand: '', robotModel: '', location: '', models: [], active: true, note: 'สร้างจากการนำเข้า Excel', createdAt: now, updatedAt: now }
    plan.newMachines.push(m)
    return m.id
  }

  for (const [name, rows] of sheets) {
    const n = norm(name)
    if (n.includes('part')) {
      const h = rows.findIndex((r) => r.some((c) => ['modelname', 'model'].includes(norm(c))))
      if (h < 0) continue
      const mc = rows[h].findIndex((c) => ['modelname', 'model'].includes(norm(c)))
      const tc = rows[h].findIndex((c) => norm(c) === 'material')
      for (const r of rows.slice(h + 1)) addPart(str(r[mc]), tc >= 0 ? str(r[tc]) : '')
      plan.sheetsUsed.push(name)
    } else if (n.includes('program')) {
      const h = rows.findIndex((r) => r.some((c) => norm(c).startsWith('main')))
      if (h < 0) continue
      const col = (pred: (s: string) => boolean) => rows[h].findIndex((c) => pred(norm(c)))
      const mc = col((s) => s === 'model' || s === 'modelname')
      const ma = col((s) => s.startsWith('main'))
      const su = col((s) => s.startsWith('sub'))
      const de = col((s) => s.startsWith('desc') || s.includes('sequence'))
      for (const r of rows.slice(h + 1)) addProg(str(r[mc]), str(r[ma]), str(r[su]), de >= 0 ? str(r[de]) : '')
      plan.sheetsUsed.push(name)
    }
  }

  const logSheet = [...sheets.keys()].find((k) => norm(k).includes('problemlog')) ?? [...sheets.keys()].find((k) => findHeader(sheets.get(k)!))
  if (!logSheet) {
    plan.warnings.push('ไม่พบชีตบันทึกปัญหา (เช่น 1_Problem_Log)')
    return plan
  }
  plan.sheetsUsed.unshift(logSheet)
  const rows = sheets.get(logSheet)!
  const header = findHeader(rows)
  let map: Map<string, number>
  let start: number
  if (header) {
    map = header.map
    start = header.idx + 1
  } else {
    map = new Map(OLD_ORDER.map((f, i) => [f, i]))
    start = rows.findIndex((r) => toLocalDateTime(r[0] ?? null) !== '')
    if (start < 0) start = rows.length
    plan.warnings.push('ไม่พบแถวหัวตาราง ใช้ลำดับคอลัมน์ A–M ของไฟล์ Excel เดิม')
  }
  const get = (r: Row, f: string) => (map.has(f) ? r[map.get(f)!] ?? null : null)
  const categories = await getSetting<string[]>('categories', [])
  const cats = new Set(categories)
  const newCats: string[] = []

  const now = Date.now()
  let i = 0
  for (const r of rows.slice(start)) {
    const issue = str(get(r, 'issue'))
    const model = str(get(r, 'model'))
    if (!issue && !model) continue
    i++
    const foundAt = toLocalDateTime(get(r, 'date')) || nowLocalInput()
    const mId = machineId(str(get(r, 'machine')))
    const material = str(get(r, 'material')) || partMat.get(model) || ''
    addPart(model, material)
    const main = str(get(r, 'main'))
    const sub = str(get(r, 'sub'))
    addProg(model, main, sub)
    const ev = str(get(r, 'evaluation')).toUpperCase()
    const evaluation = ev === 'OK' ? 'OK' : ev === 'NG' ? 'NG' : ''
    const st = str(get(r, 'status'))
    const status: Status = STAT.find((s) => s.toLowerCase() === st.toLowerCase()) ?? (evaluation === 'OK' ? 'Closed' : 'Open')
    const sv = str(get(r, 'severity'))
    const category = str(get(r, 'category')) || 'Gripping'
    if (!cats.has(category)) {
      cats.add(category)
      newCats.push(category)
    }
    const completed = toLocalDateTime(get(r, 'completed')).slice(0, 10)
    const dt = get(r, 'downtime')
    const log: ProblemLog = {
      id: uid(),
      logNo: str(get(r, 'logNo')),
      foundAt,
      shift: str(get(r, 'shift')) || '',
      machineId: mId,
      model,
      material,
      mainProgram: main,
      subProgram: sub,
      category,
      severity: SEV.find((s) => s.toLowerCase() === sv.toLowerCase()) ?? 'Medium',
      downtimeMin: dt === null || dt === '' || isNaN(Number(dt)) ? null : Number(dt),
      alarmCode: str(get(r, 'alarm')),
      symptom: issue,
      rootCause: str(get(r, 'root')),
      correctiveAction: str(get(r, 'corrective')),
      preventiveAction: str(get(r, 'preventive')),
      assignee: str(get(r, 'assignee')),
      dueDate: toLocalDateTime(get(r, 'due')).slice(0, 10),
      completedDate: completed,
      status,
      evaluation,
      reporter: str(get(r, 'reporter')),
      createdAt: now + i,
      updatedAt: now + i,
      closedAt: status === 'Closed' ? (completed ? new Date(completed + 'T12:00').getTime() : now) : null,
      history: [{ at: now, by: 'Excel import', text: `นำเข้าจาก ${file.name} (${logSheet})` }],
    }
    const same = log.logNo ? byNo.get(log.logNo) : undefined
    if (same) {
      plan.skipped++ // already in the app (e.g. a file exported from here)
      continue
    }
    if (sigs.has(sig(log))) {
      plan.skipped++
      continue
    }
    sigs.add(sig(log))
    plan.logs.push(log)
  }
  if (newCats.length) (plan as ImportPlan & { newCats?: string[] }).newCats = newCats
  return plan
}

export async function applyImport(plan: ImportPlan) {
  const extraCats = (plan as ImportPlan & { newCats?: string[] }).newCats ?? []
  for (const m of plan.newMachines) await db.machines.put(m)
  for (const p of plan.newParts) await db.parts.add({ id: uid(), ...p })
  for (const p of plan.newPrograms) await db.programs.add({ id: uid(), ...p })
  // link machines to the models they ran in the file
  const ms = await db.machines.toArray()
  for (const m of ms) {
    const used = new Set([...plan.logs, ...plan.updates].filter((l) => l.machineId === m.id && l.model).map((l) => l.model))
    const add = [...used].filter((x) => !m.models.includes(x))
    if (add.length && m.models.length) await db.machines.update(m.id, { models: [...m.models, ...add] })
  }
  // logs without a Log No. get one from the month they happened
  const sorted = [...plan.logs].sort((a, b) => a.foundAt.localeCompare(b.foundAt))
  for (const l of sorted) {
    if (!l.logNo || (await db.logs.where('logNo').equals(l.logNo).count())) l.logNo = await nextLogNo(new Date(l.foundAt))
    await db.logs.add(l)
  }
  for (const l of plan.updates) {
    const cur = await db.logs.get(l.id)
    if (cur) await db.logs.update(l.id, { ...l, history: l.history })
  }
  if (extraCats.length) await setSetting('categories', [...(await getSetting<string[]>('categories', [])), ...extraCats])
}
