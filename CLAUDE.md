# CLAUDE.md

## Project
LTT Desktop ("Digismoothie Time Tracker") is a macOS menu-bar time tracker built with Electron + React + Vite (TypeScript). Users sign in with Google via Supabase; time entries and settings live in Supabase (`time_entries`, `user_settings`). It connects to Jira (Atlassian OAuth 3LO) to search issues and log worklogs, imports Google Calendar meetings as entries (with meeting popups), and posts a daily standup to Slack through a small proxy (`ltt-proxy.onrender.com`). Builds are published as GitHub releases by GitHub Actions on a `v<version>` tag and installed by hand (internal tool, not Apple-signed); the app shows a "New version available" notice (see docs/RELEASING.md).

Docs: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) (how it works), [docs/PRODUCT.md](docs/PRODUCT.md) (behaviour that must be preserved), [docs/RELEASING.md](docs/RELEASING.md) (how to ship).

## Communication
- Talk to Lucia in Slovak, short and non-technical. Do not ask her technical questions: decide yourself and explain briefly.
- Ask her only about product behaviour or design choices.

## Workflow
- Work in small, focused steps. One logical change per commit, clear commit messages.
- After every change run `npm run build` (tsc + vite) and `npm run test:unit` (Vitest, fast) and fix all errors before committing. `npm test` (Playwright E2E) does NOT compile: always build first, especially after preload/IPC changes (tests run `dist-electron/index.js`).
- Run `npm test` before any release and after changes to timer, entries, Jira, standup or meetings logic. E2E tests need `TEST_USER_EMAIL` / `TEST_USER_PASSWORD` in `.env` and use real Supabase data: every test must clean up the rows it creates (prefix test data with `E2E-`).
- Before refactoring an area, add unit tests for its logic first, then refactor, then confirm the tests still pass. Put pure logic in `src/shared/` (used by main and renderer) with tests next to it (`*.test.ts`).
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
- Tokens: Atlassian refresh tokens rotate and are single-use; an old one used >10 min after rotation revokes the whole chain (user must reconnect). Jira tokens are owned by main: `settings:set` never accepts them from the renderer. Refresh only on demand (no background/wake refresh), adopt newer tokens from Supabase first, retry network failures within 10 min (`src/shared/jiraTokens.ts`). Keep all of this.
- Log the user out (Supabase, Jira, GCal) only on a genuine token rejection (400/401/403/invalid_grant), never on network errors or timeouts.
- `lastTrackedDate` is the source of truth for the Jira worklog date and for standup "yesterday".
- Meetings from Google Calendar are deduplicated by gcalEventId first.
- Preload event listeners must be removable (store and remove the same wrapper function).

## Known tech debt (refactor targets)
Still open:
- GCal token refresh treats only `invalid_grant` as rejection (Jira handles 400/401/403).
- `JIRA_CLIENT_SECRET`, `GOOGLE_CLIENT_SECRET`, `LTT_PROXY_SECRET` are inlined into `dist-electron/index.js` by `vite.config.ts` `define` and ship in the public dmg.
- `TimerView.tsx` is ~1550 lines: BottomSheet, JiraRow, RecentRow, add panel, link-to-Jira modal, grouped cards and drag-and-drop all inline; the Jira picker UI is duplicated between the add panel and the link modal.
- `useSettings` keeps per-instance state; it is instantiated in TimerView, StandupView, SettingsView, HistoryView, useNotifications and useTheme (twice). Each copy loads and pulls from Supabase on its own. `updateSetting` now writes on top of the stored settings and notifies the other copies, but other changes (GCal connect, Supabase pull, client colors) still don't reach them (e.g. GCal connect doesn't clear the "not connected" badge until reload).
- Remaining duplicated helpers (use `src/shared/`): local-date string in index.ts (standup reminder) and useNotifications; meeting time format (TimerView, notification.tsx); `MenuItem`/`EntryMenu`/`parseMin` (TimerView, HistoryView); JWT-decode for userId (App, useEntries, useSettings, TimerView, SettingsView).
- The `user_settings` upsert is copy-pasted in 5 places (ipc.ts, jira-auth.ts `pushSettingsToSupabase`, gcal-auth.ts ×2, gcal.ts).
- GCal "Disconnect" in Settings goes through `settings:set`, whose expiry guard keeps the old GCal tokens (only the email is cleared). Should be a main-process sign-out like Jira.
- `user_settings.settings` JSONB contains nested junk keys (`settings`, `user_id`, `created_at`, `updated_at`) from an old full-row write; harmless, not read.
- IPC channel names are string literals repeated in ipc.ts, preload.ts and the hand-written `LttAPI` interface in useLtt.ts.
- Mixed naming / mapping: `rowToEntry`/`entryToRow` in timer.ts, but gcal.ts builds insert/update rows itself; `entryToRow` omits `gcal_event_id`/`gcal_end_time`; `TimeEntry` has both `gcalEndTime` and `gcal_end_time`; `settings:pull` maps snake_case and camelCase variants by hand.
- `jira-auth-expired` / `gcal-auth-expired` events are sent to the renderer but nobody listens.
- console.log in many places (main, hooks, `[FAV]` in TimerView).
- Dead code: `src/main/supabase.ts` `ensureSession` (unused duplicate), `src/renderer/src/lib/supabase.ts` (unused), `electron-builder.json5` (template; package.json `build` wins), template README, `index.html` title "Vite + React + TS", `window.ipcRenderer` typing in electron-env.d.ts, top-level `jira*` keys in the store schema, `main-process-message` event, `executeJavaScript('window.ltt')` debug, `carriedOver`/`untracked` fields never set to true, `patchEntry` mostly redundant now that `updateEntry` updates state.
- `deletedIds` / `deletedEntryNames` grow forever in the local store.
- E2E: only the grouping test cleans up; other tests leave "Test Task …" rows (not `E2E-` prefixed) in the test account, and the drag test reorders that account's real Today list.
