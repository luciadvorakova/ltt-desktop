import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { TimeEntry, UserSettings } from '../types/index'

type Listener = (...args: unknown[]) => void
type Wrapper = (event: IpcRendererEvent, ...args: unknown[]) => void

// ipcRenderer.on() registers a wrapper (to strip the event object), so off()
// must remove that same wrapper, not the caller's function.
const wrappers = new Map<string, Map<Listener, Wrapper>>()

contextBridge.exposeInMainWorld('ltt', {
  // ---- AUTH ----
  signIn:     ()                          => ipcRenderer.invoke('auth:signIn'),
  getSession: ()                          => ipcRenderer.invoke('auth:getSession'),
  signOut:    ()                          => ipcRenderer.invoke('auth:signOut'),

  // ---- ENTRIES ----
  loadEntries:   (userId: string)         => ipcRenderer.invoke('entries:load', userId),
  saveEntry:     (entry: TimeEntry)       => ipcRenderer.invoke('entries:save', entry),
  saveEntries:   (entries: TimeEntry[])   => ipcRenderer.invoke('entries:saveMany', entries),
  deleteEntry:   (id: number)             => ipcRenderer.invoke('entries:delete', id),

  // ---- TIMER ----
  startTimer:    (entryId: number)        => ipcRenderer.invoke('timer:start', entryId),
  pauseTimer:    ()                       => ipcRenderer.invoke('timer:pause'),
  stopTimer:     ()                       => ipcRenderer.invoke('timer:stop'),
  getTimerState: ()                       => ipcRenderer.invoke('timer:getState'),
  flushTimer:    ()                       => ipcRenderer.invoke('timer:flush'),
  setTimerBase:  (entryId: number, ms: number) => ipcRenderer.invoke('timer:setBase', entryId, ms),
  getTrackedDays: ()                      => ipcRenderer.invoke('timer:getTrackedDays'),

  // ---- SETTINGS ----
  getSettings:   ()                       => ipcRenderer.invoke('settings:get'),
  setSettings:   (settings: UserSettings) => ipcRenderer.invoke('settings:set', settings),
  pushSettings:  (userId: string)         => ipcRenderer.invoke('settings:push', userId),
  pullSettings:  (userId: string)         => ipcRenderer.invoke('settings:pull', userId),

  // ---- JIRA ----
  jiraSignIn:       ()                       => ipcRenderer.invoke('jira:signIn'),
  jiraSignOut:      ()                       => ipcRenderer.invoke('jira:signOut'),
  jiraGetStatus:    ()                       => ipcRenderer.invoke('jira:getStatus'),
  jiraSearch:       (query: string)          => ipcRenderer.invoke('jira:search', query),
  jiraGetProjects:  ()                       => ipcRenderer.invoke('jira:getProjects'),
  jiraGetClientName: (issueKey: string)      => ipcRenderer.invoke('jira:getClientName', issueKey),
  jiraLogTime:      (issueKey: string, ms: number, comment?: string, started?: string) =>
    ipcRenderer.invoke('jira:logTime', issueKey, ms, comment, started),

  // ---- SLACK ----
  slackSendStandup: (payload: { channel: string; userId: string; accomplished: string; workingOn: string; problems: string; share: string }) =>
    ipcRenderer.invoke('slack:sendStandup', payload),

  // ---- GCAL ----
  gcalSignIn: ()  => ipcRenderer.invoke('gcal:signIn'),
  gcalSync:   ()  => ipcRenderer.invoke('gcal:sync'),

  // ---- APP ----
  getUpdateInfo:          ()              => ipcRenderer.invoke('app:getUpdateInfo'),
  checkForUpdate:         ()              => ipcRenderer.invoke('app:checkForUpdate'),
  getDeletedIds:          ()              => ipcRenderer.invoke('app:getDeletedIds'),
  addDeletedId:           (id: number)   => ipcRenderer.invoke('app:addDeletedId', id),
  clearDeletedEntryNames: ()             => ipcRenderer.invoke('app:clearDeletedEntryNames'),

  // ---- SHELL ----
  openExternal: (url: string) => ipcRenderer.invoke('open-external', url),

  // ---- E2E TEST HELPERS ----
  e2eCreateJiraEntry: (payload: { jiraKey: string; jiraSummary: string; jiraDesc: string; ms?: number }) =>
    ipcRenderer.invoke('e2e:createJiraEntry', payload),

  // ---- NOTIFICATION ----
  notificationClose:         (gcalEventId?: string, type?: string)     => ipcRenderer.send('notification:close', gcalEventId, type),
  notificationStartTracking: (entryId: string, gcalEventId?: string)  => ipcRenderer.send('notification:start-tracking', entryId, gcalEventId),
  notificationStandupDismiss: () => ipcRenderer.send('notification:standup-dismiss'),
  notificationOpenStandup:    () => ipcRenderer.send('notification:open-standup'),
  standupSent:                () => ipcRenderer.send('standup:sent'),
  onOpenStandupFromNotification: (cb: () => void) => {
    const handler = () => cb()
    ipcRenderer.on('open-standup-from-notification', handler)
    return () => ipcRenderer.removeListener('open-standup-from-notification', handler)
  },

  // ---- EVENTS (main → renderer) ----
  on: (channel: string, fn: Listener) => {
    const byFn = wrappers.get(channel) ?? new Map<Listener, Wrapper>()
    wrappers.set(channel, byFn)
    if (byFn.has(fn)) return
    const wrapper: Wrapper = (_event, ...args) => fn(...args)
    byFn.set(fn, wrapper)
    ipcRenderer.on(channel, wrapper)
  },
  off: (channel: string, fn: Listener) => {
    const wrapper = wrappers.get(channel)?.get(fn)
    if (!wrapper) return
    ipcRenderer.removeListener(channel, wrapper)
    wrappers.get(channel)?.delete(fn)
  },
})
