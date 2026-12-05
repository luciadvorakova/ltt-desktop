import type { TimeEntry } from '../types/index'
import { addDays, entryWorkDate, localDateStr } from './dates'

export type Tab = 'today' | 'tomorrow' | 'later'

export function entryTab(e: { tab?: Tab }): Tab {
  return e.tab ?? 'today'
}

// ---- Ids ----

let lastId = 0
/** Unique, increasing id based on Date.now() (two calls in the same millisecond never collide). */
export function newEntryId(now: number = Date.now()): number {
  lastId = now > lastId ? now : lastId + 1
  return lastId
}

// ---- Ordering ----

/** sortOrder for a new entry: below every entry that already has a position. */
export function nextSortOrder(entries: { sortOrder?: number }[]): number {
  const orders = entries.map(e => e.sortOrder).filter((o): o is number => typeof o === 'number')
  return orders.length > 0 ? Math.max(...orders) + 1000 : 1000
}

/** Display order of a tab: (Today only) unsent before sent, then sortOrder, then entries without a position by time (earliest first). */
export function sortTabEntries<T extends { jiraSent: boolean; sortOrder?: number; ts: number }>(list: T[], tab: Tab): T[] {
  return [...list].sort((a, b) => {
    if (tab === 'today' && a.jiraSent !== b.jiraSent) return a.jiraSent ? 1 : -1
    const aOrder = a.sortOrder ?? Infinity
    const bOrder = b.sortOrder ?? Infinity
    if (aOrder !== bOrder) return aOrder - bOrder
    return a.ts - b.ts
  })
}

/**
 * Position for a newly imported meeting: just before the first positioned meeting of the
 * tab that starts later (keeps meetings in time order), otherwise at the bottom (`nextOrder`).
 */
export function meetingSortOrder(
  tabEntries: { sortOrder?: number; ts: number; gcalEventId?: string }[],
  ts: number,
  nextOrder: number,
): number {
  const positioned = tabEntries
    .filter((e): e is typeof e & { sortOrder: number } => typeof e.sortOrder === 'number')
    .sort((a, b) => a.sortOrder - b.sortOrder)
  const idx = positioned.findIndex(e => !!e.gcalEventId && e.ts > ts)
  if (idx === -1) return nextOrder
  const after = positioned[idx].sortOrder
  const before = idx > 0 ? positioned[idx - 1].sortOrder : after - 1000
  return (before + after) / 2
}

/**
 * Moves `fromId` to the position of `toId` in the displayed list and renumbers the
 * whole list (1000, 2000, …) so every entry has a position. Returns only the entries
 * whose sortOrder changed, plus the new full order.
 */
export function reorder<T extends { id: number; sortOrder?: number }>(
  list: T[], fromId: number, toId: number,
): { order: T[]; changed: { id: number; sortOrder: number }[] } | null {
  const from = list.findIndex(e => e.id === fromId)
  const to = list.findIndex(e => e.id === toId)
  if (from === -1 || to === -1 || from === to) return null
  const next = [...list]
  const [moved] = next.splice(from, 1)
  next.splice(to, 0, moved)
  const changed: { id: number; sortOrder: number }[] = []
  const order = next.map((e, i) => {
    const sortOrder = (i + 1) * 1000
    if (e.sortOrder === sortOrder) return e
    changed.push({ id: e.id, sortOrder })
    return { ...e, sortOrder }
  })
  return { order, changed }
}

// ---- Tab filters ----

/** Entries shown on the Today tab. */
export function todayTabEntries(entries: TimeEntry[], opts: { manualTimerCleanup?: boolean; now?: Date } = {}): TimeEntry[] {
  const now = opts.now ?? new Date()
  const todayStr = localDateStr(now)
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  return entries.filter(e => {
    if (e.removedFromTimer) return false
    if (entryTab(e) !== 'today') return false
    if (!e.jiraSent || opts.manualTimerCleanup) return true
    if (e.lastTrackedDate) return e.lastTrackedDate === todayStr
    return e.ts >= todayStart
  })
}

/** Days shown in bulk Send to Jira: today and the 6 days before. */
export const BULK_SEND_DAYS = 7

/** Unsent Jira entries with time, tracked within the last BULK_SEND_DAYS days. */
export function bulkSendEligible(entries: TimeEntry[], now: Date = new Date()): TimeEntry[] {
  const oldest = localDateStr(addDays(now, -(BULK_SEND_DAYS - 1)))
  return entries.filter(e => !!e.jiraKey && e.ms > 0 && !e.jiraSent && entryWorkDate(e) >= oldest)
}

/** Standup "I accomplished": tracked on `prevDate` (also when tracking continued later), at least 1 s. */
export function standupAccomplished(entries: TimeEntry[], prevDate: string, trackedDays: Record<string, string[]>): TimeEntry[] {
  return entries.filter(e => {
    if (e.ms < 1000 || e.removedFromTimer) return false
    return e.lastTrackedDate === prevDate || (trackedDays[String(e.id)] ?? []).includes(prevDate)
  })
}

/** Groups entries with real time by the day their time belongs to, newest day first. */
export function groupByWorkDate(entries: TimeEntry[]): { date: string; entries: TimeEntry[] }[] {
  const map = new Map<string, TimeEntry[]>()
  for (const e of entries) {
    if (e.ms < 1000) continue
    const date = entryWorkDate(e)
    map.set(date, [...(map.get(date) ?? []), e])
  }
  return [...map.entries()]
    .sort(([a], [b]) => (a < b ? 1 : a > b ? -1 : 0))
    .map(([date, list]) => ({ date, entries: list.sort((a, b) => b.ts - a.ts) }))
}
