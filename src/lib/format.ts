export const pad = (n: number) => String(n).padStart(2, '0')

export function nowLocalInput(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function guessShift(d = new Date()) {
  const h = d.getHours()
  if (h >= 8 && h < 16) return 'A'
  if (h >= 16) return 'B'
  return 'C'
}

export function fmtDateTime(s: string) {
  if (!s) return '-'
  const d = new Date(s)
  if (isNaN(d.getTime())) return s
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function fmtDate(s: string | number) {
  if (!s) return '-'
  const d = new Date(s)
  if (isNaN(d.getTime())) return String(s)
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`
}

export function statusClass(s: string) {
  return (
    { Open: 'st-open', 'In Progress': 'st-progress', 'Waiting Verify': 'st-verify', Closed: 'st-closed' } as Record<string, string>
  )[s] ?? ''
}
