import { describe, it, expect } from 'vitest'
import type { TimeEntry } from '../types/index'
import { entryWorkDate, localDateStr, previousWorkingDay, worklogStarted } from './dates'
import { formatMs, formatMsHHMM, formatMsShort } from './format'
import { compareVersions } from './version'
import {
  bulkSendEligible, groupByWorkDate, newEntryId, nextSortOrder, reorder,
  meetingSortOrder, sortTabEntries, standupAccomplished, todayTabEntries,
} from './entries'

function entry(p: Partial<TimeEntry> & { id: number }): TimeEntry {
  return {
    name: `e${p.id}`, ms: 0, ts: 0, updatedAt: '', jiraSent: false, untracked: false,
    carriedOver: false, removedFromTimer: false, deletedFromBulk: false, ...p,
  }
}

const at = (y: number, m: number, d: number, h = 9) => new Date(y, m - 1, d, h)

describe('dates', () => {
  it('localDateStr uses the local calendar day', () => {
    expect(localDateStr(at(2026, 3, 5, 0))).toBe('2026-03-05')
    expect(localDateStr(at(2026, 12, 31, 23))).toBe('2026-12-31')
  })

  it('previousWorkingDay: Monday → Friday, otherwise the day before', () => {
    expect(previousWorkingDay(at(2026, 12, 7))).toBe('2026-12-04') // Mon → Fri
    expect(previousWorkingDay(at(2026, 12, 8))).toBe('2026-12-07') // Tue → Mon
    expect(previousWorkingDay(at(2026, 12, 6))).toBe('2026-12-05') // Sun → Sat
  })

  it('worklogStarted is noon local of lastTrackedDate', () => {
    const iso = worklogStarted({ lastTrackedDate: '2026-12-04', ts: 0 })
    const d = new Date(iso)
    expect(localDateStr(d)).toBe('2026-12-04')
    expect(d.getHours()).toBe(12)
  })

  it('worklogStarted falls back to creation time', () => {
    const ts = at(2026, 12, 1, 15).getTime()
    expect(worklogStarted({ ts })).toBe(new Date(ts).toISOString())
  })

  it('entryWorkDate prefers lastTrackedDate', () => {
    expect(entryWorkDate({ lastTrackedDate: '2026-12-02', ts: at(2026, 12, 1).getTime() })).toBe('2026-12-02')
    expect(entryWorkDate({ ts: at(2026, 12, 1).getTime() })).toBe('2026-12-01')
  })
})

describe('format', () => {
  it('formats durations', () => {
    expect(formatMs(3_723_000)).toBe('01:02:03')
    expect(formatMsHHMM(3_723_000)).toBe('01:02')
    expect(formatMsShort(3_723_000)).toBe('1h 2m')
    expect(formatMsShort(45 * 60_000)).toBe('45m')
    expect(formatMsShort(2 * 3_600_000)).toBe('2h')
  })
})

describe('ids', () => {
  it('never repeats within the same millisecond', () => {
    const ids = [newEntryId(1000), newEntryId(1000), newEntryId(1000)]
    expect(new Set(ids).size).toBe(3)
    expect(ids[1]).toBeGreaterThan(ids[0])
  })
})

describe('ordering', () => {
  it('new entries go below every positioned entry', () => {
    expect(nextSortOrder([{ sortOrder: 1000 }, { sortOrder: 5000 }, {}])).toBe(6000)
    expect(nextSortOrder([])).toBe(1000)
  })

  it('Today: unsent first, then by position, then unpositioned by time (earliest first)', () => {
    const list = [
      entry({ id: 1, sortOrder: 2000 }),
      entry({ id: 2, jiraSent: true, sortOrder: 500 }),
      entry({ id: 3, ts: 10 }),
      entry({ id: 4, ts: 20 }),
      entry({ id: 5, sortOrder: 1000 }),
    ]
    expect(sortTabEntries(list, 'today').map(e => e.id)).toEqual([5, 1, 3, 4, 2])
    expect(sortTabEntries(list, 'later').map(e => e.id)).toEqual([2, 5, 1, 3, 4])
  })

  it('reorder renumbers the list so unpositioned neighbours cannot make it jump', () => {
    const list = [entry({ id: 1, sortOrder: 1000 }), entry({ id: 2 }), entry({ id: 3 })]
    const res = reorder(list, 1, 3)!
    expect(res.order.map(e => e.id)).toEqual([2, 3, 1])
    expect(res.order.map(e => e.sortOrder)).toEqual([1000, 2000, 3000])
    // the re-sorted list keeps the dragged order
    expect(sortTabEntries(res.order, 'later').map(e => e.id)).toEqual([2, 3, 1])
  })

  it('new meetings go to the bottom, or before a later meeting to keep time order', () => {
    const tab = [
      { sortOrder: 1000, ts: 0 },                         // task
      { sortOrder: 2000, ts: 9, gcalEventId: 'a' },       // 9:00 meeting
      { sortOrder: 3000, ts: 0 },                         // task
      { sortOrder: 4000, ts: 14, gcalEventId: 'b' },      // 14:00 meeting
    ]
    expect(meetingSortOrder(tab, 16, 5000)).toBe(5000)    // after all → bottom
    expect(meetingSortOrder(tab, 11, 5000)).toBe(3500)    // between → just before 14:00
    expect(meetingSortOrder(tab, 8, 5000)).toBe(1500)     // earliest → just before 9:00
    expect(meetingSortOrder([{ sortOrder: 2000, ts: 9, gcalEventId: 'a' }], 8, 3000)).toBe(1500)
  })

  it('reorder returns null for no-op moves', () => {
    expect(reorder([entry({ id: 1 })], 1, 1)).toBeNull()
    expect(reorder([entry({ id: 1 })], 1, 9)).toBeNull()
  })
})

describe('filters', () => {
  const now = at(2026, 12, 8, 10) // Tuesday

  it('todayTabEntries: unsent stay, sent only on the day tracked', () => {
    const list = [
      entry({ id: 1, lastTrackedDate: '2026-12-01' }),                   // old unsent → stays
      entry({ id: 2, jiraSent: true, lastTrackedDate: '2026-12-07' }),   // sent yesterday → gone
      entry({ id: 3, jiraSent: true, lastTrackedDate: '2026-12-08' }),   // sent today → stays
      entry({ id: 4, tab: 'tomorrow' }),
      entry({ id: 5, removedFromTimer: true }),
    ]
    expect(todayTabEntries(list, { now }).map(e => e.id)).toEqual([1, 3])
    expect(todayTabEntries(list, { now, manualTimerCleanup: true }).map(e => e.id)).toEqual([1, 2, 3])
  })

  it('bulkSendEligible: unsent Jira entries with time from the last 7 days', () => {
    const list = [
      entry({ id: 1, jiraKey: 'A-1', ms: 1, lastTrackedDate: '2026-12-02' }), // 7th day back → in
      entry({ id: 2, jiraKey: 'A-1', ms: 1, lastTrackedDate: '2026-12-01' }), // 8 days → out
      entry({ id: 3, jiraKey: 'A-1', ms: 0, lastTrackedDate: '2026-12-08' }), // no time
      entry({ id: 4, ms: 1, lastTrackedDate: '2026-12-08' }),                 // no Jira
      entry({ id: 5, jiraKey: 'A-1', ms: 1, jiraSent: true, lastTrackedDate: '2026-12-08' }),
      entry({ id: 6, jiraKey: 'A-1', ms: 1, removedFromTimer: true, lastTrackedDate: '2026-12-08' }),
    ]
    expect(bulkSendEligible(list, now).map(e => e.id)).toEqual([1, 6])
  })

  it('standupAccomplished includes tasks tracked yesterday and again today', () => {
    const list = [
      entry({ id: 1, ms: 5000, lastTrackedDate: '2026-12-07' }),
      entry({ id: 2, ms: 5000, lastTrackedDate: '2026-12-08' }),
      entry({ id: 3, ms: 5000, lastTrackedDate: '2026-12-08' }),
      entry({ id: 4, ms: 500, lastTrackedDate: '2026-12-07' }),
    ]
    const tracked = { '2': ['2026-12-07', '2026-12-08'], '3': ['2026-12-08'] }
    expect(standupAccomplished(list, '2026-12-07', tracked).map(e => e.id)).toEqual([1, 2])
  })

  it('groupByWorkDate groups by tracked day, newest first', () => {
    const list = [
      entry({ id: 1, ms: 5000, ts: at(2026, 12, 1).getTime(), lastTrackedDate: '2026-12-02' }),
      entry({ id: 2, ms: 5000, ts: at(2026, 12, 1).getTime() }),
      entry({ id: 3, ms: 0, ts: at(2026, 12, 3).getTime() }),
    ]
    expect(groupByWorkDate(list).map(g => [g.date, g.entries.map(e => e.id)])).toEqual([
      ['2026-12-02', [1]],
      ['2026-12-01', [2]],
    ])
  })
})

describe('compareVersions', () => {
  it('compares numerically, ignoring a leading v', () => {
    expect(compareVersions('v0.0.26', '0.0.25')).toBeGreaterThan(0)
    expect(compareVersions('0.0.9', '0.0.10')).toBeLessThan(0)
    expect(compareVersions('v1.0', '1.0.0')).toBe(0)
  })
})
