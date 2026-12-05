import { store } from './store'
import { supabase } from './supabase'
import { ensureSession } from './auth'
import { currentEntries, rowToEntry } from './timer'
import { refreshGCalToken } from './gcal-auth'
import { scheduleMeetingNotifications, cancelMeetingNotifications } from './meeting-notifications'
import type { TimeEntry } from '../types/index'
import { addDays, localDateStr } from '../shared/dates'
import { meetingSortOrder, nextSortOrder } from '../shared/entries'

/** Calendar is re-checked at most this often (also on window show). */
export const GCAL_SYNC_INTERVAL_MS = 60 * 60 * 1000
const DELETED_EVENT_DAYS_KEEP = 14

interface GCalEvent {
  id?: string
  summary?: string
  start: { dateTime?: string; date?: string }
  end: { dateTime?: string; date?: string }
  attendees?: { self?: boolean; responseStatus?: string }[]
  hangoutLink?: string
  conferenceData?: { entryPoints?: { entryPointType?: string; uri?: string }[] }
}

/** All-day, declined by me, or shorter than 5 minutes. */
function shouldSkip(event: GCalEvent): boolean {
  if (!event.start.dateTime) return true
  if (event.attendees?.find(a => a.self)?.responseStatus === 'declined') return true
  const ms = new Date(event.end.dateTime ?? '').getTime() - new Date(event.start.dateTime).getTime()
  return ms < 5 * 60 * 1000
}

function nextWeekday(from: Date): Date {
  const d = addDays(from, 1)
  while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1)
  return d
}

/** Not worked on yet: safe to delete when the calendar event disappears. */
function isUntouched(e: TimeEntry): boolean {
  return (e.ms ?? 0) === 0 && !e.jiraSent && !e.jiraKey && !e.jiraDesc
}

/** Remember deleted meetings so the hourly sync does not re-import them. */
export function recordDeletedGcalEvent(gcalEventId: string): void {
  const oldest = localDateStr(addDays(new Date(), -DELETED_EVENT_DAYS_KEEP))
  const list = (store.get('deletedGcalEventIds') ?? []).filter(d => d.date >= oldest && d.id !== gcalEventId)
  store.set('deletedGcalEventIds', [...list, { id: gcalEventId, date: localDateStr() }])
}

function replaceInCache(entry: TimeEntry): void {
  const idx = currentEntries.findIndex(e => e.id === entry.id)
  if (idx > -1) currentEntries[idx] = entry
  else currentEntries.push(entry)
}

function removeFromCache(id: number): void {
  const idx = currentEntries.findIndex(e => e.id === id)
  if (idx > -1) currentEntries.splice(idx, 1)
}

/** Existing rows that may correspond to this day's events (read from Supabase, not the cache, which may be empty). */
async function loadExisting(userId: string, startMs: number, endMs: number, eventIds: string[]): Promise<TimeEntry[]> {
  const inWindow = await supabase.from('time_entries').select('*').eq('user_id', userId).gte('ts', startMs).lt('ts', endMs)
  if (inWindow.error) throw inWindow.error
  const byEvent = eventIds.length
    ? await supabase.from('time_entries').select('*').eq('user_id', userId).in('gcal_event_id', eventIds)
    : { data: [], error: null }
  if (byEvent.error) throw byEvent.error
  const map = new Map<number, TimeEntry>()
  for (const row of [...(inWindow.data ?? []), ...(byEvent.data ?? [])]) {
    const e = rowToEntry(row as Record<string, unknown>)
    map.set(e.id, e)
  }
  return [...map.values()]
}

/**
 * Syncs one day of the calendar into `tab`:
 * imports new meetings, updates moved/renamed ones, deletes untouched ones that were cancelled.
 * Returns true if anything changed.
 */
async function syncDay(token: string, userId: string, day: Date, tab: 'today' | 'tomorrow'): Promise<boolean> {
  const startMs = new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime()
  const endMs = addDays(day, 1).getTime()
  const dateStr = localDateStr(day)

  const url = new URL('https://www.googleapis.com/calendar/v3/calendars/primary/events')
  url.searchParams.set('timeMin', new Date(startMs).toISOString())
  url.searchParams.set('timeMax', new Date(endMs).toISOString())
  url.searchParams.set('singleEvents', 'true')
  url.searchParams.set('orderBy', 'startTime')
  url.searchParams.set('maxResults', '100')

  const res = await fetch(url.toString(), { headers: { Authorization: `Bearer ${token}` } })
  if (!res.ok) { console.error('[gcal] fetch events failed:', res.status); return false }
  const events = ((await res.json()) as { items?: GCalEvent[] }).items ?? []
  const valid = events.filter(ev => ev.id && !shouldSkip(ev))
  const validById = new Map(valid.map(ev => [ev.id!, ev]))

  const existing = await loadExisting(userId, startMs, endMs, valid.map(ev => ev.id!))
  const deletedNames = new Set((store.get('deletedEntryNames') ?? []).filter(e => e.date === dateStr).map(e => e.name))
  const deletedEventIds = new Set((store.get('deletedGcalEventIds') ?? []).map(d => d.id))
  let changed = false
  let created = 0

  // 1. Existing meetings of this day: update if moved/renamed, delete if cancelled and untouched
  for (const entry of existing) {
    if (!entry.gcalEventId || entry.ts < startMs || entry.ts >= endMs) continue
    const ev = validById.get(entry.gcalEventId)
    if (!ev) {
      if (!isUntouched(entry)) continue
      const { error } = await supabase.from('time_entries').delete().eq('id', entry.id).eq('user_id', userId)
      if (error) { console.error('[gcal] delete cancelled meeting failed:', error.message); continue }
      cancelMeetingNotifications(entry.gcalEventId)
      removeFromCache(entry.id)
      changed = true
      continue
    }
    const ts = new Date(ev.start.dateTime!).getTime()
    const gcalEndTime = new Date(ev.end.dateTime!).getTime()
    const meetLink = ev.hangoutLink ?? ev.conferenceData?.entryPoints?.find(p => p.entryPointType === 'video')?.uri
    // A meeting linked to Jira took the issue's name: keep it
    const name = entry.jiraKey ? entry.name : (ev.summary ?? 'Calendar event')
    if (ts === entry.ts && gcalEndTime === entry.gcalEndTime && name === entry.name && (meetLink ?? undefined) === entry.gcalMeetLink) continue
    const updatedAt = new Date().toISOString()
    const { error } = await supabase.from('time_entries')
      .update({ ts, gcal_end_time: gcalEndTime, name, gcal_meet_link: meetLink ?? null, updated_at: updatedAt })
      .eq('id', entry.id).eq('user_id', userId)
    if (error) { console.error('[gcal] update meeting failed:', error.message); continue }
    const updated: TimeEntry = { ...(currentEntries.find(e => e.id === entry.id) ?? entry), ts, gcalEndTime, name, gcalMeetLink: meetLink, updatedAt }
    replaceInCache(updated)
    cancelMeetingNotifications(entry.gcalEventId)
    if (tab === 'today') scheduleMeetingNotifications([updated])
    changed = true
  }

  // 2. New meetings, placed in time order among the tab's meetings (else at the bottom)
  const tabRows = await supabase.from('time_entries').select('id,sort_order,ts,gcal_event_id,tab,removed_from_timer').eq('user_id', userId)
  if (tabRows.error) throw tabRows.error
  const allEntries = (tabRows.data ?? []).map(row => rowToEntry(row as Record<string, unknown>))
  const tabEntries = allEntries.filter(e => (e.tab ?? 'today') === tab && !e.removedFromTimer)
  let nextOrder = nextSortOrder(allEntries)

  for (const ev of valid) {
    const gcalEventId = ev.id!
    const eventName = ev.summary ?? 'Calendar event'
    // Same event id, or any entry of this day with the same name/description (also blocks a manual task's twin)
    const isDuplicate = existing.some(e =>
      e.gcalEventId === gcalEventId ||
      (e.ts >= startMs && e.ts < endMs && (e.name === eventName || e.jiraDesc === eventName)),
    ) || currentEntries.some(e => e.gcalEventId === gcalEventId)
    if (isDuplicate || deletedEventIds.has(gcalEventId) || deletedNames.has(eventName)) continue

    const ts = new Date(ev.start.dateTime!).getTime()
    const gcalEndTime = new Date(ev.end.dateTime!).getTime()
    const meetLink = ev.hangoutLink ?? ev.conferenceData?.entryPoints?.find(p => p.entryPointType === 'video')?.uri
    const now = new Date().toISOString()
    const id = Date.now() + created
    const sortOrder = meetingSortOrder(tabEntries, ts, nextOrder)
    const { error } = await supabase.from('time_entries').insert({
      id, user_id: userId, name: eventName, ms: 0, ts, updated_at: now, sort_order: sortOrder,
      jira_sent: false, untracked: false, carried_over: false, removed_from_timer: false, deleted_from_bulk: false,
      gcal_event_id: gcalEventId, gcal_end_time: gcalEndTime, gcal_meet_link: meetLink ?? null, is_meeting: true, tab,
    })
    if (error) { console.error('[gcal] insert failed:', error.message); continue }
    created++
    const entry: TimeEntry = {
      id, name: eventName, ms: 0, ts, updatedAt: now, jiraSent: false, untracked: false, carriedOver: false,
      removedFromTimer: false, deletedFromBulk: false, gcalEventId, gcalEndTime, gcalMeetLink: meetLink, isMeeting: true, tab,
      sortOrder,
    }
    tabEntries.push(entry)
    if (sortOrder >= nextOrder) nextOrder = sortOrder + 1000
    replaceInCache(entry)
    if (tab === 'today') scheduleMeetingNotifications([entry])
    changed = true
  }

  return changed
}

/**
 * Imports today's meetings into Today and the next weekday's into Tomorrow.
 * Runs at most once per GCAL_SYNC_INTERVAL_MS (or when the day changed), unless `force`.
 * Returns true if entries changed (renderer should reload).
 */
let inFlight: Promise<boolean> | null = null

export async function syncGoogleCalendar(opts: { force?: boolean } = {}): Promise<boolean> {
  // One sync at a time: parallel syncs would both import the same new meetings
  while (inFlight) await inFlight.catch(() => false)
  inFlight = doSync(opts)
  try { return await inFlight } finally { inFlight = null }
}

async function doSync(opts: { force?: boolean }): Promise<boolean> {
  const settings = store.get('settings')
  if (!settings?.gcalRefreshToken) return false

  const now = new Date()
  const todayStr = localDateStr(now)
  const lastAt = store.get('gcalLastSyncAt') ?? 0
  const sameDay = settings.gcalLastSyncDate === todayStr
  if (!opts.force && sameDay && Date.now() - lastAt < GCAL_SYNC_INTERVAL_MS) return false

  const token = await refreshGCalToken()
  if (!token) { console.error('[gcal] token refresh failed, cannot sync'); return false }

  await ensureSession()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user?.id) return false

  try {
    const changedToday = await syncDay(token, user.id, now, 'today')
    const changedTomorrow = await syncDay(token, user.id, nextWeekday(now), 'tomorrow')

    store.set('gcalLastSyncAt', Date.now())
    const updatedSettings = { ...store.get('settings')!, gcalLastSyncDate: todayStr }
    store.set('settings', updatedSettings)
    if (!sameDay) {
      await supabase.from('user_settings').upsert({
        user_id: user.id,
        settings: updatedSettings,
        client_colors: updatedSettings.clientColors ? JSON.stringify(updatedSettings.clientColors) : null,
        theme: updatedSettings.theme ?? 'dark',
      }, { onConflict: 'user_id' })
    }
    return changedToday || changedTomorrow
  } catch (err) {
    console.error('[gcal] syncGoogleCalendar error:', err)
    return false
  }
}
