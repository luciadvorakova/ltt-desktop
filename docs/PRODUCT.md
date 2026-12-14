# How LTT Desktop behaves

This describes what the app does, from the user's point of view. A refactor must keep all of this exactly as is. Items marked **❓** are still open questions for Lucia. Decisions already made are marked **✅ (decided)**.

## The app in general
- Lives in the macOS menu bar (no Dock icon). Click the icon or press **⌘⇧T** to open/close the small window.
- Top bar: on the left, where you are: the view (**Timer**, **History**, **Weekly**) or the open screen (**Settings**, **Standup**, **Send to Jira**). ✅ (decided 2026-12-05; the design reference shows "Timer" here) On the right, your initials (opens Settings; a red number shows pending notifications) and a ☰ menu with **Timer**, **History**, **Weekly** and **Settings** (with the notification count). Choosing "Timer" while already on Timer resets the view.
- Sub-screens (Settings, Standup, Send to Jira) have a "‹ back" row naming the view you came from (e.g. "‹ History").
- Dark theme by default; light theme can be chosen in Settings and is remembered across devices.
- It is an internal Digismoothie tool.

## Login and logout
- First screen: "Sign in with Google". The browser opens; after signing in, the app logs you in automatically.
- You stay logged in. The app quietly renews the login in the background (every few minutes, when the window opens, after the Mac wakes).
- You are logged out **only** if Google/Supabase really rejects the login. No internet or a slow server never logs you out; the app simply tries again later.
- Same for Jira and Google Calendar: they disconnect only when the service really rejects the saved access. Then a "Jira disconnected" notification appears.
- Jira stays connected without reconnecting (fixed 2026-12-07: it used to drop about once a week). The connection is shared by your account: on a new Mac Jira is already connected, and Disconnect disconnects it everywhere.
- **Sign out** (in Settings) logs you out of the app only. Jira and Google Calendar stay connected on this Mac. ✅ (decided: keep it this way)

## Timer and entries
- Each task (entry) has a name, optional description, tracked time, and may have a client badge (coloured), a Jira key and a meeting badge.
- Press ▶ to start tracking, ⏸ to pause. Only one task runs at a time: starting another one saves and stops the previous one. There is no separate "stop" button.
- While running, the task is highlighted and has a pulsing dot. Time is saved every 10 seconds, so nothing is lost if the app quits.
- The running timer survives restarts and keeps counting while the Mac sleeps or the app is closed (it measures from the moment you pressed ▶). ✅ (decided: intended)
- The footer shows **Total Today** (hours:minutes of everything on the Today tab, including the running time).
- **Adding tasks** ("+" button), three ways:
  - *Jira task*: search Jira (by key like `ABC-123` or by text). Shows your ★ Favourites and Recent Jira tasks when the search is empty. Picking an issue creates a task named after it; the client badge is filled in automatically from the Jira parent issue's client field. ☆/★ adds or removes favourites.
  - *Manual*: type a name, press Enter or Add.
  - *Recent*: tick several previous tasks and add them all at once (copies name, description, Jira key, client). All ticked tasks are added (fixed: previously some could be lost).
- New tasks go to the **bottom** of the list, into the tab you are currently on. Tasks keep their place: they don't jump after the client name is filled in (fixed).
- **Calendar meetings** are listed in time order (earliest first). A newly imported meeting goes to the bottom, or just before a later meeting that is already in the list, so tasks you add afterwards land below the meetings. ✅ (decided)
- **Description**: click the line under the name, type, Enter or click away to save; Esc cancels.
- **Reorder**: drag and drop within a tab. The order is remembered (the whole list is saved at once).

### ••• menu
Shown actions depend on the tab and the task. ✅ (reviewed 2026-12-05)

| Action | Shown when | What it does |
|---|---|---|
| Move to Today / Tomorrow / Later | always (except the current tab) | Moves the task to the **bottom** of that tab. Moving the running task away from Today stops its timer (time is saved). Dragging a task onto a tab name does the same. |
| Add time manually / Edit tracked time | Today tab, task **not sent** to Jira | Minutes. Works while running: the timer continues from the new value. |
| Send to Jira | Today tab, task has a Jira key, has time, **not sent yet** | Logs the time (see "Send to Jira"). If the task is running, the timer is stopped first and the up-to-date time is sent. |
| Link to Jira | task has no Jira key | Pick an issue; the task takes its name, the old name becomes the description (if empty). |
| Change Jira link | task has a Jira key and is **not sent** | Same picker. (After sending, the worklog is already on the old issue.) |
| Add task | task has a Jira key | New empty task under the same Jira issue, in the same tab; the cursor goes into its description. |
| Edit description | always | Puts the cursor into the description (opens a collapsed group). |
| Add to favourites / Remove from favourites | task has a Jira key | Whichever applies. |
| Duplicate as new task | always | Copy with zero time, in the same tab, at the bottom. |
| Hide from Today | Today tab | Hides the task; its time stays in History and Weekly. Stops its timer if running. |
| Delete task | always | Deletes it everywhere (stops its timer if running). A deleted calendar meeting is not imported again, and neither is a meeting with the same name that day. |

Fixed in the review: Edit description didn't put the cursor in the field; sent tasks could be sent to Jira twice (duplicate worklog); deleting / removing / moving the running task left the timer counting; Add to favourites showed for tasks that were already favourites.

## Today / Tomorrow / Later tabs
- **Today**: tasks for today, with ▶/⏸, times and the footer. Unsent tasks stay first; tasks already sent to Jira are dimmed with ✓ and shown below.
  - Tasks **not yet sent to Jira stay on Today day after day** until you send, remove or delete them.
  - Tasks **already sent** disappear the next day (they stay only on the day they were last tracked). With the Settings switch **"Keep tasks until manually removed"** on, sent tasks stay until you remove them.
- **Tomorrow**: plan for the next working day. Google Calendar meetings for the next weekday (Friday → Monday) appear here automatically. No timer buttons here.
- **Later**: backlog. Never changes on its own.
- Drag a task onto a tab name to move it there (hovering over a tab for a moment switches to it).
- When a new day starts, Tomorrow tasks move to Today (see "New day").

## Grouped Jira cards
- On any tab, 2+ tasks with the same Jira key are shown as one **group card**: client badge, Jira key, issue name, a "+" to add another task under it, and the tasks inside (each with its own ▶, description, time, ••• menu).
- Click the group header to collapse/expand it (not remembered after closing the window).
- The whole group can be dragged to reorder.

## Send to Jira
- The worklog is logged on **the day the time was last tracked** (at noon). If tracking continued on a later day, that later day is used. A task created but never tracked uses its creation time. ✅ (decided; fixed: previously both single and bulk send logged at the moment you pressed Send)
- When a task was tracked over several days, all its time goes to the last tracked day. ✅ (decided: acceptable)
- Time is sent as-is in seconds (no rounding).
- **Single** (••• → Send to Jira): logs the task's time with the description as the comment and marks the task as sent (✓, dimmed). If Jira refuses, a red message under the list says why (e.g. "Jira is not connected"). ✅ (decided)
- **Bulk** ("↑ Jira" in the Today footer, or "↑ Jira" on a day in History):
  - Lists Today-tab tasks that have a Jira key and some time, aren't sent yet, and were tracked in the **last 7 days** (today + 6 days back). Older unsent tasks no longer appear here (they can still be sent one by one from the ••• menu). ✅ (decided)
  - Tasks you "Removed from timer" are included too. ✅ (decided: intended)
  - Split into **Today** (ticked by default) and **Older (unsent)** (unticked, dimmed), by when the task was last *changed*; the date chip shows that date too. ✅ (decided: intended)
  - Opened from a History day, that day's tasks are ticked instead.
  - You can edit each description before sending (empty descriptions are highlighted red). Header and footer show "N selected · total".
  - "↑ Send to Jira" sends the ticked ones one by one. If all succeed, it returns. If some fail, it stays open, keeps only the failed ones ticked and shows which ones failed and why, so you can retry. ✅ (decided)

## Standup
- Open from the **Standup** button in the Today footer, from the reminder popup, or from the notification in Settings.
- Sections:
  - 🚀 **I accomplished**: auto-filled with Today-tab tasks that were tracked on the **previous working day** (Monday → Friday; any other day → the day before) and have at least 1 second of time. A task tracked yesterday **and again today** is included. ✅ (decided; fixed. Works for tracking done after this update: the app remembers the tracked days of the last 14 days on this Mac.)
  - ⏩ **I will work on**: exactly the tasks the Today tab shows, in the same order. ✅ (decided; fixed)
  - Each line reads "Client - description" (or the Jira issue / task name if there is no client). Lines can be edited, unticked, reordered by dragging, and new lines added.
  - 🚨 **Possible problems** and 🙋 **I would like to share**: optional free text.
- "↑ Send to Slack" posts the message via the company proxy, mentioning your Slack member ID (set in Settings). Empty sections are sent as "—". On success, today is remembered as "standup sent" and the reminder stops.
- If sending fails, the standup screen stays open with everything you typed and a red message, so you can retry. ✅ (decided; fixed)
- The standup goes to **#ag_standups** (fixed on the company proxy); the standup screen shows that name. ✅ (decided; the Channel setting was removed)
- **Reminder**: on weekdays from **10:30**, if the standup wasn't sent today:
  - a popup in the top-right corner ("Don't forget your standup", ✕ or "↑ Send standup"), at most once a day per app run;
  - a "Standup not sent" notification (red badge on the avatar). Dismissing it hides it for the rest of the day.
  - Both can be switched off in Settings → Slack standup → **Standup reminder** (on by default). ✅ (decided 2026-12-14)

## Google Calendar meetings
- Connect in Settings → Connections. The app only reads your calendar.
- **Sync** runs at most **once an hour** (checked when the window opens and in the background), right after connecting the calendar, and when a new day starts. ✅ (decided) Each sync:
  - imports **today's** meetings into Today and the **next weekday's** into Tomorrow;
  - updates meetings that were moved or renamed in the calendar (a meeting linked to Jira keeps the Jira name);
  - removes meetings that were cancelled or declined, **if you haven't touched them** (no time, no description, not linked/sent). Touched meetings stay.
- Skipped: all-day events, events you declined, events shorter than 5 minutes, meetings already imported, meetings you deleted, and meetings with the same name as a task or meeting already on that day. ✅ (decided: same-name rule intended)
- Meetings show a **Meeting** badge, or a **▶ Join meeting · 9:30 AM** button when there is a video link (opens it in the browser). Meetings start with zero time; you track them like any task.
- **Popups** (top-right, stay on top) for today's meetings: **10 minutes before** ("Upcoming meeting") and **1 minute before** ("Starting now", with **▶ Start tracking**). Both show the time, the description and a Join button if there is a link. ✕ dismisses that popup. Start tracking starts the timer on that meeting and opens the app. No popups for meetings you removed from the timer. If a meeting is moved, its popups move with it.
- Times are shown in 12-hour AM/PM format. ✅ (decided: keep)

## New day
Checked every minute and right after the Mac wakes, so it also happens if the Mac was asleep or the app was closed at midnight. ✅ (decided; fixed) Once per day, when the date changed:
- Tomorrow meetings you haven't touched are removed and re-imported fresh (so cancelled/moved meetings disappear).
- Tomorrow meetings you already tracked, sent or linked to Jira move to Today.
- All your manual Tomorrow tasks move to Today, and the list on screen updates right away.
- Then the new day's calendar sync runs.
- This also happens on weekends, so Monday's plan moves to Today on Saturday. ✅ (decided: intended)

## History
- All tasks with at least 1 second of time, grouped by **the day they were tracked** (TODAY, YESTERDAY, MON — DEC 1 …), newest first, with a daily total. Sent tasks show "✓ sent". ✅ (decided; fixed: was the day the task was created)
- "↑ Jira" appears on a day that has tasks that can be bulk-sent (unsent, with Jira key and time, from the last 7 days) and opens bulk send with that day's tasks ticked. (fixed: the button did nothing)
- ••• menu: add time, edit time, delete.

## Weekly
- Mon–Sun bars for the selected week with daily hours:minutes, the week total, ‹ › to change week, and the totals of the 4 previous weeks. Today is highlighted green.
- Time counts on the day it was **tracked** (same rule as History). ✅ (decided; fixed)

## Settings
- **Notifications** (if any): Jira disconnected, Google Calendar not connected, Standup not sent, each with an action button and Dismiss.
- **Connections**: Jira and Google Calendar, Connect/Disconnect, showing the connected email.
- **Slack standup**: Member ID, with Save, and a hint how to find it in Slack (profile picture → Profile → ⋮ → Copy member ID). Looking it up automatically is not possible: the standup is posted through a Slack webhook, which cannot search people.
- **Timer**: "Keep tasks until manually removed".
- **Appearance**: Dark / Light.
- **App**: current version; **Download** when a newer version exists, otherwise **Check for updates**.
- **Sign out**.
- Settings (favourites, client colours, theme, connections) are saved to your account, so they follow you to another Mac.
- Client badge colours are assigned automatically, one colour per client.

## Updates
- The app cannot update itself: macOS only installs updates for apps signed with an Apple Developer certificate, and we won't buy one (internal tool). ✅ (decided)
- Instead, the app checks GitHub for a newer version when it starts, every hour, and when you open the window (at most every 30 minutes). If there is one:
  - a **"New version available"** notification appears (red badge on the avatar) with **Download**;
  - Settings → **App** shows the new version with **Download**. ✅ (decided)
- Download opens the dmg of the new version in the browser (or the GitHub release page if the dmg isn't attached). You install it by hand as before.
- Dismissing the notification hides it until the app restarts; the Download button in Settings stays.
