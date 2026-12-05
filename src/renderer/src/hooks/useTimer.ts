import { useState, useEffect, useRef, useCallback } from 'react'
import type { TimerState } from '../../../types/index'
import { useLtt } from './useLtt'
import { timerLiveMs } from '../../../shared/timer'

interface UseTimerResult {
  timerState: TimerState | null
  /** Current time of the active entry, computed from one timer-state snapshot. */
  liveMs: number
  /** Clock used for liveMs (ticks every 500 ms while running). */
  now: number
  start: (entryId: number) => Promise<{ id: number; ms: number } | null>
  pause: () => Promise<void>
  stop: () => Promise<{ id: number; ms: number } | null>
  refresh: () => Promise<TimerState | null>
}

export function useTimer({ patchEntry }: { patchEntry: (id: number, ms?: number) => void }): UseTimerResult {
  const ltt = useLtt()
  const [timerState, setTimerState] = useState<TimerState | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null)

  const refreshState = useCallback(async () => {
    const state = await ltt.getTimerState()
    setNow(Date.now())
    setTimerState(state)
    return state
  }, [ltt])

  // Clock tick while running. The shown time is derived from timerState + now at render time.
  useEffect(() => {
    if (intervalRef.current) clearInterval(intervalRef.current)
    if (timerState?.running) {
      intervalRef.current = setInterval(() => setNow(Date.now()), 500)
    }
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current)
    }
  }, [timerState])

  // Load initial state on mount
  useEffect(() => {
    refreshState()
  }, [refreshState])

  // Refresh when window becomes visible
  useEffect(() => {
    const handler = () => refreshState()
    ltt.on('window-show', handler)
    return () => ltt.off('window-show', handler)
  }, [ltt, refreshState])

  const start = useCallback(async (entryId: number): Promise<{ id: number; ms: number } | null> => {
    const prevSaved = timerState?.activeEntryId && timerState.activeEntryId !== entryId
      ? await ltt.stopTimer()
      : null
    console.log('[useTimer] calling startTimer', entryId)
    await ltt.startTimer(entryId)
    await refreshState()
    return prevSaved as { id: number; ms: number } | null
  }, [ltt, refreshState, timerState])

  const pause = useCallback(async () => {
    await ltt.pauseTimer()
    const state = await ltt.getTimerState()
    await refreshState()
    if (state && !state.running && state.activeEntryId !== null) {
      patchEntry(state.activeEntryId, state.baseMs)
    }
  }, [ltt, refreshState, patchEntry])

  const stop = useCallback(async (): Promise<{ id: number; ms: number } | null> => {
    const result = await ltt.stopTimer()
    await refreshState()
    return result
  }, [ltt, refreshState])

  const liveMs = timerLiveMs(timerState, now)

  return { timerState, liveMs, now, start, pause, stop, refresh: refreshState }
}
