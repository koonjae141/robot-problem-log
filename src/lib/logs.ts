import { db, getSetting, REPORTER_DEFAULT, type ProblemLog, type Status } from './db'

/** Change a log's status with history. Returns 'edit' when closing needs fields filled first. */
export async function changeStatus(log: ProblemLog, s: Status): Promise<'ok' | 'edit' | 'same'> {
  if (log.status === s) return 'same'
  if (s === 'Closed' && (!log.rootCause.trim() || !log.correctiveAction.trim() || !log.evaluation)) return 'edit'
  const now = Date.now()
  const by = String(await getSetting('userName', '')) || REPORTER_DEFAULT
  const close = s === 'Closed'
  await db.logs.update(log.id, {
    status: s,
    updatedAt: now,
    closedAt: close ? log.closedAt ?? now : null,
    completedDate: close && !log.completedDate ? new Date(now - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10) : log.completedDate,
    history: [...log.history, { at: now, by, text: `สถานะ ${log.status} → ${s}` }],
  })
  return 'ok'
}
