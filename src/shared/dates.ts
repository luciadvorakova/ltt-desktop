// Local-date helpers. Always local calendar dates (never toISOString().slice(0,10)).

export function localDateStr(d: Date = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function dateStrFromTs(ts: number): string {
  return localDateStr(new Date(ts))
}

/** Parses 'YYYY-MM-DD' as a local date at 00:00. */
export function parseDateStr(s: string): Date {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function addDays(d: Date, days: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days)
}

/** Standup "yesterday": Monday → Friday, any other day → the day before. */
export function previousWorkingDay(today: Date = new Date()): string {
  return localDateStr(addDays(today, today.getDay() === 1 ? -3 : -1))
}

/** The day an entry's time belongs to: the day it was last tracked, else the day it was created. */
export function entryWorkDate(entry: { lastTrackedDate?: string; ts: number }): string {
  return entry.lastTrackedDate ?? dateStrFromTs(entry.ts)
}

/** Jira worklog `started`: noon (local) of the day the time was last tracked, else creation time. */
export function worklogStarted(entry: { lastTrackedDate?: string; ts: number }): string {
  if (entry.lastTrackedDate) {
    const d = parseDateStr(entry.lastTrackedDate)
    d.setHours(12, 0, 0, 0)
    return d.toISOString()
  }
  return new Date(entry.ts).toISOString()
}
