# How LTT Desktop behaves

This describes what the app does **today**, from the user's point of view. A refactor must keep all of this exactly as is. Items marked **❓** look like a bug or unclear intent: Lucia, please confirm what *should* happen. Answers go back into this file.

## The app in general
- Lives in the macOS menu bar (no Dock icon). Click the icon or press **⌘⇧T** to open/close the small window.
- Top bar: current view name on the left. On the right, your initials (opens Settings; a red number shows pending notifications) and a ☰ menu to switch between **Timer**, **History** and **Weekly**. Choosing "Timer" while already on Timer resets the view.
- Dark theme by default; light theme can be chosen in Settings and is remembered across devices.

## Login and logout
- First screen: "Sign in with Google". The browser opens; after signing in, the app logs you in automatically.
- You stay logged in. The app quietly renews the login in the background (every few minutes, when the window opens, after the Mac wakes).
- You are logged out **only** if Google/Supabase really rejects the login. No internet or a slow server never logs you out; the app simply tries again later.
- Same for Jira and Google Calendar: they disconnect only when the service really rejects the saved access. Then a "Jira disconnected" notification appears.
- **Sign out** (in Settings) logs you out of the app only. Jira and Google Calendar stay connected on this Mac.
  - ❓1 Should Sign out also disconnect Jira and Google Calendar (e.g. if someone else will use this Mac)?

## Timer and entries
- Each task (entry) has a name, optional description, tracked time, and may have a client badge (coloured), a Jira key and a meeting badge.
- Press ▶ to start tracking, ⏸ to pause. Only one task runs at a time: starting another one saves and stops the previous one. There is no separate "stop" button.
- While running, the task is highlighted and has a pulsing dot. Time is saved every 10 seconds, so nothing is lost if the app quits.
- The running timer survives restarts.
  - ❓2 The timer keeps counting while the Mac is asleep or the app is closed (it measures from the start moment). Is that intended, or should sleep/closed time be excluded?
- The footer shows **Total Today** (hours:minutes of everything on the Today tab, including the running time).
- **Adding tasks** ("+" button), three ways:
  - *Jira task*: search Jira (by key like `ABC-123` or by text). Shows your ★ Favourites and Recent Jira tasks when the search is empty. Picking an issue creates a task named after it; the client badge is filled in automatically from the Jira parent issue's client field. ☆/★ adds or removes favourites.
  - *Manual*: type a name, press Enter or Add.
  - *Recent*: tick several previous tasks and add them all at once (copies name, description, Jira key, client).
    - ❓3 Adding several Recent tasks at once can occasionally lose some of them (they get the same internal id when created in the same millisecond). Bug: OK to fix?
- New tasks go to the **bottom** of the list, into the tab you are currently on.
- **Description**: click the line under the name, type, Enter or click away to save; Esc cancels.
- **Reorder**: drag and drop within a tab. The order is remembered.
- **••• menu** on each task:
  - Move to Today / Tomorrow / Later.
  - *Add time manually* and *Edit tracked time* (in minutes). Today tab only.
    - ❓4 If the task is **running** while you edit or add time, the change is overwritten 10 seconds later by the timer. It works correctly only when paused. Bug: OK to fix?
  - *Send to Jira* (Today tab only, needs a Jira key and some time). See "Send to Jira".
  - *Link to Jira* / *Change Jira link*: pick an issue; the task takes the issue's name, the old name becomes the description (if there was none).
    - ❓5 Link/Change Jira link does nothing on the Tomorrow and Later tabs (the picker doesn't open). Bug?
  - *Add task* (Jira tasks only): new empty entry under the same Jira issue, ready for a description.
  - *Edit description*, *Add to favourites* (Jira tasks).
  - *Duplicate as new task*: copy with zero time.
    - ❓6 The duplicate always lands in **Today**, even when duplicating from Tomorrow/Later. Intended?
  - *Remove from timer*: hides the task from the timer, but its time stays in History and Weekly.
  - *Delete task*: deletes it everywhere. If it was a calendar meeting, a meeting with the same name won't be re-imported that day.

## Today / Tomorrow / Later tabs
- **Today**: tasks for today, with ▶/⏸, times and the footer. Unsent tasks stay first; tasks already sent to Jira are dimmed with ✓ and shown below.
  - Tasks **not yet sent to Jira stay on Today day after day** until you send, remove or delete them.
  - Tasks **already sent** disappear the next day (they stay only on the day they were last tracked). With the Settings switch **"Keep tasks until manually removed"** on, sent tasks stay until you remove them.
- **Tomorrow**: plan for the next working day. Google Calendar meetings for the next weekday (Friday → Monday) appear here automatically. No timer buttons here.
- **Later**: backlog. Never changes on its own.
- Drag a task onto a tab name to move it there (hovering over a tab for a moment switches to it).
- At midnight, see "Midnight" below: Tomorrow tasks move to Today.

## Grouped Jira cards
- On any tab, 2+ tasks with the same Jira key are shown as one **group card**: client badge, Jira key, issue name, a "+" to add another task under it, and the tasks inside (each with its own ▶, description, time, ••• menu).
- Click the group header to collapse/expand it (not remembered after closing the window).
- The whole group can be dragged to reorder.

## Send to Jira
- **Single** (••• → Send to Jira): logs the task's time as a worklog on its Jira issue, with the description as the comment, and marks the task as sent (✓, dimmed). If Jira refuses, nothing visible happens (no error shown).
- **Bulk** ("↑ Jira" in the Today footer): a list of all Today-tab tasks that have a Jira key, some time and aren't sent yet.
  - Split into **Today** (ticked by default) and **Older (unsent)** (unticked, dimmed). The split is by when the task was last *changed*, and the date chip shows that date too.
  - You can edit each description before sending (empty descriptions are highlighted red). Header and footer show "N selected · total".
  - "↑ Send to Jira" sends the ticked ones one by one and returns to the timer. Failures are not shown; failed tasks simply stay unsent.
- Time is sent as-is in seconds (no rounding).
- ❓7 **Worklog date bug**: the intention (and the rule in the code) is that the worklog is logged on the day the time was last tracked. In reality, both single and bulk send always log it at the **moment you press Send**: the date is lost on its way inside the app. Sending Friday's work on Monday logs it on Monday. OK to fix so it logs on the tracked day?
- ❓8 When a task was tracked over several days, all its time goes to **one** day (the last day it was tracked). Is that acceptable?
- ❓9 Should failed sends show an error message (single and bulk)?
- ❓10 Bulk send also lists tasks you previously "Removed from timer" (if unsent with time), and decides Today vs Older by the last edit, not the tracked day. Intended?

## Standup
- Open from the **Standup** button in the Today footer, from the reminder popup, or from the notification in Settings.
- Sections:
  - 🚀 **I accomplished**: auto-filled with tasks that were last tracked on the **previous working day** (Monday → Friday; any other day → the day before) and have at least 1 second of time. Only Today-tab tasks count.
  - ⏩ **I will work on**: auto-filled with all Today-tab tasks (not removed). Already-sent tasks only if they were created today.
  - Each line reads "Client - description" (or the Jira issue / task name if there is no client). Lines can be edited, unticked, reordered by dragging, and new lines added.
  - 🚨 **Possible problems** and 🙋 **I would like to share**: optional free text.
- "↑ Send to Slack" posts the message via the company proxy, mentioning your Slack member ID (set in Settings). Empty sections are sent as "—". On success, today is remembered as "standup sent" and the reminder stops.
- ❓11 A task tracked yesterday **and again today** doesn't appear under "I accomplished" (its last tracked day is now today). Intended?
- ❓12 "I will work on" includes old unsent tasks and meetings, and handles sent tasks differently from the Today tab (creation day vs tracked day). Should it match exactly what the Today tab shows?
- ❓13 If sending to Slack fails, the standup screen still closes and everything typed is lost, with no error shown. Bug?
- ❓14 The **Channel** field in Settings is only displayed; the actual Slack channel is decided by the proxy. The reminder popup always says "#ag_standups" and "Due by 11:00 AM". Remove the Channel field, or make it really choose the channel?
- **Reminder**: on weekdays from **10:30**, if the standup wasn't sent today:
  - a popup in the top-right corner ("Don't forget your standup", ✕ or "↑ Send standup"), at most once a day per app run;
  - a "Standup not sent" notification (red badge on the avatar). Dismissing it hides it for the rest of the day.

## Google Calendar meetings
- Connect in Settings → Connections. The app only reads your calendar.
- **Sync** runs the first time you open the window each day (and at midnight): imports **today's** meetings into Today and the **next weekday's** into Tomorrow.
- Skipped: all-day events, events you declined, events shorter than 5 minutes, meetings already imported, and meetings with the same name as a task you deleted today.
  - ❓15 A meeting is also skipped if you already have a task created today with **exactly the same name** (or description). Intended?
- Meetings show a **Meeting** badge, or a **▶ Join meeting · 9:30 AM** button when there is a video link (opens it in the browser). Meetings start with zero time; you track them like any task.
- **Popups** (top-right, stay on top) for today's meetings: **10 minutes before** ("Upcoming meeting") and **1 minute before** ("Starting now", with **▶ Start tracking**). Both show the time, the description and a Join button if there is a link. ✕ dismisses that popup. Start tracking starts the timer on that meeting and opens the app. No popups for meetings you removed from the timer.
  - ❓16 Times are shown in 12-hour AM/PM format. Prefer 24-hour (9:30 / 14:00)?
- Sync runs only once a day, so a meeting added to today's calendar later in the day is not imported. A meeting that is already imported is never updated (new time or name); only untouched Tomorrow meetings get refreshed, at midnight.
  - ❓22 Should the app re-check the calendar during the day (e.g. every time the window opens) to pick up new or moved meetings?
- **Midnight** (every night at 00:00, also weekends):
  - Tomorrow meetings you haven't touched are removed and re-imported fresh (so cancelled/moved meetings disappear).
  - Tomorrow meetings you already tracked, sent or linked to Jira move to Today.
  - All your manual Tomorrow tasks move to Today.
  - Then the new day's sync runs.
  - ❓17 This also runs on Friday and Saturday nights, so Monday's plan (Tomorrow tab) moves to **Today on Saturday**. Intended?
  - ❓18 Manual Tomorrow tasks moved at midnight only appear in Today after the app reloads its list. If the Mac is asleep at midnight, the move can be late or skipped. OK to make this reliable?

## History
- All tasks with at least 1 second of time, grouped by day (TODAY, YESTERDAY, MON — DEC 1 …), newest first, with a daily total. Sent tasks show "✓ sent".
- ••• menu: add time, edit time, delete.
- ❓19 Tasks are grouped by the day they were **created**, not the day they were tracked. A task created Monday and tracked Tuesday shows under Monday. Intended?
- ❓20 The "↑ Jira" button on days with unsent Jira tasks does nothing. Should it open bulk send for that day, or be removed?

## Weekly
- Mon–Sun bars for the selected week with daily hours:minutes, the week total, ‹ › to change week, and the totals of the 4 previous weeks. Today is highlighted green.
- Same rule as History: time counts on the day the task was **created** (see ❓19).

## Settings
- **Notifications** (if any): Jira disconnected, Google Calendar not connected, Standup not sent, each with an action button and Dismiss.
- **Connections**: Jira and Google Calendar, Connect/Disconnect, showing the connected email.
- **Slack standup**: Channel (see ❓14) and Member ID, each with Save.
- **Timer**: "Keep tasks until manually removed".
- **Appearance**: Dark / Light.
- **Sign out**.
- Settings (favourites, client colours, theme, connections) are saved to your account, so they follow you to another Mac.
- Client badge colours are assigned automatically, one colour per client.

## Auto-update
- Intended: when the app starts, it checks GitHub for a newer version, downloads it in the background and restarts into the new version right away, without asking.
- ❓21 **This does not work today**: the GitHub releases are missing the update files, and the app isn't signed with an Apple Developer certificate, which macOS requires for self-updating. Everyone has to download the new dmg by hand. Fixing it properly needs an Apple Developer account ($99/year). Do you want that? Also: should the app ask before restarting into an update (it may interrupt a running timer)?
