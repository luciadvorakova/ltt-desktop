import { useState, useEffect } from 'react'
import { useSettings } from '../hooks/useSettings'
import { useLtt } from '../hooks/useLtt'
import { useTheme } from '../hooks/useTheme'
import { useUpdateInfo } from '../hooks/useUpdateInfo'
import type { Notification } from '../hooks/useNotifications'

function Toggle({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <div
      onClick={onToggle}
      style={{ width: 28, height: 16, borderRadius: 99, background: on ? 'var(--accent-running-bg)' : 'var(--bg-btn-subtle)', border: `1px solid ${on ? 'var(--accent-running-border)' : 'var(--border-btn)'}`, position: 'relative', cursor: 'pointer', flexShrink: 0, marginTop: 1 }}
    >
      <div style={{ width: 10, height: 10, borderRadius: '50%', background: 'white', position: 'absolute', top: 2, left: on ? 14 : 2, transition: 'left 0.2s' }} />
    </div>
  )
}

const rowStyle: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 8, padding: '8px 14px' }
const sectionLabelStyle: React.CSSProperties = { fontSize: 9, fontWeight: 700, letterSpacing: '0.08em', color: 'var(--text-muted)', textTransform: 'uppercase', padding: '10px 14px 3px' }
const rowLabelStyle: React.CSSProperties = { fontSize: 11, fontWeight: 600, color: 'var(--text-primary)' }
const rowSubStyle: React.CSSProperties = { fontSize: 9, color: 'var(--text-secondary)', marginTop: 1 }
const connectedEmailStyle: React.CSSProperties = { fontSize: 9, color: 'var(--text-connect)', marginTop: 1 }
const inputStyle: React.CSSProperties = { flex: 1, background: 'var(--bg-input)', border: '1px solid var(--border-input)', borderRadius: 99, padding: '4px 10px', fontSize: 10, color: 'var(--text-primary)', fontFamily: 'inherit', outline: 'none', WebkitAppearance: 'none' }
const saveBtnStyle: React.CSSProperties = { fontSize: 9, padding: '3px 8px', borderRadius: 99, background: 'var(--bg-btn-subtle)', border: '1px solid var(--border-btn)', color: 'var(--text-secondary)', cursor: 'pointer', fontFamily: 'inherit', flexShrink: 0 }
const connectBtnStyle: React.CSSProperties = { fontSize: 9, padding: '3px 8px', borderRadius: 99, background: 'var(--bg-btn-connect)', border: '1px solid var(--border-connect)', color: 'var(--text-connect)', cursor: 'pointer', fontFamily: 'inherit', fontWeight: 600, flexShrink: 0 }
const disconnectBtnStyle: React.CSSProperties = { fontSize: 9, padding: '3px 8px', borderRadius: 99, background: 'var(--bg-btn-subtle)', border: '1px solid var(--border-btn)', color: 'var(--text-secondary)', cursor: 'pointer', fontFamily: 'inherit', flexShrink: 0 }
const fieldLabelStyle: React.CSSProperties = { fontSize: 9, color: 'var(--text-secondary)', width: 56, flexShrink: 0 }
const dividerStyle: React.CSSProperties = { height: 1, background: 'var(--border-subtle)', margin: '6px 0' }

export function SettingsView({
  onClose,
  backLabel = 'Timer',
  notifications,
  dismissNotification,
  signOut,
}: {
  onClose: () => void
  /** Where ‹ goes back to (the view Settings was opened from). */
  backLabel?: string
  notifications: Notification[]
  dismissNotification: (id: string) => void
  signOut: () => Promise<void>
}) {
  const { settings, updateSetting } = useSettings()
  const ltt = useLtt()
  const { theme, setTheme } = useTheme()
  const [slackUserId, setSlackUserId] = useState('')
  const [jiraStatus, setJiraStatus] = useState<{ connected: boolean; email?: string; cloudId?: string }>({ connected: false })
  const [gcalEmail, setGcalEmail] = useState<string | undefined>(undefined)
  const { info: updateInfo, check: checkForUpdate, download: downloadUpdate } = useUpdateInfo()
  const [checking, setChecking] = useState(false)

  useEffect(() => {
    if (settings) {
      setSlackUserId(settings.slackUserId ?? '')
      if (settings.gcalEmail !== undefined) setGcalEmail(settings.gcalEmail)
    }
  }, [settings])

  useEffect(() => {
    ltt.jiraGetStatus().then(setJiraStatus)
    const handler = () => ltt.jiraGetStatus().then(setJiraStatus)
    ltt.on('jira-auth-success', handler)
    return () => ltt.off('jira-auth-success', handler)
  }, [ltt])

  useEffect(() => {
    const handler = () => ltt.getSettings().then(s => setGcalEmail(s?.gcalEmail))
    ltt.on('gcal-auth-success', handler)
    return () => ltt.off('gcal-auth-success', handler)
  }, [ltt])

  const jiraEmail = jiraStatus.email ?? settings?.jiraUserEmail ?? settings?.jiraUserName

  return (
    <div style={{ position: 'absolute', inset: 0, background: 'var(--bg-overlay)', zIndex: 50, display: 'flex', flexDirection: 'column' }}>

      {/* Header */}
      <div
        onClick={onClose}
        style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '7px 14px', minHeight: 34, borderBottom: '1px solid var(--border-subtle)', flexShrink: 0, cursor: 'pointer' }}
      >
        <span style={{ fontSize: 9, fontWeight: 700, letterSpacing: '0.08em', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
          ‹ {backLabel}
        </span>
      </div>

      {/* Scrollable content */}
      <div style={{ flex: 1, overflowY: 'auto' }}>

        {/* NOTIFICATIONS */}
        {notifications.length > 0 && (
          <>
            <div style={sectionLabelStyle}>Notifications</div>
            {notifications.map(n => (
              <div key={n.id} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, padding: '8px 14px' }}>
                <div style={{ width: 6, height: 6, borderRadius: '50%', background: n.id === 'standup-not-sent' ? '#e0a052' : n.id === 'update-available' ? '#5b9dff' : '#e05252', flexShrink: 0, marginTop: 4 }} />
                <div style={{ flex: 1 }}>
                  <div style={rowLabelStyle}>{n.title}</div>
                  <div style={rowSubStyle}>{n.message}</div>
                </div>
                <button
                  style={connectBtnStyle}
                  onClick={() => { n.onAction(); if (n.id === 'standup-not-sent') onClose() }}
                >
                  {n.actionLabel}
                </button>
                <button
                  style={disconnectBtnStyle}
                  onClick={() => dismissNotification(n.id)}
                >
                  Dismiss
                </button>
              </div>
            ))}
            <div style={dividerStyle} />
          </>
        )}

        {/* CONNECTIONS */}
        <div style={sectionLabelStyle}>Connections</div>

        {/* Jira */}
        <div style={rowStyle}>
          <div style={{ flex: 1 }}>
            <div style={rowLabelStyle}>Jira</div>
            {jiraStatus.connected
              ? <div style={connectedEmailStyle}>✓ {jiraEmail}</div>
              : <div style={rowSubStyle}>Search issues and log time directly.</div>
            }
          </div>
          {jiraStatus.connected ? (
            <button style={disconnectBtnStyle} onClick={() => { ltt.jiraSignOut(); setJiraStatus({ connected: false }) }}>Disconnect</button>
          ) : (
            <button style={connectBtnStyle} onClick={() => ltt.jiraSignIn()}>Connect</button>
          )}
        </div>

        {/* Google Calendar */}
        <div style={rowStyle}>
          <div style={{ flex: 1 }}>
            <div style={rowLabelStyle}>Google Calendar</div>
            {gcalEmail
              ? <div style={connectedEmailStyle}>✓ {gcalEmail}</div>
              : <div style={rowSubStyle}>Import events as time entries.</div>
            }
          </div>
          {gcalEmail ? (
            <button style={disconnectBtnStyle} onClick={async () => {
              setGcalEmail(undefined)
              const cleared = {
                ...(settings ?? {}),
                gcalEmail: undefined,
                gcalAccessToken: undefined,
                gcalRefreshToken: undefined,
                gcalTokenExpiry: undefined,
                gcalLastSyncDate: undefined,
              }
              await ltt.setSettings(cleared)
              const session = await ltt.getSession()
              if (session) {
                try {
                  const userId = JSON.parse(atob(session.access_token.split('.')[1])).sub as string
                  await ltt.pushSettings(userId)
                } catch { /* ignore */ }
              }
            }}>Disconnect</button>
          ) : (
            <button style={connectBtnStyle} onClick={() => ltt.gcalSignIn()}>Connect</button>
          )}
        </div>

        <div style={dividerStyle} />

        {/* SLACK STANDUP */}
        <div style={sectionLabelStyle}>Slack standup</div>

        <div style={rowStyle}>
          <span style={fieldLabelStyle}>Member ID</span>
          <input
            style={inputStyle}
            placeholder="U0123456"
            value={slackUserId}
            onChange={e => setSlackUserId(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') updateSetting('slackUserId', slackUserId.trim()) }}
          />
          <button style={saveBtnStyle} onClick={() => updateSetting('slackUserId', slackUserId.trim())}>Save</button>
        </div>
        <div style={{ ...rowSubStyle, padding: '0 14px 8px' }}>
          Tags you in the standup. In Slack: click your profile picture → Profile → ⋮ → Copy member ID.
        </div>

        <div style={rowStyle}>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 2 }}>
              Standup reminder
            </div>
            <div style={{ fontSize: 9, color: 'var(--text-secondary)', lineHeight: 1.4 }}>
              Remind me after 10:30 on weekdays if the standup hasn't been sent.
            </div>
          </div>
          <Toggle
            on={settings?.standupReminders !== false}
            onToggle={() => updateSetting('standupReminders', settings?.standupReminders === false)}
          />
        </div>

        <div style={dividerStyle} />

        {/* TIMER */}
        <div style={sectionLabelStyle}>Timer</div>

        <div style={rowStyle}>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 2 }}>
              Keep tasks until manually removed
            </div>
            <div style={{ fontSize: 9, color: 'var(--text-secondary)', lineHeight: 1.4 }}>
              Tasks stay on the timer until you remove them instead of being cleaned up automatically.
            </div>
          </div>
          <Toggle
            on={settings?.manualTimerCleanup ?? false}
            onToggle={() => updateSetting('manualTimerCleanup', !(settings?.manualTimerCleanup ?? false))}
          />
        </div>

        <div style={dividerStyle} />

        {/* APPEARANCE */}
        <div style={sectionLabelStyle}>Appearance</div>

        <div style={rowStyle}>
          <div style={{ flex: 1 }}>
            <div style={rowLabelStyle}>Theme</div>
            <div style={rowSubStyle}>Switch between dark and light mode.</div>
          </div>
          <div style={{ display: 'flex', background: 'var(--bg-btn-subtle)', border: '1px solid var(--border-btn)', borderRadius: 99, padding: 2, gap: 1 }}>
            {(['dark', 'light'] as const).map(t => (
              <button
                key={t}
                onClick={() => setTheme(t)}
                style={{
                  fontSize: 9,
                  padding: '3px 9px',
                  borderRadius: 99,
                  border: theme === t ? '1px solid var(--accent-jira-border)' : 'none',
                  background: theme === t ? 'var(--accent-jira-bg)' : 'none',
                  color: theme === t ? 'var(--accent-jira-text)' : 'var(--text-muted)',
                  fontWeight: theme === t ? 600 : 400,
                  cursor: 'pointer',
                  fontFamily: 'inherit',
                }}
              >
                {t === 'dark' ? 'Dark' : 'Light'}
              </button>
            ))}
          </div>
        </div>

        <div style={dividerStyle} />

        {/* APP */}
        <div style={sectionLabelStyle}>App</div>

        <div style={rowStyle}>
          <div style={{ flex: 1 }}>
            <div style={rowLabelStyle}>Version {updateInfo?.currentVersion ?? ''}</div>
            {updateInfo?.available
              ? <div style={connectedEmailStyle}>Version {updateInfo.latestVersion} is available</div>
              : <div style={rowSubStyle}>{checking ? 'Checking…' : 'You have the latest version.'}</div>
            }
          </div>
          {updateInfo?.available ? (
            <button style={connectBtnStyle} onClick={downloadUpdate}>Download</button>
          ) : (
            <button
              style={disconnectBtnStyle}
              disabled={checking}
              onClick={async () => { setChecking(true); try { await checkForUpdate() } finally { setChecking(false) } }}
            >
              Check for updates
            </button>
          )}
        </div>

        {/* Sign out */}
        <button
          onClick={signOut}
          style={{ fontSize: 9, padding: '3px 8px', borderRadius: 99, background: 'var(--bg-btn-subtle)', border: '1px solid var(--border-btn)', color: 'var(--text-secondary)', cursor: 'pointer', fontFamily: 'inherit', margin: '6px 14px' }}
        >
          Sign out
        </button>

      </div>
    </div>
  )
}
