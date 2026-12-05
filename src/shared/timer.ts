import type { TimerState } from '../types/index'

/**
 * Time on the active entry at `now`. Computed from one snapshot of the timer state,
 * so baseMs and startedAt always belong together (mixing an old elapsed with a new
 * baseMs made the display jump).
 */
export function timerLiveMs(state: TimerState | null, now: number): number {
  if (!state) return 0
  if (state.running && state.startedAt !== null) return state.baseMs + Math.max(0, now - state.startedAt)
  return state.baseMs
}

/** Total of a list where the entry on the timer counts with its live time, not its last saved ms. */
export function totalWithLive(entries: { id: number; ms: number }[], state: TimerState | null, now: number): number {
  return entries.reduce((sum, e) => {
    if (state && state.activeEntryId === e.id && (state.running || state.paused)) return sum + timerLiveMs(state, now)
    return sum + e.ms
  }, 0)
}

/**
 * Flush step: the time so far becomes the new base and counting continues from `now`.
 * Returns the new state and the entry's total, or null if the timer is not running.
 */
export function flushStep(state: TimerState | null, now: number): { state: TimerState; ms: number } | null {
  if (!state?.running || state.startedAt === null || state.activeEntryId === null) return null
  const ms = timerLiveMs(state, now)
  return { state: { ...state, baseMs: ms, startedAt: now }, ms }
}
