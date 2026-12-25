import { db, type Machine, type Part, type Photo, type Plan, type ProblemLog, type Program, type Setting, type Spare, type Trial } from './db'
import { blobToDataURL, dataURLToBlob } from './image'
import { fmtDate, fmtDateTime } from './format'

function download(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}

const stamp = () => {
  const d = new Date()
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`
}

/** Excel file (.xlsx) that opens in Excel 2013. Same columns as the old 1_Problem_Log sheet plus the new fields. */
export async function exportExcel() {
  const XLSX = await import('xlsx')
  const [logs, machines, parts, programs, photos] = await Promise.all([
    db.logs.orderBy('foundAt').reverse().toArray(),
    db.machines.toArray(),
    db.parts.toArray(),
    db.programs.toArray(),
    db.photos.orderBy('ownerId').keys(),
  ])
  const mName = new Map(machines.map((m) => [m.id, m.code]))
  const photoCount = new Map<string, number>()
  for (const k of photos) photoCount.set(String(k), (photoCount.get(String(k)) ?? 0) + 1)

  const logRows = logs.map((l) => ({
    'Log No.': l.logNo,
    Date: fmtDateTime(l.foundAt),
    Shift: l.shift,
    'Machine Line': mName.get(l.machineId) ?? '',
    'Model Name': l.model,
    Material: l.material,
    'Main Program': l.mainProgram,
    'Sub Program': l.subProgram,
    Category: l.category,
    Severity: l.severity,
    'Downtime (min)': l.downtimeMin ?? '',
    'Alarm Code': l.alarmCode,
    'Issue Found': l.symptom,
    'Root Cause': l.rootCause,
    'Corrective Action': l.correctiveAction,
    'Assigned To': l.assignee,
    'Due Date': l.dueDate ? fmtDate(l.dueDate) : '',
    'Completion Date': l.completedDate ? fmtDate(l.completedDate) : '',
    'Preventive Action': l.preventiveAction,
    Status: l.status,
    Evaluation: l.evaluation,
    Photos: photoCount.get(l.id) ?? 0,
    Reporter: l.reporter,
  }))
  const wb = XLSX.utils.book_new()
  const ws = XLSX.utils.json_to_sheet(logRows)
  ws['!cols'] = Object.keys(logRows[0] ?? { a: 1 }).map((k) => ({ wch: Math.max(10, Math.min(40, k.length + 4)) }))
  if (logRows.length) ws['!autofilter'] = { ref: ws['!ref']! }
  XLSX.utils.book_append_sheet(wb, ws, 'Problem_Log')
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(
      machines.map((m) => ({ Code: m.code, Name: m.name, Line: m.line, Brand: m.brand, Model: m.robotModel, Location: m.location, Parts: m.models.join(', '), Active: m.active ? 'Yes' : 'No' })),
    ),
    'Machine_Master',
  )
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(parts.map((p) => ({ 'Model Name': p.model, Material: p.material }))), 'Part_Master')
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(programs.map((p) => ({ Model: p.model, 'Main Prog': p.main, 'Sub Prog': p.sub, Description: p.description }))),
    'Program_Master',
  )
  const spares = await db.spares.toArray()
  if (spares.length) {
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        spares.map((x) => ({ 'Part No.': x.partNo, Name: x.name, Machine: x.machineId ? mName.get(x.machineId) ?? '' : 'Shared', Category: x.category, Maker: x.maker, Spec: x.spec, Location: x.location, Qty: x.qty, Min: x.minQty, Unit: x.unit, 'Price/Unit': x.price ?? '', Supplier: x.supplier, 'Need Order': x.qty <= x.minQty ? 'YES' : '', Note: x.note })),
      ),
      'Spare_Parts',
    )
    const mv = spares.flatMap((x) => (x.moves ?? []).map((m) => ({ Date: fmtDateTime(new Date(m.at).toISOString()), 'Part No.': x.partNo, Name: x.name, Type: m.type === 'out' ? 'OUT' : m.type === 'in' ? 'IN' : 'COUNT', Qty: m.qty, Unit: x.unit, 'Log No.': m.logNo ?? '', By: m.by, Note: m.note })))
    if (mv.length) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(mv), 'Spare_Moves')
  }
  const trials = await db.trials.orderBy('createdAt').toArray()
  if (trials.length) {
    const ms = new Map((await db.machines.toArray()).map((m) => [m.id, m.code]))
    const logNo = new Map((await db.logs.toArray()).map((l) => [l.id, l.logNo]))
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        trials.flatMap((t) =>
          (t.items.length ? t.items : [{ text: '', result: '', note: '' }]).map((it, i) => ({
            'Trial No.': t.trialNo, Title: t.title, Machine: ms.get(t.machineId) ?? '', Model: t.model, Program: t.program, Status: t.status, 'Overall Result': t.result,
            '#': i + 1, 'Test Item': it.text, Result: it.result, 'Item Note': it.note, Owner: t.owner, 'Plan Date': t.planDate, Due: t.due, 'Log No.': logNo.get(t.logId) ?? '', Summary: t.summary,
          })),
        ),
      ),
      'Trials',
    )
  }
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' })
  download(new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `Robot_Problem_Log_${stamp()}.xlsx`)
}

interface BackupFile {
  app: 'robot-problem-log'
  version: 1
  exportedAt: string
  machines: unknown[]
  parts: unknown[]
  programs: unknown[]
  logs: unknown[]
  settings: unknown[]
  photos: (Omit<Photo, 'blob' | 'thumb'> & { blob: string; thumb: string })[]
  plans?: unknown[]
  spares?: unknown[]
  trials?: unknown[]
}

/** Full backup (data + photos) as one .json file, to move data to another phone or tablet. */
export async function exportBackup(onProgress?: (msg: string) => void) {
  const [machines, parts, programs, logs, settings, photos] = await Promise.all([
    db.machines.toArray(),
    db.parts.toArray(),
    db.programs.toArray(),
    db.logs.toArray(),
    db.settings.toArray(),
    db.photos.toArray(),
  ])
  const plans = await db.plans.toArray()
  const spares = await db.spares.toArray()
  const trials = await db.trials.toArray()
  const outPhotos: BackupFile['photos'] = []
  for (let i = 0; i < photos.length; i++) {
    onProgress?.(`กำลังแปลงรูป ${i + 1}/${photos.length}`)
    const p = photos[i]
    outPhotos.push({ ...p, blob: await blobToDataURL(p.blob), thumb: await blobToDataURL(p.thumb) })
  }
  const data: BackupFile = {
    app: 'robot-problem-log',
    version: 1,
    exportedAt: new Date().toISOString(),
    machines,
    parts,
    programs,
    logs,
    settings,
    photos: outPhotos,
    plans,
    spares,
    trials,
  }
  download(new Blob([JSON.stringify(data)], { type: 'application/json' }), `RobotLog_Backup_${stamp()}.json`)
}

/** mode 'replace' wipes this device first; 'merge' adds/updates by id. */
export async function importBackup(file: File, mode: 'replace' | 'merge', onProgress?: (msg: string) => void) {
  const data = JSON.parse(await file.text()) as BackupFile
  if (data.app !== 'robot-problem-log') throw new Error('ไฟล์นี้ไม่ใช่ backup ของ Robot Problem Log')
  const photos: Photo[] = []
  for (let i = 0; i < data.photos.length; i++) {
    onProgress?.(`กำลังนำเข้ารูป ${i + 1}/${data.photos.length}`)
    const p = data.photos[i]
    photos.push({ ...p, blob: await dataURLToBlob(p.blob), thumb: await dataURLToBlob(p.thumb) } as Photo)
  }
  await db.transaction('rw', [db.machines, db.parts, db.programs, db.logs, db.settings, db.photos, db.plans, db.spares, db.trials], async () => {
    if (mode === 'replace') {
      await Promise.all([db.machines.clear(), db.parts.clear(), db.programs.clear(), db.logs.clear(), db.settings.clear(), db.photos.clear(), db.spares.clear(), db.trials.clear()])
      await db.machines.bulkPut(data.machines as Machine[])
      await db.parts.bulkPut(data.parts as Part[])
      await db.programs.bulkPut(data.programs as Program[])
      await db.logs.bulkPut(data.logs as ProblemLog[])
      await db.settings.bulkPut(data.settings as Setting[])
      await db.photos.bulkPut(photos)
      if (data.plans) await db.plans.bulkPut(data.plans as Plan[])
      if (data.spares) await db.spares.bulkPut(data.spares as Spare[])
      if (data.trials) await db.trials.bulkPut(data.trials as Trial[])
      return
    }
    // merge: match masters by their business key so two devices don't end up with two "AL3"
    const machineIdMap = new Map<string, string>()
    const existingMachines = await db.machines.toArray()
    for (const m of data.machines as Machine[]) {
      const same = existingMachines.find((e) => e.id === m.id) ?? existingMachines.find((e) => e.code.toLowerCase() === m.code.toLowerCase())
      if (same) {
        // keep what this device already has; only add models (and fill blanks)
        if (same.id !== m.id) machineIdMap.set(m.id, same.id)
        const fill: Partial<Machine> = { models: Array.from(new Set([...same.models, ...m.models])) }
        for (const k of ['name', 'type', 'line', 'brand', 'robotModel', 'location', 'note'] as const) if (!same[k] && m[k]) fill[k] = m[k]
        await db.machines.update(same.id, fill)
      } else await db.machines.put(m)
    }
    // shared lists (categories, lines): union, never drop what this device has
    for (const st of (data.settings ?? []) as Setting[]) {
      if (st.key !== 'categories' && st.key !== 'lines') continue
      const cur = await db.settings.get(st.key)
      const a = Array.isArray(cur?.value) ? (cur!.value as string[]) : []
      const b = Array.isArray(st.value) ? (st.value as string[]) : []
      const merged = Array.from(new Set([...a, ...b]))
      if (merged.length !== a.length) await db.settings.put({ key: st.key, value: merged })
    }
    const parts = await db.parts.toArray()
    for (const p of data.parts as Part[]) if (!parts.some((e) => e.model === p.model)) await db.parts.put(p)
    const progs = await db.programs.toArray()
    for (const p of data.programs as Program[])
      if (!progs.some((e) => e.model === p.model && e.main === p.main && e.sub === p.sub)) await db.programs.put(p)
    for (const l of data.logs as ProblemLog[]) {
      const cur = await db.logs.get(l.id)
      if (cur && cur.updatedAt >= l.updatedAt) continue
      await db.logs.put({ ...l, machineId: machineIdMap.get(l.machineId) ?? l.machineId })
    }
    for (const sp of (data.spares ?? []) as Spare[]) {
      const cur = await db.spares.get(sp.id)
      if (!cur || cur.updatedAt < sp.updatedAt) await db.spares.put({ ...sp, machineId: machineIdMap.get(sp.machineId) ?? sp.machineId })
    }
    for (const t of (data.trials ?? []) as Trial[]) {
      const cur = await db.trials.get(t.id)
      if (!cur || cur.updatedAt < t.updatedAt) await db.trials.put({ ...t, machineId: machineIdMap.get(t.machineId) ?? t.machineId })
    }
    for (const pl of (data.plans ?? []) as Plan[]) {
      const cur = await db.plans.get(pl.id)
      if (!cur || cur.updatedAt < pl.updatedAt) await db.plans.put(pl)
    }
    for (const ph of photos) {
      const ownerId = ph.ownerType === 'machine' ? machineIdMap.get(ph.ownerId) ?? ph.ownerId : ph.ownerId
      await db.photos.put({ ...ph, ownerId })
    }
  })
}
