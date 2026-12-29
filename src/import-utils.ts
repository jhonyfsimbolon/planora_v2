export type Priority = 'Low' | 'Medium' | 'High' | 'Critical'
export type Status = 'To Do' | 'In Progress' | 'In Review' | 'Done'

export function validDate(value: string) {
  if (!value) return true
  let year: number, month: number, day: number
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [y, m, d] = value.split('-').map(Number)
    year = y; month = m; day = d
  } else if (/^\d{2}\/\d{2}\/\d{4}$/.test(value)) {
    const [d, m, y] = value.split('/').map(Number)
    year = y; month = m; day = d
  } else if (/^\d+$/.test(value)) {
    return !isNaN(new Date((Number(value) - 25569) * 86400 * 1000).getTime())
  } else return false
  const date = new Date(year, month - 1, day)
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
}

export function normalizeDate(value: string) {
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(value)) {
    const [day, month, year] = value.split('/')
    return `${year}-${month}-${day}`
  }
  if (/^\d{4}-/.test(value)) return value
  return new Date((Number(value) - 25569) * 86400 * 1000).toISOString().slice(0, 10)
}

export function normalizePriority(value: string): Priority {
  const normalized = value.trim().toLowerCase()
  if (/urgent|critical|p0|p1/.test(normalized)) return 'Critical'
  if (/high|p2/.test(normalized)) return 'High'
  if (/low|p4/.test(normalized)) return 'Low'
  return 'Medium'
}

export function normalizeStatus(value: string): Status {
  const normalized = value.trim().toLowerCase().replace(/[\s_-]+/g, '')
  if (normalized === 'inprogress') return 'In Progress'
  if (normalized === 'inreview') return 'In Review'
  if (normalized === 'done' || normalized === 'complete' || normalized === 'completed') return 'Done'
  return 'To Do'
}
