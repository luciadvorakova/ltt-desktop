import type { TimeEntry, UserSettings, TimerState } from '../../../types/index'

export interface UpdateInfo {
  currentVersion: string
  latestVersion?: string
  downloadUrl?: string
  available: boolean
}

interface LttAPI {
  // AUTH
  signIn:      () => Promise<void>
  getSession:  () => Promise<{ access_token: string; refresh_token: string } | null>
  signOut:     () => Promise<void>

  // ENTRIES
  loadEntries: (userId: string) => Promise<TimeEntry[]>
  saveEntry:   (entry: TimeEntry) => Promise<void>
  saveEntries: (entries: TimeEntry[]) => Promise<void>
  deleteEntry: (id: number) => Promise<void>

  // TIMER
  startTimer:    (entryId: number) => Promise<void>
  pauseTimer:    () => Promise<void>
  stopTimer:     () => Promise<{ id: number; ms: number } | null>
  getTimerState: () => Promise<TimerState | null>
  flushTimer:    () => Promise<void>
  setTimerBase:  (entryId: number, ms: number) => Promise<void>
  getTrackedDays: () => Promise<Record<string, string[]>>

  // SETTINGS
  getSettings:  () => Promise<UserSettings | null>
  setSettings:  (settings: UserSettings) => Promise<void>
  pushSettings: (userId: string) => Promise<void>
  pullSettings: (userId: string) => Promise<UserSettings | null>

  // JIRA
  jiraSignIn:       () => Promise<void>
  jiraSignOut:      () => Promise<void>
  jiraGetStatus:    () => Promise<{ connected: boolean; email?: string; cloudId?: string }>
  jiraSearch:       (query: string) => Promise<{ key: string; summary: string }[]>
  jiraGetProjects:  () => Promise<{ key: string; name: string }[]>
  jiraGetClientName: (issueKey: string) => Promise<string | null>
  jiraLogTime:      (issueKey: string, ms: number, comment?: string, started?: string) => Promise<{ success: boolean; error?: string }>

  // SLACK
  slackSendStandup: (payload: { channel: string; userId: string; accomplished: string; workingOn: string; problems: string; share: string }) => Promise<{ success: boolean; error?: string }>

  // GCAL
  gcalSignIn: () => Promise<void>
  gcalSync:   () => Promise<{ success: boolean; error?: string }>

  // APP
  getUpdateInfo:          () => Promise<UpdateInfo>
  checkForUpdate:         () => Promise<UpdateInfo>
  getDeletedIds:          () => Promise<number[]>
  addDeletedId:           (id: number) => Promise<void>
  clearDeletedEntryNames: () => Promise<void>

  // SHELL
  openExternal: (url: string) => void

  // NOTIFICATION
  notificationClose:              (gcalEventId?: string, type?: string) => void
  notificationStartTracking:      (entryId: string, gcalEventId?: string) => void
  notificationStandupDismiss:     () => void
  notificationOpenStandup:        () => void
  standupSent:                    () => void
  onOpenStandupFromNotification:  (cb: () => void) => () => void

  // EVENTS
  on:  (channel: string, fn: (...args: unknown[]) => void) => void
  off: (channel: string, fn: (...args: unknown[]) => void) => void

  // E2E TEST HELPERS
  e2eCreateJiraEntry?: (payload: { jiraKey: string; jiraSummary: string; jiraDesc: string; ms?: number }) => Promise<{ success: boolean; id?: number; error?: string }>
}

declare global {
  interface Window {
    ltt: LttAPI
  }
}

export function useLtt(): LttAPI {
  return window.ltt
}
