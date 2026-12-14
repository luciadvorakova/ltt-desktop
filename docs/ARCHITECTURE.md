# Architecture

How LTT Desktop works today. For user-facing behaviour see [PRODUCT.md](PRODUCT.md); for shipping see [RELEASING.md](RELEASING.md).

## Process split

| Layer | Path | Role |
|---|---|---|
| Main (Node) | `src/main/` | Owns all state and all network access: Supabase, Jira, Google, Slack proxy, local store, timer, popups, update check. |
| Preload | `src/preload/preload.ts` | Exposes `window.ltt` via `contextBridge`. Thin `ipcRenderer.invoke/send/on` wrappers, no logic. Also loaded into popup windows. |
| Renderer (React) | `src/renderer/src/` | Menu-bar window UI (380×600). Never talks to Supabase directly; everything goes through `window.ltt`. |
| Popup renderer | `src/renderer/notification.tsx` | Separate Vite entry (`notification.html`) for meeting / standup popups; reads its data from URL query params. |
| Shared types | `src/types/index.ts` | `TimeEntry`, `UserSettings`, `TimerState`, `JiraIssue`. |
| Shared logic | `src/shared/` | Pure helpers used by main and renderer: `dates.ts` (local dates, previous working day, worklog `started`, entry work date), `format.ts` (durations), `entries.ts` (ids, ordering/reorder, Today/bulk/standup filters, History grouping). Unit-tested in `shared.test.ts`. |

Build: `vite-plugin-electron` bundles `src/main/index.ts` → `dist-electron/index.js` and preload → `dist-electron/preload.js`; renderer → `dist/`. The `menubar` package creates the tray icon and window (no Dock icon, `LSUIElement`).

## Main-process modules

| Module | Owns |
|---|---|
| `index.ts` | App bootstrap: `ltt://` protocol, tray icon, `menubar` window, update check, starts refresh intervals (Supabase session, GCal; Jira refreshes only on demand), wires auth emitters → renderer events, window `show` handler (refresh tokens, GCal sync), 5-min calendar check, starts the day rollover, global shortcuts (`⌘⇧T` toggle window, `⌘⇧I` devtools), **standup reminder** check (every 60 s). |
| `update-check.ts` | Checks the latest GitHub release (start, every hour, and on window open if the last check is older than 30 min), compares with `app.getVersion()`, sends `update-available`; `app:getUpdateInfo` / `app:checkForUpdate`. Replaces `electron-updater` (unsigned app cannot self-update). |
| `day-rollover.ts` | **New day**: every 60 s and on wake, if the local date ≠ `lastRolloverDate`, moves Tomorrow → Today (see below). |
| `store.ts` | `electron-store` instance (local JSON). Sets `userData/dev` for unpackaged builds **before** `new Store()`. |
| `supabase.ts` | Supabase client (anon key, `persistSession: false`, `autoRefreshToken: false`, `ws` transport). Also an unused duplicate `ensureSession`. |
| `auth.ts` | Supabase Google sign-in (local callback server on `:7429`), `handleAuthCallback` (PKCE code or implicit tokens), `refreshSession` (classifies invalid vs transient), `ensureSession`, 5-min refresh interval. |
| `timer.ts` | In-memory `currentEntries` cache, `rowToEntry`/`entryToRow` mapping, `loadEntries`, `saveEntry`/`saveEntries` (one upsert), timer start/pause/stop/flush, `trackedDays` recording, `reconcileTimerState`. |
| `ipc.ts` | All `ipcMain.handle` channels (auth, entries, timer, settings get/set/push/pull, Jira, Slack standup, GCal, app, shell) + E2E helper `e2e:createJiraEntry`. |
| `jira-auth.ts` | Atlassian OAuth (`:7431`), token exchange/refresh with a single-flight lock, profile + cloudId, issue search (picker API), projects, client name lookup, worklog POST. |
| `gcal-auth.ts` | Google OAuth for Calendar (`:7430`, `calendar.readonly` + email), token exchange/refresh. |
| `gcal.ts` | `syncGoogleCalendar` (hourly, single-flight): per day (today, next weekday) import new meetings, update moved/renamed, delete cancelled untouched ones; `recordDeletedGcalEvent`. |
| `meeting-notifications.ts` | Schedules 10-min and 1-min popups per meeting (`setTimeout`s keyed by `gcalEventId`). |
| `notification-window.ts` | Creates the frameless always-on-top popup window (top-right), tracks dismissed popups, handles popup IPC (`notification:*`). |

## Data model

### Local store (`electron-store`, `~/Library/Application Support/<app>/config.json`, dev: `…/dev/`)
| Key | Content |
|---|---|
| `session` | `{access_token, refresh_token}` for Supabase. |
| `settings` | `UserSettings`: Jira/GCal tokens + profile, Slack channel/member id, favourites, client colours, theme, `lastStandupDate`, `standupDismissedDate`, `gcalLastSyncDate`, `gcalTomorrowSyncDate`, `manualTimerCleanup`. |
| `timerState` | `{activeEntryId, startedAt, baseMs, running, paused}`; survives restarts. |
| `deletedIds` | Entry ids deleted on this machine (renderer filters them out). |
| `deletedEntryNames` | `{name, date}` of deleted entries; GCal sync skips events with these names that day. |
| `deletedGcalEventIds` | `{id, date}` of deleted meetings (14 days); never re-imported. |
| `trackedDays` | entryId → local dates the timer ran on (14 days). Standup "I accomplished" uses it with `lastTrackedDate`. |
| `gcalLastSyncAt` | Time of the last successful calendar sync (hourly guard). |
| `lastRolloverDate` | Local date of the last day rollover (`null` until the first run). |
| `jira*` top-level keys | Legacy, unused (Jira tokens live in `settings`). |

### Supabase
- `time_entries`: one row per entry. Columns: `id` (client-generated `Date.now()`), `user_id`, `name`, `ms`, `ts` (creation / meeting start), `updated_at`, `jira_key`, `jira_summary`, `jira_desc` (the user's description), `jira_sent`, `untracked`, `client_name`, `sort_order`, `carried_over`, `removed_from_timer`, `deleted_from_bulk`, `gcal_event_id`, `gcal_end_time`, `gcal_meet_link`, `is_meeting`, `tab` (`today|tomorrow|later`), `last_tracked_date` (local `YYYY-MM-DD`).
- `user_settings`: `user_id` (unique), `settings` (JSONB: whole `UserSettings`, tokens included), `client_colors` (JSON string), `theme`.

## Entry data flow

```
Renderer hook useEntries ──window.ltt.saveEntry──▶ preload ──invoke 'entries:save'──▶ ipc.ts
   ▲ local React state                                                   │
   │                                                     timer.saveEntry: ensureSession → upsert time_entries
   │                                                                     │ → update currentEntries
   └──── 'reload-entries' event ◀── main (after GCal sync creates rows) ──┘
```

- **Load**: `useEntries.reload()` decodes userId from the JWT → `entries:load` → `loadEntries` selects all rows for the user (ordered by `ts` desc), replaces `currentEntries`, runs `reconcileTimerState`, schedules meeting popups. The renderer drops `deletedIds` and merges: keeps the local copy if its `updatedAt` is newer or it is `jiraSent` locally; keeps local-only (optimistic) entries.
- **Create**: `addEntry` assigns `sortOrder = max + 1000` (new entries go to the bottom; entries without sortOrder, e.g. meetings, sort after positioned ones, by time, earliest first; imported meetings get a position via `meetingSortOrder`), saves it, and returns the saved entry. Ids come from `newEntryId()` (unique even within one millisecond).
- **Update**: `updateEntry` saves, then replaces the entry in state. Both the renderer and main `saveEntries` keep an existing `sortOrder` and `lastTrackedDate` when the incoming copy has none.
- **Reorder**: drag renumbers the whole tab (1000, 2000, …) and saves the changed entries with one `entries:saveMany` request.
- **Delete**: `entries:delete` deletes the row, records name + description in `deletedEntryNames` (local date) and the meeting id in `deletedGcalEventIds`, removes from `currentEntries`; renderer then adds the id to `deletedIds`.
- **Hide from Today** (formerly "Remove from timer"): just sets `removedFromTimer = true` (row stays; visible in History/Weekly) and cancels that meeting's popups.
- Every view (`TimerView`, `HistoryView`, `WeeklyView`) calls `useEntries()` itself, so each has its own copy and reloads on mount.

## Settings data flow
- `useSettings()` (one independent copy per caller) → `settings:get` (local) → `settings:pull` (Supabase) → merge `{...remote, ...local}`, preferring remote Jira tokens if their expiry is later → `settings:set`.
- `settings:set` (main) refuses to regress Jira or GCal tokens to an older expiry.
- `settings:push` upserts `{user_id, settings, client_colors, theme}`. Main also upserts directly after Jira/GCal connect, token refresh and GCal sync.

## Auth flows

| | Sign-in | Token storage | Refresh | Logged out when |
|---|---|---|---|---|
| Supabase (Google) | `signInWithOAuth` → browser → `http://localhost:7429/auth` page forwards hash/query to `/auth/complete` → `handleAuthCallback`. `ltt://auth` deep link also handled (`open-url`, `second-instance`). | `store.session` | Every 5 min, if access token expires within 10 min; also `ensureSession()` before each Supabase call, on window show and on wake from sleep. Transient error → retry once after 5 s, keep session. | Refresh error says `refresh_token_not_found`, `Invalid Refresh Token`, `invalid_grant` or `already_used` → `auth-expired` → renderer shows login screen. |
| Jira (Atlassian 3LO) | Browser → `http://localhost:7431/jira-auth` → code exchange (needs `JIRA_CLIENT_SECRET`) → `/me` + accessible-resources (first site = cloudId) → push settings. | `settings.jiraAccessToken/RefreshToken/TokenExpiry`, owned by main: `settings:set` never takes Jira tokens from the renderer. | **Only on demand** (`ensureJiraToken()` before a Jira request, when the access token expires within 5 min; single-flight). No background, wake or window-show refresh: every refresh rotates the refresh token, and Atlassian revokes the whole chain if an old one is used more than ~10 min after rotation (e.g. answer lost while the Mac fell asleep). Before refreshing, a newer token set in Supabase (another Mac/launch) is adopted. Network/5xx/429 failures keep the tokens and retry after 5 s, 30 s, 2 min (inside the 10 min leeway). Fresh tokens are pushed to Supabase. `getJiraStatus` never refreshes; with no local tokens it adopts the account's tokens from Supabase. Rules: `src/shared/jiraTokens.ts`. | Refresh HTTP 400/401/403 → first retry once with a different, newer refresh token from Supabase; otherwise tokens cleared locally **and in Supabase**, `jira-auth-expired` (no renderer listener; the badge comes from polling `jira:getStatus` every 60 s and on focus). Disconnect also clears Supabase. |
| Google Calendar | Browser → `http://localhost:7430/gcal` → code exchange (`GOOGLE_CLIENT_ID/SECRET`) → userinfo email → push settings. | `settings.gcal*` | Interval every 5 min if expiry within 10 min; `ensureGCalToken()` on show/wake. `syncGoogleCalendar` always refreshes first. | Refresh returns `invalid_grant` → GCal fields cleared, `gcal-auth-expired` (no renderer listener). |

Sign-out (`auth:signOut`) only signs out of Supabase and clears `session`; Jira/GCal tokens stay in local settings.

## Timer lifecycle
State lives in main (`store.timerState`); the renderer (`useTimer`) only displays it: a 500 ms clock tick plus `timerLiveMs(state, now)` (`src/shared/timer.ts`), always computed from one state snapshot at render time, and re-reads state on `window-show`. The Today total uses `totalWithLive` (live time for the active entry, saved `ms` for the rest).

1. **Start** (`timer:start`): if another entry is active, renderer first calls `timer:stop` (saves it). Resuming the same paused entry uses `max(baseMs, entry.ms)`; otherwise `baseMs = entry.ms` (fetched from Supabase if not cached). Starts a 10 s flush interval.
2. **Flush** (every 10 s while running, `flushStep`): first advances `baseMs`/`startedAt` in the store (synchronously, so a pause/stop during the save is not overwritten), then saves `ms`, `lastTrackedDate = today (local)` and adds today to `trackedDays`.
3. **Pause**: `baseMs += elapsed`, `running=false, paused=true`, saves entry with `lastTrackedDate` (+ `trackedDays`).
4. **Stop** (only used when switching entries): flush if running, or save paused `baseMs`; clears `timerState`.
5. **setBase** (manual time edit on the active entry): paused → new `baseMs`; running → new `baseMs` and `startedAt = now`. The renderer then refreshes timer state.
6. **On load** `reconcileTimerState`: clears a paused state whose entry is gone or whose saved `ms ≥ baseMs`.
7. After an app restart with a running timer, `startedAt` is still the original time, so time while the app was closed (or the Mac slept) is counted. `loadEntries` restarts the flush interval.

## Google Calendar sync
`syncGoogleCalendar({force?})` is single-flight. Without `force` it returns early if the last sync was less than 1 h ago on the same local day (`gcalLastSyncAt`, `gcalLastSyncDate`). Called on window show, every 5 min (so effectively hourly), forced at the day rollover, by `gcal:sync` and after `gcal-auth-success`.
1. Refresh GCal token; get Supabase user.
2. For today (tab `today`) and the next weekday (Fri → Mon, tab `tomorrow`), `syncDay`:
   - fetch `primary` events of that local day; valid = not all-day, not declined by me, ≥ 5 min;
   - load existing rows **from Supabase** (rows with `ts` in that day + rows with those event ids);
   - existing meetings of that day: event gone/invalid and entry untouched (`ms=0`, not sent, no Jira key, no description) → delete row, cancel popups; moved/renamed → update `ts`, `gcal_end_time`, `name` (kept if Jira-linked), `gcal_meet_link`, reschedule popups;
   - new events get a `sort_order` from `meetingSortOrder` (before the first later positioned meeting of the tab, else the bottom); skip if same `gcalEventId` exists, an entry of that day has the same name/description, the id is in `deletedGcalEventIds`, or the name is in that day's `deletedEntryNames`; otherwise insert (`ms=0`, `ts=start`, `is_meeting=true`) and schedule popups (today only).
3. Save `gcalLastSyncAt`, `gcalLastSyncDate` (local); push settings once per day. If anything changed, the caller sends `reload-entries`.

## Day rollover (`day-rollover.ts`)
`startDayRollover` checks every 60 s and on `powerMonitor` resume. If `lastRolloverDate` is `null` (first run after install) it only stores today. If it differs from today and a Supabase session exists:
1. Load all `tab='tomorrow'` rows from Supabase.
2. Untouched meetings (`gcalEventId`, `ms=0`, not sent, no Jira key) → deleted (the sync re-imports them only if they still exist); everything else (worked meetings and manual tasks) → `tab='today'`; cache updated; popups scheduled for moved meetings.
3. Clear dismissed popups, forced calendar sync, send `reload-entries`.
4. Store `lastRolloverDate = today` only if it succeeded (otherwise retried next minute).
The "Later" tab is never touched.

## Popups and in-app notifications
- **Meeting popups** (`meeting-notifications.ts`): for today's meetings only, at start −10 min and −1 min. Scheduled on `entries:load`, after GCal sync, and at the day rollover for moved meetings. At fire time skipped if the entry is gone / removed from timer, or that popup was dismissed. Opening a new popup closes the previous one (one window at a time).
- Popup actions: ✕ (`notification:close`, remembers dismissal per meeting+type), "Join meeting" (opens link), "Start tracking" on the 1-min popup (`notification:start-tracking` → main dismisses both popups for that meeting, sends `start-tracking-from-notification`, shows the window).
- **Standup popup**: `checkStandupReminder` every 60 s; weekdays, at/after 10:30, `lastStandupDate ≠ today`, `standupReminders !== false`, at most once per day per app run. ✕, "Send standup" (opens StandupView via `open-standup-from-notification`), or sending the standup closes it.
- **In-app badge** (`useNotifications`, red count on the avatar): "Jira disconnected", "Google Calendar not connected", "Standup not sent" (same 10:30 weekday rule), "New version available" (Download). Shown in Settings with Connect/Open and Dismiss. Standup dismissal persists for the day (`standupDismissedDate`); the others until the app restarts.

## External services
| Service | Used for | Config |
|---|---|---|
| Supabase `rzjbfqgkprozguyjrxbp` | Auth, `time_entries`, `user_settings` | URL + anon key hardcoded (main, unused renderer lib, tests, script). |
| Atlassian | OAuth, issue picker, projects, issue parent → `customfield_10252` (client name), worklog | Client id hardcoded, `JIRA_CLIENT_SECRET` from env at build time. |
| Google | OAuth + Calendar v3 `primary` events | `GOOGLE_CLIENT_ID/SECRET` at build time. |
| `ltt-proxy.onrender.com/standup` | Posts the standup to Slack (channel decided by the proxy) | Header `x-ltt-secret` = `LTT_PROXY_SECRET` (fallback literal). |
| GitHub Releases | "New version available" check (`api.github.com/repos/luciadvorakova/ltt-desktop/releases/latest`) | Tag `vX.Y.Z`; dmg name must contain the version to be linked directly. |

## Tests
- `tests/core.spec.ts`: Playwright E2E launching `dist-electron/index.js` with `E2E_TEST_SESSION` (password sign-in of a test user from `.env`). With that env var set, main seeds the session, skips the dev `userData` redirect, and enables `e2e:createJiraEntry`.
- Covers: launch, add manual task, descriptions, start/pause, edit description, persistence after restart, edit/add time, bulk-send view opens, add from Recent, Jira grouping, drag reorder, remove from timer, standup view.
- Unit tests: `npm run test:unit` (Vitest, `src/**/*.test.ts`), currently `src/shared/shared.test.ts`.
