import { describe, it, expect } from 'vitest'
import { classifyRefresh, needsRefresh, newerTokens, parseExpiry, REFRESH_RETRY_DELAYS_MS } from './jiraTokens'

const iso = (ms: number) => new Date(ms).toISOString()

describe('jira tokens', () => {
  it('parses ISO and epoch-ms expiries', () => {
    expect(parseExpiry('1000')).toBe(1000)
    expect(parseExpiry(iso(5000))).toBe(5000)
    expect(parseExpiry(undefined)).toBe(0)
    expect(parseExpiry('garbage')).toBe(0)
  })

  it('needs a refresh only within 5 minutes of expiry', () => {
    const now = 1_000_000_000
    expect(needsRefresh({ accessToken: 'a', expiry: iso(now + 10 * 60_000) }, now)).toBe(false)
    expect(needsRefresh({ accessToken: 'a', expiry: iso(now + 4 * 60_000) }, now)).toBe(true)
    expect(needsRefresh({ expiry: iso(now) }, now)).toBe(false) // not connected
  })

  it('never swaps a fresh token set for an older one', () => {
    const local = { accessToken: 'l', refreshToken: 'L', expiry: iso(2000) }
    expect(newerTokens(local, { accessToken: 'r', refreshToken: 'R', expiry: iso(3000) }).refreshToken).toBe('R')
    expect(newerTokens(local, { accessToken: 'r', refreshToken: 'R', expiry: iso(1000) }).refreshToken).toBe('L')
    expect(newerTokens(local, null)).toBe(local)
    expect(newerTokens(local, { expiry: iso(9000) })).toBe(local) // remote without refresh token
  })

  it('only 400/401/403 count as a rejection; network and server errors are retried', () => {
    expect(classifyRefresh(200, true)).toBe('ok')
    expect(classifyRefresh(400, false)).toBe('rejected')
    expect(classifyRefresh(401, false)).toBe('rejected')
    expect(classifyRefresh(403, false)).toBe('rejected')
    expect(classifyRefresh('network', false)).toBe('transient')
    expect(classifyRefresh(429, false)).toBe('transient')
    expect(classifyRefresh(503, false)).toBe('transient')
    expect(classifyRefresh(200, false)).toBe('transient')
  })

  it('all retries finish inside the 10-minute reuse leeway', () => {
    expect(REFRESH_RETRY_DELAYS_MS.reduce((a, b) => a + b, 0)).toBeLessThan(10 * 60_000)
  })
})
