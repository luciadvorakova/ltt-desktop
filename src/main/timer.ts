import { store } from './store'
import { supabase } from './supabase'
import { ensureSession } from './auth'
import type { TimeEntry, TimerState } from '../types/index'
import { addDays, localDateStr } from '../shared/dates'
import { flushStep } from '../shared/timer'

let flushInterval: ReturnType<typeof setInterval> | null = null
export let currentEntries: TimeEntry[] = []

const TRACKED_DAYS_KEEP = 14

/** Remembers that `entryId` was tracked today (lastTrackedDate only keeps the last day). */
function recordTrackedDay(entryId: number): void {
  const today = localDateStr()
  const all = store.get('trackedDays') ?? {}
  if (all[String(entryId)]?.includes(today)) return
  const oldest = localDateStr(addDays(new Date(), -TRACKED_DAYS_KEEP))
  const pruned: Record<string, string[]> = {}
  for (const [id, days] of Object.entries(all)) {
    const kept = days.filter(d => d >= oldest)
    if (kept.length) pruned[id] = kept
  }
  pruned[String(entryId)] = [...(pruned[String(entryId)] ?? []), today]
  store.set('trackedDays', pruned)
}

export function getTrackedDays(): Record<string, string[]> {
  return store.get('trackedDays') ?? {}
}

// ---- DB mapping ----

export function rowToEntry(row: Record<string, unknown>): TimeEntry {
  return {
    id:               Number(row.id),
    name:             String(row.name ?? ''),
    ms:               Number(row.ms ?? 0),
    ts:               Number(row.ts ?? 0),
    updatedAt:        String(row.updated_at ?? ''),
    jiraKey:          (row.jira_key as string) ?? undefined,
    jiraSummary:      (row.jira_summary as string) ?? undefined,
    jiraDesc:         (row.jira_desc as string) ?? undefined,
    jiraSent:         Boolean(row.jira_sent),
    untracked:        Boolean(row.untracked),
    clientName:       (row.client_name as string) ?? undefined,
    sortOrder:        row.sort_order != null ? Number(row.sort_order) : undefined,
    carriedOver:      Boolean(row.carried_over),
    removedFromTimer: Boolean(row.removed_from_timer),
    deletedFromBulk:  Boolean(row.deleted_from_bulk),
    gcalEventId:      (row.gcal_event_id as string) ?? undefined,
    gcalEndTime:      row.gcal_end_time != null ? Number(row.gcal_end_time) : undefined,
    gcalMeetLink:     (row.gcal_meet_link as string) ?? undefined,
    isMeeting:        (row.is_meeting as boolean) ?? (row.gcal_event_id != null),
    tab:              (row.tab as 'today' | 'tomorrow' | 'later') ?? 'today',
    lastTrackedDate:  (row.last_tracked_date as string) ?? undefined,
  }
}

function entryToRow(entry: TimeEntry, userId: string): Record<string, unknown> {
  return {
    id:                Number(entry.id),
    user_id:           userId,
    name:              entry.name,
    ms:                Number(entry.ms) || 0,
    ts:                Number(entry.ts),
    updated_at:        entry.updatedAt || new Date().toISOString(),
    jira_key:          entry.jiraKey ?? null,
    jira_summary:      entry.jiraSummary ?? null,
    jira_desc:         entry.jiraDesc ?? '',
    jira_sent:         entry.jiraSent,
    untracked:         entry.untracked,
    client_name:       entry.clientName ?? null,
    sort_order:        entry.sortOrder ?? null,
    carried_over:      entry.carriedOver,
    removed_from_timer: entry.removedFromTimer,
    deleted_from_bulk: entry.deletedFromBulk,
    gcal_meet_link:    entry.gcalMeetLink ?? null,
    is_meeting:        entry.isMeeting ?? false,
    tab:               entry.tab ?? 'today',
    last_tracked_date: entry.lastTrackedDate ?? null,
  }
}

// ---- Entries ----

export async function loadEntries(userId: string): Promise<TimeEntry[]> {
  console.log('[TIMER] loadEntries called, userId:', userId)
  await ensureSession()
  const { data, error } = await supabase
    .from('time_entries')
    .select('*')
    .eq('user_id', userId)
    .order('ts', { ascending: false })
  console.log('[TIMER] query result:', data, 'error:', error)
  if (error) {
    console.error('[timer] loadEntries error:', error)
    return []
  }
  currentEntries = (data ?? []).map(rowToEntry)
  reconcileTimerState()
  if (store.get('timerState')?.running) ensureFlushInterval()
  return currentEntries
}

export async function saveEntry(entry: TimeEntry): Promise<void> {
  await saveEntries([entry])
}

/** Upserts several entries in one request (e.g. a reordered list). */
export async function saveEntries(list: TimeEntry[]): Promise<void> {
  if (list.length === 0 || !store.get('session')) return
  await ensureSession()
  const { data: { user } } = await supabase.auth.getUser()
  const userId = user?.id
  if (!userId) return

  const prepared = list.map(incoming => {
    let entry = incoming
    const existing = currentEntries.find(e => e.id === entry.id)
    // The timer stamps lastTrackedDate in main; renderer copies may be missing it or hold an older day.
    // Never move it backwards.
    if (existing?.lastTrackedDate && (!entry.lastTrackedDate || entry.lastTrackedDate < existing.lastTrackedDate)) {
      entry = { ...entry, lastTrackedDate: existing.lastTrackedDate }
    }
    // Same for the list position: an older copy without sortOrder must not reset it
    if (entry.sortOrder === undefined && existing?.sortOrder !== undefined) {
      entry = { ...entry, sortOrder: existing.sortOrder }
    }
    return entry
  })

  const { error } = await supabase
    .from('time_entries')
    .upsert(prepared.map(e => entryToRow(e, userId)), { onConflict: 'id' })
  if (error) {
    console.error('[timer] saveEntries error:', error.message)
    return
  }
  for (const entry of prepared) {
    const idx = currentEntries.findIndex(e => e.id === entry.id)
    if (idx > -1) currentEntries[idx] = entry
    else currentEntries.push(entry)
  }
}

// ---- Timer ----

export async function startTimer(entryId: number): Promise<void> {
  const existing = store.get('timerState')
  console.log('[START] entryId:', entryId, 'existing state:', existing)

  if (existing?.paused && existing.activeEntryId === entryId) {
    // Use the stored entry ms if available — it reflects any manual edits while paused
    const entry = currentEntries.find((e) => e.id === entryId)
    const baseMs = Math.max(existing.baseMs, entry?.ms ?? 0)
    console.log('[START] resuming paused, existing.baseMs:', existing.baseMs, 'entry.ms:', entry?.ms, 'using:', baseMs)
    store.set('timerState', {
      activeEntryId: entryId,
      startedAt: Date.now(),
      baseMs,
      running: true,
      paused: false,
    })
  } else {
    // Starting a fresh entry (or after stopTimer cleared existing state)
    const entry = currentEntries.find((e) => e.id === entryId)
    console.log('[START] currentEntries entry ms:', entry?.ms, 'id:', entryId)
    let baseMs = entry?.ms ?? 0
    if (!entry) {
      // Entry not in memory — fetch from Supabase
      await ensureSession()
      const { data } = await supabase.from('time_entries').select('ms').eq('id', entryId).single()
      baseMs = data?.ms ?? 0
    }
    console.log('[START] baseMs from currentEntries:', entry?.ms, '→ using:', baseMs)
    console.log('[START] using baseMs:', baseMs)
    store.set('timerState', {
      activeEntryId: entryId,
      startedAt: Date.now(),
      baseMs,
      running: true,
      paused: false,
    })
  }

  ensureFlushInterval()
}

/** Saves the running time every 10 s (also after an app restart with a running timer). */
function ensureFlushInterval(): void {
  if (!flushInterval) flushInterval = setInterval(() => { void flushActiveTime() }, 10_000)
}

export async function pauseTimer(): Promise<void> {
  const state = store.get('timerState')
  if (!state?.running || state.startedAt === null) return
  const elapsed = Date.now() - state.startedAt
  const newMs = state.baseMs + elapsed
  store.set('timerState', {
    ...state,
    baseMs: newMs,
    running: false,
    paused: true,
    startedAt: null,
  })
  console.log('[PAUSE] baseMs set to:', newMs)
  if (flushInterval) { clearInterval(flushInterval); flushInterval = null }
  const entry = currentEntries.find(e => e.id === state.activeEntryId)
  if (entry) {
    recordTrackedDay(entry.id)
    await saveEntry({ ...entry, ms: newMs, updatedAt: new Date().toISOString(), lastTrackedDate: localDateStr() })
  }
}

export async function stopTimer(): Promise<{ id: number; ms: number } | null> {
  console.log('[STOP] called, timerState:', store.get('timerState'))
  const state = store.get('timerState') as TimerState | null
  if (state?.running) {
    await flushActiveTime()
  } else if (state?.paused && state.activeEntryId !== null) {
    const idx = currentEntries.findIndex((e) => e.id === state.activeEntryId)
    if (idx !== -1) {
      const updated: TimeEntry = { ...currentEntries[idx], ms: state.baseMs, updatedAt: new Date().toISOString(), lastTrackedDate: localDateStr() }
      console.log('[STOP] saving paused entry id:', state.activeEntryId, 'ms:', state.baseMs)
      recordTrackedDay(updated.id)
      await saveEntry(updated)
      currentEntries[idx] = updated
    }
  }
  store.set('timerState', null)
  if (flushInterval) {
    clearInterval(flushInterval)
    flushInterval = null
  }
  if (!state?.activeEntryId) return null
  const entry = currentEntries.find((e) => e.id === state.activeEntryId)
  return entry ? { id: entry.id, ms: entry.ms } : null
}

export async function flushActiveTime(): Promise<void> {
  const step = flushStep(store.get('timerState') as TimerState | null, Date.now())
  if (!step) return
  const idx = currentEntries.findIndex((e) => e.id === step.state.activeEntryId)
  if (idx === -1) return // entries not loaded yet: time keeps counting from startedAt

  // Update the timer state before any await: a pause or stop that happens while the
  // save is in flight must not be overwritten by this flush (it restarted the timer).
  store.set('timerState', step.state)
  const updated: TimeEntry = {
    ...currentEntries[idx],
    ms: step.ms,
    updatedAt: new Date().toISOString(),
    lastTrackedDate: localDateStr(),
  }
  currentEntries[idx] = updated
  recordTrackedDay(updated.id)
  await saveEntry(updated)
}

export function getTimerState(): TimerState | null {
  return store.get('timerState') ?? null
}

/** Manual time edit on the active entry: paused → new base; running → keep counting from the new value. */
export function setTimerBase(entryId: number, ms: number): void {
  const state = store.get('timerState')
  if (!state || state.activeEntryId !== entryId) return
  if (state.running) store.set('timerState', { ...state, baseMs: ms, startedAt: Date.now() })
  else if (state.paused) store.set('timerState', { ...state, baseMs: ms })
}

export function reconcileTimerState(): void {
  const state = store.get('timerState') as TimerState | null
  if (!state) return
  if (state.paused && state.activeEntryId != null) {
    const entry = currentEntries.find(e => e.id === state.activeEntryId)
    if (!entry) { store.set('timerState', null); return }
    if ((entry.ms ?? 0) >= state.baseMs) { store.set('timerState', null) }
  }
}
