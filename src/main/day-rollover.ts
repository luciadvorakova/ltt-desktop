import type { BrowserWindow } from 'electron'
import { store } from './store'
import { supabase } from './supabase'
import { ensureSession } from './auth'
import { currentEntries, rowToEntry } from './timer'
import { syncGoogleCalendar } from './gcal'
import { clearDismissed } from './notification-window'
import { scheduleMeetingNotifications } from './meeting-notifications'
import type { TimeEntry } from '../types/index'
import { localDateStr } from '../shared/dates'

const CHECK_EVERY_MS = 60_000
let running = false

/** Not worked on yet: safe to drop and re-import from the calendar. */
function isUntouched(e: TimeEntry): boolean {
  return (e.ms ?? 0) === 0 && !e.jiraSent && !e.jiraKey
}

/**
 * New day: Tomorrow → Today.
 * - untouched Tomorrow meetings are deleted (the sync re-imports them only if they still exist),
 * - worked Tomorrow meetings and all manual Tomorrow tasks move to Today,
 * - then the calendar is synced for the new day.
 * Reads Tomorrow entries from Supabase, so it works even before the renderer loaded anything.
 * Returns false if it could not run (no session / error), so it is retried.
 */
async function runDayRollover(getWindow: () => BrowserWindow | undefined): Promise<boolean> {
  if (!store.get('session')) return false
  await ensureSession()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user?.id) return false

  const { data, error } = await supabase.from('time_entries').select('*').eq('user_id', user.id).eq('tab', 'tomorrow')
  if (error) { console.error('[rollover] load tomorrow entries failed:', error.message); return false }
  const tomorrow = (data ?? []).map(row => rowToEntry(row as Record<string, unknown>))
  const drop = tomorrow.filter(e => !!e.gcalEventId && isUntouched(e))
  const move = tomorrow.filter(e => !drop.includes(e))

  if (drop.length) {
    const { error: delError } = await supabase.from('time_entries').delete().in('id', drop.map(e => e.id))
    if (delError) { console.error('[rollover] delete failed:', delError.message); return false }
    for (const e of drop) {
      const idx = currentEntries.findIndex(x => x.id === e.id)
      if (idx > -1) currentEntries.splice(idx, 1)
    }
  }
  if (move.length) {
    const { error: updError } = await supabase.from('time_entries').update({ tab: 'today' }).in('id', move.map(e => e.id))
    if (updError) { console.error('[rollover] move failed:', updError.message); return false }
    for (const e of move) {
      const idx = currentEntries.findIndex(x => x.id === e.id)
      if (idx > -1) currentEntries[idx] = { ...currentEntries[idx], tab: 'today' }
    }
    scheduleMeetingNotifications(move.filter(e => !!e.gcalEventId).map(e => ({ ...e, tab: 'today' as const })))
  }

  clearDismissed()
  await syncGoogleCalendar({ force: true })
  getWindow()?.webContents.send('reload-entries')
  return true
}

async function checkRollover(getWindow: () => BrowserWindow | undefined): Promise<void> {
  if (running) return
  const today = localDateStr()
  const last = store.get('lastRolloverDate')
  if (last === today) return
  if (last === null) { store.set('lastRolloverDate', today); return } // first run after install: nothing to roll over
  running = true
  try {
    if (await runDayRollover(getWindow)) store.set('lastRolloverDate', today)
  } catch (err) {
    console.error('[rollover] error:', err)
  } finally {
    running = false
  }
}

/** Checks every minute (and on demand, e.g. after wake) whether the local date changed since the last rollover. */
export function startDayRollover(getWindow: () => BrowserWindow | undefined): () => void {
  const check = () => { void checkRollover(getWindow) }
  setInterval(check, CHECK_EVERY_MS)
  check()
  return check
}
