// Jira (Atlassian) OAuth token rules.
// Atlassian refresh tokens rotate: every refresh returns a new one. The old one keeps
// working for ~10 minutes (reuse leeway); using it later revokes the whole token chain
// and the user has to reconnect. So: refresh as rarely as possible, retry quickly when a
// refresh fails for network reasons, and never use an older token than one we know of.

export interface JiraTokens {
  accessToken?: string
  refreshToken?: string
  /** ISO string or epoch-ms string (older builds). */
  expiry?: string
}

/** Refresh when the access token expires within this margin. */
export const REFRESH_MARGIN_MS = 5 * 60 * 1000

/** Waits between refresh attempts after a network/server failure; all within the 10 min leeway. */
export const REFRESH_RETRY_DELAYS_MS = [5_000, 30_000, 120_000]

export function parseExpiry(v: string | undefined | null): number {
  if (!v) return 0
  const n = Number(v)
  if (!isNaN(n)) return n
  const t = new Date(v).getTime()
  return isNaN(t) ? 0 : t
}

export function needsRefresh(tokens: JiraTokens, now: number): boolean {
  return !!tokens.accessToken && parseExpiry(tokens.expiry) - REFRESH_MARGIN_MS < now
}

/** The newer of two token sets (later expiry), so a stale copy never replaces a fresh one. */
export function newerTokens(local: JiraTokens, remote: JiraTokens | null): JiraTokens {
  if (!remote?.refreshToken) return local
  return parseExpiry(remote.expiry) > parseExpiry(local.expiry) ? remote : local
}

export type RefreshOutcome = 'ok' | 'rejected' | 'transient'

/**
 * Classifies a refresh response. 'rejected' = Atlassian refused the refresh token (reconnect needed).
 * 'transient' = network error, timeout, rate limit or server error: keep the tokens and retry.
 */
export function classifyRefresh(status: number | 'network', hasAccessToken: boolean): RefreshOutcome {
  if (status === 'network') return 'transient'
  if (status === 400 || status === 401 || status === 403) return 'rejected'
  if (status >= 200 && status < 300 && hasAccessToken) return 'ok'
  return 'transient'
}
