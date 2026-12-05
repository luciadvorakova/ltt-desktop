# CLAUDE.md

## Project
LTT Desktop ("Digismoothie Time Tracker") is a macOS menu-bar time tracker built with Electron + React + Vite (TypeScript). Users sign in with Google via Supabase; time entries and settings live in Supabase (`time_entries`, `user_settings`). It connects to Jira (Atlassian OAuth 3LO) to search issues and log worklogs, imports Google Calendar meetings as entries (with meeting popups), and posts a daily standup to Slack through a small proxy (`ltt-proxy.onrender.com`). Builds are published as GitHub releases and the app checks them with `electron-updater` (see docs/RELEASING.md: auto-update does not work today).

Docs: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) (how it works), [docs/PRODUCT.md](docs/PRODUCT.md) (behaviour that must be preserved), [docs/RELEASING.md](docs/RELEASING.md) (how to ship).

## Communication
- Talk to Lucia in Slovak, short and non-technical. Do not ask her technical questions: decide yourself and explain briefly.
- Ask her only about product behaviour or design choices.

## Workflow
- Work in small, focused steps. One logical change per commit, clear commit messages.
- After every change run `npm run build` (tsc + vite) and fix all errors before committing. `npm test` (Playwright E2E) does NOT compile: always build first, especially after preload/IPC changes (tests run `dist-electron/index.js`).
- Run `npm test` before any release and after changes to timer, entries, Jira, standup or meetings logic. E2E tests need `TEST_USER_EMAIL` / `TEST_USER_PASSWORD` in `.env` and use real Supabase data: every test must clean up the rows it creates (prefix test data with `E2E-`).
- Before refactoring an area, add unit tests for its logic first, then refactor, then confirm the tests still pass. (There is no unit-test runner yet; add Vitest when the first unit test is written.)
- Behaviour described in docs/PRODUCT.md must not change during refactoring. If a change in behaviour is needed, ask Lucia first and update PRODUCT.md.
- Push to main only when build and tests pass.
- Never commit `.env`, `.env~` or any secret. Never print token values in logs or chat.
- Do not change the Supabase schema without telling Lucia what and why.

## Design
- docs/ltt-extension-reference.html is the source of truth for UI. Match it. If the code and the reference differ, ask Lucia which is right.

## Code standards
- TypeScript strict; no `any` unless unavoidable (comment why).
- Files stay small: components under ~300 lines; split by responsibility.
- One source for shared helpers (dates, time formatting, worklog start). No duplicated helpers across components.
- One shared settings state for the renderer (not independent per-component copies).
- IPC channel names and payload types defined in one shared place, used by main, preload and renderer.
- No stray console.log; use a small logger that is quiet in production.
- Consistent naming: camelCase in TypeScript, snake_case only at the Supabase boundary, mapped in one place.
- Delete dead code instead of commenting it out.

## Hard-won rules (each caused a real bug: never break them)
- Dates: always local dates (getFullYear/getMonth/getDate). Never `toISOString().slice(0,10)`.
- Dev/prod isolation: `app.setPath('userData', …/dev)` must run in store.ts BEFORE `new Store()` (ES import hoisting).
- Supabase `user_settings`: all tokens live inside the `settings` JSONB. Never spread settings fields as columns. Upsert only `{user_id, settings, client_colors, theme}`.
- Tokens: Atlassian refresh tokens rotate and are single-use. Never overwrite stored tokens with ones that have an older expiry (`settings:set` guards this: keep it).
- Log the user out (Supabase, Jira, GCal) only on a genuine token rejection (400/401/403/invalid_grant), never on network errors or timeouts.
- `lastTrackedDate` is the source of truth for the Jira worklog date and for standup "yesterday".
- Meetings from Google Calendar are deduplicated by gcalEventId first.
- Preload event listeners must be removable (store and remove the same wrapper function).

## Known tech debt (refactor targets)
Bugs found while documenting (fix with Lucia's OK; see ❓ in PRODUCT.md):
- `preload.ts` `jiraLogTime` forwards only 3 args and drops `started`, so both single and bulk "Send to Jira" always log the worklog at "now", not `lastTrackedDate`. Commits 76b5db0 and 42ab3f7 changed main/renderer but never the preload, so neither took effect.
- `preload.ts` `off()` removes the raw callback but `on()` registered a wrapper, so no listener is ever removed (leaks; duplicate `reload-entries` / `start-tracking-from-notification` handlers after TimerView remounts).
- UTC dates still used: `gcal.ts` `todayStr` (`toISOString().split('T')[0]`), `ipc.ts` `entries:delete` `todayStr`.
- Jira refresh treats only 400/403 as rejection (not 401); GCal only `invalid_grant`.
- Tokens leak into logs: `logTimeToJira` logs `token.slice(0, 20)`; `refreshJiraToken` logs the first 200 chars of the token response.
- "Edit tracked time" / "Add time" while the timer is running is overwritten by the next 10 s flush (`setTimerBase` only applies when paused).
- New entry ids are `Date.now()`: adding several Recent items in one click can produce duplicate ids.
- `JIRA_CLIENT_SECRET`, `GOOGLE_CLIENT_SECRET`, `LTT_PROXY_SECRET` are inlined into `dist-electron/index.js` by `vite.config.ts` `define` and ship in the public dmg.

Structure:
- `TimerView.tsx` is 1541 lines: BottomSheet, JiraRow, RecentRow, add panel, link-to-Jira modal, grouped cards and drag-and-drop all inline; the Jira picker UI is duplicated between the add panel and the link modal.
- `useSettings` keeps per-instance state; it is instantiated in TimerView, StandupView, SettingsView, HistoryView, useNotifications and useTheme (twice). Each copy loads and pulls from Supabase on its own, and writes in one copy don't reach the others (e.g. GCal connect doesn't clear the "not connected" badge until reload).
- Duplicated helpers: `formatMs` (TimerView, BulkSendView, HistoryView), `formatMsShort` (BulkSendView, HistoryView), `formatMsHHMM`/`formatHHMM` (TimerView, WeeklyView), `worklogStarted` (TimerView, BulkSendView), local-date string (timer.ts, index.ts, gcal.ts, useNotifications, StandupView, TimerView), meeting time format (TimerView, notification.tsx), `MenuItem`/`EntryMenu`/`parseMin` (TimerView, HistoryView), JWT-decode for userId (App, useEntries, useSettings, TimerView, SettingsView).
- The `user_settings` upsert is copy-pasted in 6 places (ipc.ts, jira-auth.ts ×2, gcal-auth.ts ×2, gcal.ts); the Jira refresh one omits `client_colors`/`theme`.
- IPC channel names are string literals repeated in ipc.ts, preload.ts and the hand-written `LttAPI` interface in useLtt.ts.
- Mixed naming / mapping: `rowToEntry`/`entryToRow` in timer.ts, but gcal.ts builds raw rows itself; `entryToRow` omits `gcal_event_id`/`gcal_end_time`; `TimeEntry` has both `gcalEndTime` and `gcal_end_time`; `settings:pull` maps snake_case and camelCase variants by hand.
- `jira-auth-expired` / `gcal-auth-expired` events are sent to the renderer but nobody listens.
- Midnight tasks use `setTimeout` + 24 h `setInterval` (drifts or is skipped across sleep); the Tomorrow→Today re-tag of manual tasks updates Supabase but not `currentEntries` or the renderer.
- console.log everywhere (main, preload, hooks, render paths such as `[TODAY]` / `[DISPLAY]` on every render).
- Dead code: `src/main/supabase.ts` `ensureSession` (unused duplicate), `src/renderer/src/lib/supabase.ts` (unused), `electron-builder.json5` (template; package.json `build` wins), template README, `index.html` title "Vite + React + TS", `window.ipcRenderer` typing in electron-env.d.ts, top-level `jira*` keys in the store schema, `main-process-message` event, `executeJavaScript('window.ltt')` debug, `carriedOver`/`untracked` fields never set to true.
- `deletedIds` / `deletedEntryNames` grow forever in the local store.
- E2E: only the grouping test cleans up; other tests leave "Test Task …" rows in the test account. No unit tests.
- Release: auto-update is broken (no `latest-mac.yml` in releases, app only ad-hoc signed). See docs/RELEASING.md.
