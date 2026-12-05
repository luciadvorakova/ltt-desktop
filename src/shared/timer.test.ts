import { describe, it, expect } from 'vitest'
import type { TimerState } from '../types/index'
import { flushStep, timerLiveMs, totalWithLive } from './timer'

const MIN = 60_000
const running = (baseMs: number, startedAt: number, id = 1): TimerState =>
  ({ activeEntryId: id, startedAt, baseMs, running: true, paused: false })

describe('timer', () => {
  it('live time = base + time since start', () => {
    expect(timerLiveMs(running(2 * MIN, 0), 3 * MIN)).toBe(5 * MIN)
    expect(timerLiveMs({ activeEntryId: 1, startedAt: null, baseMs: 7, running: false, paused: true }, 999)).toBe(7)
    expect(timerLiveMs(null, 5)).toBe(0)
  })

  it('a flush does not change the shown time, from the old or the new snapshot', () => {
    // started at 0 with 0 ms; flushed at minute 3; window reopened at minute 3.5
    const before = running(0, 0)
    const flushed = flushStep(before, 3 * MIN)!
    expect(flushed.ms).toBe(3 * MIN)
    expect(timerLiveMs(before, 3.5 * MIN)).toBe(3.5 * MIN)
    expect(timerLiveMs(flushed.state, 3.5 * MIN)).toBe(3.5 * MIN)
  })

  it('flushStep does nothing unless running', () => {
    expect(flushStep(null, 1)).toBeNull()
    expect(flushStep({ activeEntryId: 1, startedAt: null, baseMs: 5, running: false, paused: true }, 1)).toBeNull()
  })

  it('total counts the active entry live, not its saved ms plus elapsed', () => {
    // entry 1 was flushed to 3 min in the db, but the list still has the old 1 min copy
    const entries = [{ id: 1, ms: 1 * MIN }, { id: 2, ms: 10 * MIN }]
    const state = running(3 * MIN, 3 * MIN)
    expect(totalWithLive(entries, state, 4 * MIN)).toBe(14 * MIN)
    expect(totalWithLive(entries, null, 4 * MIN)).toBe(11 * MIN)
  })
})
