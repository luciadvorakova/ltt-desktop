# Architecture

How LTT Desktop works today. For user-facing behaviour see [PRODUCT.md](PRODUCT.md); for shipping see [RELEASING.md](RELEASING.md).

## Process split

| Layer | Path | Role |
|---|---|---|
| Main (Node) | `src/main/` | Owns all state and all network access: Supabase, Jira, Google, Slack proxy, local store, timer, popups, auto-update. |
| Preload | `src/preload/preload.ts` | Exposes `window.ltt` via `contextBridge`. Thin `ipcRenderer.invoke/send/on` wrappers, no logic. Also loaded into popup windows. |
| Renderer (React) | `src/renderer/src/` | Menu-bar window UI (380×600). Never talks to Supabase directly; everything goes through `window.ltt`. |
| Popup renderer | `src/renderer/notification.tsx` | Separate Vite entry (`notification.html`) for meeting / standup popups; reads its data from URL query params. |
| Shared types | `src/types/index.ts` | `TimeEntry`, `UserSettings`, `TimerState`, `JiraIssue`. |

Build: `vite-plugin-electron` bundles `src/main/index.ts` → `dist-electron/index.js` and preload → `dist-electron/preload.js`; renderer → `dist/`. The `menubar` package creates the tray icon and window (no Dock icon, `LSUIElement`).

## Main-process modules

| Module | Owns |
|---|---|
| `index.ts` | App bootstrap: `ltt://` protocol, tray icon, `menubar` window, auto-update, starts refresh intervals, wires auth emitters → renderer events, window `show` handler (refresh tokens, GCal sync), global shortcuts (`⌘⇧T` toggle window, `⌘⇧I` devtools), **midnight tasks**, **standup reminder** check (every 60 s). |
| `store.ts` | `electron-store` instance (local JSON). Sets `userData/dev` for unpackaged builds **before** `new Store()`. |
| `supabase.ts` | Supabase client (anon key, `persistSession: false`, `autoRefreshToken: false`, `ws` transport). Also an unused duplicate `ensureSession`. |
| `auth.ts` | Supabase Google sign-in (local callback server on `:7429`), `handleAuthCallback` (PKCE code or implicit tokens), `refreshSession` (classifies invalid vs transient), `ensureSession`, 5-min refresh interval. |
| `timer.ts` | In-memory `currentEntries` cache, `rowToEntry`/`entryToRow` mapping, `loadEntries`, `saveEntry` (upsert), timer start/pause/stop/flush, `reconcileTimerState`. |
| `ipc.ts` | All `ipcMain.handle` channels (auth, entries, timer, settings get/set/push/pull, Jira, Slack standup, GCal, app, shell) + E2E helper `e2e:createJiraEntry`. |
| `jira-auth.ts` | Atlassian OAuth (`:7431`), token exchange/refresh with a single-flight lock, profile + cloudId, issue search (picker API), projects, client name lookup, worklog POST. |
| `gcal-auth.ts` | Google OAuth for Calendar (`:7430`, `calendar.readonly` + email), token exchange/refresh. |
| `gcal.ts` | `syncGoogleCalendar`: fetch today + next weekday, filter, dedup, insert meetings into `time_entries`. |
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
- **Create**: `addEntry` assigns `sortOrder = max + 1000` (new entries go to the bottom) and fires `saveEntry` without awaiting.
- **Update**: `updateEntry` awaits `saveEntry`, then replaces the entry in state. `saveEntry` preserves an existing `lastTrackedDate` if the incoming entry has none.
- **Delete**: `entries:delete` deletes the row, records name + description in `deletedEntryNames` (UTC date ❗), removes from `currentEntries`; renderer then adds the id to `deletedIds`.
- **Remove from timer**: just sets `removedFromTimer = true` (row stays; visible in History/Weekly) and cancels that meeting's popups.
- Every view (`TimerView`, `HistoryView`, `WeeklyView`) calls `useEntries()` itself, so each has its own copy and reloads on mount.

## Settings data flow
- `useSettings()` (one independent copy per caller) → `settings:get` (local) → `settings:pull` (Supabase) → merge `{...remote, ...local}`, preferring remote Jira tokens if their expiry is later → `settings:set`.
- `settings:set` (main) refuses to regress Jira or GCal tokens to an older expiry.
- `settings:push` upserts `{user_id, settings, client_colors, theme}`. Main also upserts directly after Jira/GCal connect, token refresh and GCal sync.

## Auth flows

| | Sign-in | Token storage | Refresh | Logged out when |
|---|---|---|---|---|
| Supabase (Google) | `signInWithOAuth` → browser → `http://localhost:7429/auth` page forwards hash/query to `/auth/complete` → `handleAuthCallback`. `ltt://auth` deep link also handled (`open-url`, `second-instance`). | `store.session` | Every 5 min, if access token expires within 10 min; also `ensureSession()` before each Supabase call, on window show and on wake from sleep. Transient error → retry once after 5 s, keep session. | Refresh error says `refresh_token_not_found`, `Invalid Refresh Token`, `invalid_grant` or `already_used` → `auth-expired` → renderer shows login screen. |
| Jira (Atlassian 3LO) | Browser → `http://localhost:7431/jira-auth` → code exchange (needs `JIRA_CLIENT_SECRET`) → `/me` + accessible-resources (first site = cloudId) → push settings. | `settings.jiraAccessToken/RefreshToken/TokenExpiry` | Interval every 5 min if expiry within 10 min; `ensureJiraToken()` before each call if within 5 min (single-flight lock). Refreshed tokens are pushed to Supabase. | Refresh HTTP 400 or 403 → tokens cleared, `jira-auth-expired` (no renderer listener; the badge comes from polling `jira:getStatus` every 60 s and on focus). |
| Google Calendar | Browser → `http://localhost:7430/gcal` → code exchange (`GOOGLE_CLIENT_ID/SECRET`) → userinfo email → push settings. | `settings.gcal*` | Interval every 5 min if expiry within 10 min; `ensureGCalToken()` on show/wake. `syncGoogleCalendar` always refreshes first. | Refresh returns `invalid_grant` → GCal fields cleared, `gcal-auth-expired` (no renderer listener). |

Sign-out (`auth:signOut`) only signs out of Supabase and clears `session`; Jira/GCal tokens stay in local settings.

## Timer lifecycle
State lives in main (`store.timerState`); the renderer (`useTimer`) only displays `baseMs + (now − startedAt)` with a 500 ms tick and re-reads state on `window-show`.

1. **Start** (`timer:start`): if another entry is active, renderer first calls `timer:stop` (saves it). Resuming the same paused entry uses `max(baseMs, entry.ms)`; otherwise `baseMs = entry.ms` (fetched from Supabase if not cached). Starts a 10 s flush interval.
2. **Flush** (every 10 s while running): saves `ms = baseMs + elapsed`, `lastTrackedDate = today (local)`, then advances `baseMs`/`startedAt`.
3. **Pause**: `baseMs += elapsed`, `running=false, paused=true`, saves entry with `lastTrackedDate`.
4. **Stop** (only used when switching entries): flush if running, or save paused `baseMs`; clears `timerState`.
5. **setBase** (manual time edit): applies only when paused on that entry. While running, the next flush overwrites the edit.
6. **On load** `reconcileTimerState`: clears a paused state whose entry is gone or whose saved `ms ≥ baseMs`.
7. After an app restart with a running timer, `startedAt` is still the original time, so time while the app was closed (or the Mac slept) is counted. The flush interval isn't restarted until the next start.

## Google Calendar sync
`syncGoogleCalendar()` runs on every window show (and via `gcal:sync`, and at midnight) but returns early if `gcalLastSyncDate === today` (computed in **UTC** ❗).
1. Refresh GCal token; get Supabase user.
2. Fetch `primary` calendar events for today (local day) → tab `today`; schedule popups for the new ones.
3. If `gcalTomorrowSyncDate` ≠ next weekday, fetch the next weekday (Fri → Mon) → tab `tomorrow`.
4. Skip: all-day, declined by me, shorter than 5 min, duplicate (same `gcalEventId`, **or** any entry created since that day's start with the same name/description), or name in today's `deletedEntryNames`.
5. Insert rows with `ms=0`, `ts=start`, `gcal_end_time`, `gcal_meet_link` (hangoutLink or video entry point), `is_meeting=true`.
6. Save both sync dates locally and to Supabase. If anything was created, main sends `reload-entries`.

## Midnight reconcile (`index.ts` `runMidnightTasks`)
Scheduled with `setTimeout` to the next local midnight, then `setInterval` every 24 h. If a Supabase session exists:
1. Clear dismissed popups and the standup-reminder flag.
2. Tomorrow-tab meetings: **untouched** (`ms=0`, not sent, no Jira key) → deleted from Supabase and cache (the fresh sync re-imports them only if they still exist); **worked** → re-tagged `today` (Supabase + cache) and popups scheduled.
3. All non-meeting Tomorrow entries → `tab='today'` in Supabase (cache and renderer not updated).
4. Clear `gcalLastSyncDate`/`gcalTomorrowSyncDate`, run `syncGoogleCalendar()`.
The "Later" tab is never touched.

## Popups and in-app notifications
- **Meeting popups** (`meeting-notifications.ts`): for today's meetings only, at start −10 min and −1 min. Scheduled on `entries:load`, after GCal sync, and at midnight for worked meetings. At fire time skipped if the entry is gone / removed from timer, or that popup was dismissed. Opening a new popup closes the previous one (one window at a time).
- Popup actions: ✕ (`notification:close`, remembers dismissal per meeting+type), "Join meeting" (opens link), "Start tracking" on the 1-min popup (`notification:start-tracking` → main dismisses both popups for that meeting, sends `start-tracking-from-notification`, shows the window).
- **Standup popup**: `checkStandupReminder` every 60 s; weekdays, at/after 10:30, `lastStandupDate ≠ today`, at most once per day per app run. ✕, "Send standup" (opens StandupView via `open-standup-from-notification`), or sending the standup closes it.
- **In-app badge** (`useNotifications`, red count on the avatar): "Jira disconnected", "Google Calendar not connected", "Standup not sent" (same 10:30 weekday rule). Shown in Settings with Connect/Open and Dismiss. Standup dismissal persists for the day (`standupDismissedDate`); the others until the app restarts.

## External services
| Service | Used for | Config |
|---|---|---|
| Supabase `rzjbfqgkprozguyjrxbp` | Auth, `time_entries`, `user_settings` | URL + anon key hardcoded (main, unused renderer lib, tests, script). |
| Atlassian | OAuth, issue picker, projects, issue parent → `customfield_10252` (client name), worklog | Client id hardcoded, `JIRA_CLIENT_SECRET` from env at build time. |
| Google | OAuth + Calendar v3 `primary` events | `GOOGLE_CLIENT_ID/SECRET` at build time. |
| `ltt-proxy.onrender.com/standup` | Posts the standup to Slack (channel decided by the proxy) | Header `x-ltt-secret` = `LTT_PROXY_SECRET` (fallback literal). |
| GitHub Releases | `electron-updater` | `build.publish` in package.json. |

## Tests
- `tests/core.spec.ts`: Playwright E2E launching `dist-electron/index.js` with `E2E_TEST_SESSION` (password sign-in of a test user from `.env`). With that env var set, main seeds the session, skips the dev `userData` redirect, and enables `e2e:createJiraEntry`.
- Covers: launch, add manual task, descriptions, start/pause, edit description, persistence after restart, edit/add time, bulk-send view opens, add from Recent, Jira grouping, drag reorder, remove from timer, standup view.
- No unit tests yet.
