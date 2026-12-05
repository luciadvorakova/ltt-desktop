import { useState, useEffect, useRef, useMemo } from 'react'
import { useEntries } from '../hooks/useEntries'
import { useTimer } from '../hooks/useTimer'
import { useSettings } from '../hooks/useSettings'
import { useLtt } from '../hooks/useLtt'
import { BulkSendView } from './BulkSendView'
import { StandupView } from './StandupView'
import { ErrorNote } from './ErrorNote'
import { jiraErrorText } from '../lib/jiraErrors'
import { getClientColor } from '../lib/clientColors'
import type { TimeEntry } from '../../../types/index'
import { worklogStarted } from '../../../shared/dates'
import { formatMs, formatMsHHMM } from '../../../shared/format'
import { newEntryId, nextSortOrder, reorder, sortTabEntries, todayTabEntries } from '../../../shared/entries'
import { totalWithLive } from '../../../shared/timer'

function MenuItem({ icon, label, color, onAction }: { icon: string; label: string; color?: string; onAction?: () => void }) {
  const [hovered, setHovered] = useState(false)
  return (
    <button
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 9,
        padding: '7px 13px',
        fontSize: 11,
        color: color ?? 'var(--text-primary)',
        cursor: 'pointer',
        background: hovered ? 'var(--bg-btn-subtle)' : 'none',
        border: 'none',
        width: '100%',
        textAlign: 'left',
        fontFamily: 'inherit',
      }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onMouseDown={onAction}
    >
      <span style={{ fontSize: 12, color: color ? color : 'var(--text-muted)', width: 16, textAlign: 'center', flexShrink: 0 }}>
        {icon}
      </span>
      {label}
    </button>
  )
}

function parseMin(input: string): number | null {
  const n = parseInt(input.trim(), 10)
  if (isNaN(n) || n < 0) return null
  return n * 60000
}

function EntryMenu({ open, onOpen, onClose }: {
  open: boolean; onOpen: () => void; onClose: () => void;
}) {
  return (
    <button
      style={{ background: 'none', border: 'none', padding: 0, paddingBottom: 1, margin: 0, width: 20, height: 20, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: 'var(--text-muted)', fontSize: 10, lineHeight: 1, flexShrink: 0, letterSpacing: 1 }}
      onMouseDown={(e) => { e.stopPropagation(); open ? onClose() : onOpen() }}
    >
      •••
    </button>
  )
}

/**
 * ••• menu of an entry. An action is shown only when its handler is passed
 * (TimerView decides the conditions, see docs/PRODUCT.md "••• menu").
 */
function BottomSheet({ open, onClose, onDelete, onEditDesc, onAddTime, onEditTime, onAddToFavourites, onRemoveFromFavourites, onSendToJira, onLinkToJira, onChangeJiraLink, onRemoveFromTimer, onDuplicate, onMoveTo, onAddTask, currentTab, ms }: {
  open: boolean; onClose: () => void;
  onDelete: () => void; onEditDesc: () => void;
  onAddTime?: (ms: number) => void; onEditTime?: (ms: number) => void;
  onAddToFavourites?: () => void; onRemoveFromFavourites?: () => void; onSendToJira?: () => void;
  onLinkToJira?: () => void; onChangeJiraLink?: () => void;
  onRemoveFromTimer?: () => void; onDuplicate?: () => void;
  onMoveTo?: (tab: 'today' | 'tomorrow' | 'later') => void;
  onAddTask?: () => void;
  currentTab?: 'today' | 'tomorrow' | 'later'; ms: number;
}) {
  const [expandedTime, setExpandedTime] = useState<'add' | 'edit' | null>(null)
  const [addVal, setAddVal] = useState('')
  const [editVal, setEditVal] = useState('')

  useEffect(() => { if (!open) { setExpandedTime(null); setAddVal(''); setEditVal('') } }, [open])

  if (!open) return null

  const timeInputStyle: React.CSSProperties = { background: 'var(--bg-input)', border: '1px solid var(--border-input)', borderRadius: 6, color: 'var(--text-primary)', fontSize: 11, fontFamily: 'inherit', padding: '3px 7px', width: 52, textAlign: 'center', outline: 'none' }
  const timeBtnStyle: React.CSSProperties = { fontSize: 9, padding: '4px 10px', borderRadius: 99, background: 'var(--bg-btn-subtle)', border: '1px solid var(--border-btn)', color: 'var(--text-primary)', cursor: 'pointer', fontFamily: 'inherit', fontWeight: 600 }

  const handleAdd = () => { const p = parseMin(addVal); if (p !== null && onAddTime) { onAddTime(p); onClose() } }
  const handleEdit = () => { const p = parseMin(editVal); if (p !== null && onEditTime) { onEditTime(p); onClose() } }

  return (
    <>
      <div
        onMouseDown={onClose}
        style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.2)', zIndex: 100, cursor: 'pointer' }}
      />
      <div
        onMouseDown={(e) => e.stopPropagation()}
        style={{ position: 'fixed', bottom: 0, left: 0, right: 0, maxHeight: '68%', overflowY: 'auto', background: 'var(--bg-overlay)', border: '1px solid var(--border-card)', borderRadius: '16px 16px 0 0', zIndex: 101, scrollbarWidth: 'none' }}
      >
        {onMoveTo && (
          <div style={{ padding: '4px 0', borderBottom: '1px solid var(--border-subtle)' }}>
            {currentTab !== 'today' && <MenuItem icon="←" label="Move to Today" onAction={() => { onMoveTo('today'); onClose() }} />}
            {currentTab !== 'tomorrow' && <MenuItem icon="→" label="Move to Tomorrow" onAction={() => { onMoveTo('tomorrow'); onClose() }} />}
            {currentTab !== 'later' && <MenuItem icon="→" label="Move to Later" onAction={() => { onMoveTo('later'); onClose() }} />}
          </div>
        )}
        {currentTab === 'today' && onAddTime && onEditTime && (
          <div style={{ padding: '4px 0', borderBottom: '1px solid var(--border-subtle)' }}>
            <MenuItem icon="⏱" label="Add time manually" onAction={() => setExpandedTime(expandedTime === 'add' ? null : 'add')} />
            {expandedTime === 'add' && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '4px 13px 7px 38px' }}>
                <input style={timeInputStyle} placeholder="60" value={addVal} onChange={e => setAddVal(e.target.value)} onKeyDown={e => e.key === 'Enter' && handleAdd()} />
                <span style={{ fontSize: 9, color: 'var(--text-muted)' }}>min</span>
                <button style={timeBtnStyle} onClick={handleAdd}>Add</button>
              </div>
            )}
            <MenuItem icon="✎" label="Edit tracked time" onAction={() => setExpandedTime(expandedTime === 'edit' ? null : 'edit')} />
            {expandedTime === 'edit' && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '4px 13px 7px 38px' }}>
                <input style={timeInputStyle} placeholder={String(Math.round(ms / 60000))} value={editVal} onChange={e => setEditVal(e.target.value)} onKeyDown={e => e.key === 'Enter' && handleEdit()} />
                <span style={{ fontSize: 9, color: 'var(--text-muted)' }}>min</span>
                <button style={timeBtnStyle} onClick={handleEdit}>Save</button>
              </div>
            )}
          </div>
        )}
        {currentTab === 'today' && onSendToJira && (
          <div style={{ padding: '4px 0', borderBottom: '1px solid var(--border-subtle)' }}>
            <MenuItem icon="↑" label="Send to Jira" onAction={() => { onSendToJira(); onClose() }} />
          </div>
        )}
        <div style={{ padding: '4px 0', borderBottom: '1px solid var(--border-subtle)' }}>
          {onLinkToJira && <MenuItem icon="⌗" label="Link to Jira" onAction={() => { onLinkToJira(); onClose() }} />}
          {onChangeJiraLink && <MenuItem icon="⌗" label="Change Jira link" onAction={() => { onChangeJiraLink(); onClose() }} />}
          {onAddTask && <MenuItem icon="+" label="Add task" onAction={() => { onAddTask(); onClose() }} />}
          <MenuItem icon="✎" label="Edit description" onAction={() => { onEditDesc(); onClose() }} />
          {onAddToFavourites && <MenuItem icon="★" label="Add to favourites" onAction={() => { onAddToFavourites(); onClose() }} />}
          {onRemoveFromFavourites && <MenuItem icon="☆" label="Remove from favourites" onAction={() => { onRemoveFromFavourites(); onClose() }} />}
          {onDuplicate && <MenuItem icon="⧉" label="Duplicate as new task" onAction={() => { onDuplicate(); onClose() }} />}
          {onRemoveFromTimer && <MenuItem icon="✕" label="Hide from Today" onAction={() => { onRemoveFromTimer(); onClose() }} />}
        </div>
        <div style={{ padding: '4px 0', borderBottom: '1px solid var(--border-subtle)' }}>
          <MenuItem icon="✕" label="Delete task" color="rgba(220,100,100,0.88)" onAction={() => { onDelete(); onClose() }} />
        </div>
        <div
          onMouseDown={onClose}
          style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '12px 16px', fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', cursor: 'pointer' }}
        >
          Cancel
        </div>
      </div>
    </>
  )
}

function JiraRow({ icon, jiraKey, name, onClick, onUnfav, onFav }: { icon: string; jiraKey: string; name: string; onClick: () => void; onUnfav?: () => void; onFav?: () => void }) {
  const [hovered, setHovered] = useState(false)
  return (
    <div
      style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 14px', cursor: 'pointer', background: hovered ? 'var(--bg-btn-subtle)' : 'transparent' }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onClick={onClick}
    >
      {icon && <span style={{ fontSize: 10, color: 'var(--text-muted)', flexShrink: 0 }}>{icon}</span>}
      <span style={{ fontSize: 8, fontWeight: 700, padding: '2px 5px', borderRadius: 99, background: 'var(--bg-btn-subtle)', border: '1px solid var(--border-entry)', color: 'var(--text-secondary)', flexShrink: 0 }}>
        {jiraKey}
      </span>
      <span style={{ fontSize: 11, flex: 1, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {name}
      </span>
      {onUnfav && (
        <button
          style={{ background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', fontSize: 11, padding: '0 2px', flexShrink: 0, lineHeight: 1, fontFamily: 'inherit' }}
          onClick={e => { e.stopPropagation(); onUnfav() }}
        >
          ★
        </button>
      )}
      {onFav && (
        <button
          style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', fontSize: 11, padding: '0 2px', flexShrink: 0, lineHeight: 1, fontFamily: 'inherit' }}
          onClick={e => { e.stopPropagation(); onFav() }}
        >
          ☆
        </button>
      )}
    </div>
  )
}

function RecentRow({ entry, selected, onToggle, clientColors }: { entry: TimeEntry; selected: boolean; onToggle: () => void; clientColors?: Record<string, number> }) {
  const [hovered, setHovered] = useState(false)
  const theme = (document.documentElement.getAttribute('data-theme') ?? 'dark') as 'dark' | 'light'
  return (
    <div
      style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 14px', cursor: 'pointer', background: hovered ? 'var(--bg-btn-subtle)' : 'transparent' }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onClick={onToggle}
    >
      <div style={{
        width: 16, height: 16, borderRadius: 4, flexShrink: 0, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10,
        border: selected ? '1.5px solid var(--accent-running-border)' : '1.5px solid var(--border-btn)',
        background: selected ? 'var(--accent-running-bg)' : 'var(--bg-btn-subtle)',
        color: 'var(--accent)',
      }}>
        {selected ? '✓' : ''}
      </div>
      <div style={{ flex: 1, overflow: 'hidden' }}>
        {(entry.clientName || entry.jiraKey || entry.isMeeting || entry.gcalEventId) && (
          <div style={{ display: 'flex', gap: 4, marginBottom: 3, alignItems: 'center', flexWrap: 'wrap' }}>
            {entry.clientName && (() => {
              const color = getClientColor(entry.clientName, clientColors, theme)
              return (
                <span style={{
                  fontSize: 9, fontWeight: 700, padding: '2px 7px', borderRadius: 99,
                  background: color ? color.bg : 'var(--bg-btn-subtle)',
                  border: `1px solid ${color ? color.border : 'var(--border-entry)'}`,
                  color: color ? color.text : 'var(--text-secondary)',
                  whiteSpace: 'nowrap', flexShrink: 0,
                }}>
                  {entry.clientName}
                </span>
              )
            })()}
            {entry.jiraKey && (
              <span style={{ fontSize: 9, fontWeight: 500, color: 'var(--text-muted)', letterSpacing: '0.02em', whiteSpace: 'nowrap' }}>
                {entry.jiraKey}
              </span>
            )}
            {(entry.isMeeting || entry.gcalEventId) && (
              entry.gcalMeetLink ? (
                <button
                  draggable={false}
                  onMouseDown={e => e.stopPropagation()}
                  onClick={(e) => { e.stopPropagation(); window.ltt?.openExternal(entry.gcalMeetLink!) }}
                  style={{
                    fontSize: 9, fontWeight: 600, padding: '3px 9px', borderRadius: 99,
                    background: 'transparent',
                    border: '1px solid var(--accent-meeting-border)',
                    color: 'var(--accent-meeting-text)',
                    cursor: 'pointer', fontFamily: 'inherit',
                    display: 'inline-flex', alignItems: 'center', gap: 4, whiteSpace: 'nowrap',
                  }}
                >
                  ▶ Join meeting
                </button>
              ) : (
                <span draggable={false} style={{
                  fontSize: 9, fontWeight: 700, padding: '2px 7px', borderRadius: 99,
                  background: 'transparent',
                  border: '1px solid var(--accent-meeting-border)',
                  color: 'var(--accent-meeting-text)',
                  letterSpacing: '0.02em', whiteSpace: 'nowrap',
                }}>
                  Meeting
                </span>
              )
            )}
          </div>
        )}
        <span style={{ fontSize: 11, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', display: 'block' }}>
          {entry.name}
        </span>
        {entry.jiraDesc && (
          <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {entry.jiraDesc}
          </div>
        )}
      </div>
    </div>
  )
}

function formatMeetingTime(ts: number): string {
  const d = new Date(ts)
  let hours = d.getHours()
  const minutes = d.getMinutes()
  const ampm = hours >= 12 ? 'PM' : 'AM'
  hours = hours % 12 || 12
  return `${hours}:${String(minutes).padStart(2, '0')} ${ampm}`
}

type GroupedItem =
  | { type: 'single'; entry: TimeEntry }
  | { type: 'group'; jiraKey: string; entries: TimeEntry[] }

export function TimerView({ standupOpen: standupOpenProp, onStandupClose, onSubviewChange }: {
  standupOpen?: boolean
  onStandupClose?: () => void
  /** Title of an open sub-screen (Standup, Send to Jira) for the main header; null when none. */
  onSubviewChange?: (title: string | null) => void
} = {}) {
  const ltt = useLtt()
  const { entries, patchEntry, deleteEntry, addEntry, updateEntry, updateEntries } = useEntries()
  const { timerState, liveMs, now, start, pause, stop, refresh: refreshTimer } = useTimer({ patchEntry })
  const { settings, updateSetting } = useSettings(entries)
  const theme = (document.documentElement.getAttribute('data-theme') ?? 'dark') as 'dark' | 'light'
  const [bulkSendOpen, setBulkSendOpen] = useState(false)
  const [standupOpenInternal, setStandupOpenInternal] = useState(false)
  const standupOpen = standupOpenProp === true ? true : standupOpenInternal
  const setStandupOpen = (v: boolean) => { setStandupOpenInternal(v); if (!v) onStandupClose?.() }
  useEffect(() => {
    onSubviewChange?.(standupOpen ? 'Standup' : bulkSendOpen ? 'Send to Jira' : null)
  }, [standupOpen, bulkSendOpen, onSubviewChange])
  useEffect(() => () => onSubviewChange?.(null), [onSubviewChange])
  const [addPanelOpen, setAddPanelOpen] = useState(false)
  const [addMode, setAddMode] = useState<'jira' | 'manual' | 'recent'>('jira')
  const [manualInput, setManualInput] = useState('')
  const [openMenuId, setOpenMenuId] = useState<number | null>(null)
  const [editingDescId, setEditingDescId] = useState<number | null>(null)
  const [localDesc, setLocalDesc] = useState('')
  const [linkJiraEntryId, setLinkJiraEntryId] = useState<number | null>(null)
  const [jiraQuery, setJiraQuery] = useState('')
  const [jiraResults, setJiraResults] = useState<{ key: string; summary: string }[]>([])
  const [jiraSearching, setJiraSearching] = useState(false)
  const jiraDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const escapeRef = useRef(false)
  const jiraProjectsRef = useRef<Map<string, string>>(new Map())
  const dragIdRef = useRef<number | null>(null)
  const dragOverIdRef = useRef<number | null>(null)
  const [dragOverId, setDragOverId] = useState<number | null>(null)
  const [dragOrderedEntries, setDragOrderedEntries] = useState<TimeEntry[] | null>(null)
  const [selectedRecent, setSelectedRecent] = useState<Set<string>>(new Set())
  const [activeSubTab, setActiveSubTab] = useState<'today' | 'tomorrow' | 'later'>('today')
  const [dragOverTab, setDragOverTab] = useState<'today' | 'tomorrow' | 'later' | null>(null)
  const dragTabTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [sendError, setSendError] = useState<string | null>(null)
  const [focusDescId, setFocusDescId] = useState<number | null>(null)
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set())
  const toggleGroup = (jiraKey: string) => setCollapsedGroups(prev => {
    const next = new Set(prev)
    next.has(jiraKey) ? next.delete(jiraKey) : next.add(jiraKey)
    return next
  })

  useEffect(() => {
    const needsProjects = (addPanelOpen && addMode === 'jira') || linkJiraEntryId !== null
    if (needsProjects && jiraProjectsRef.current.size === 0) {
      ltt.jiraGetProjects().then(projects => {
        const map = new Map<string, string>()
        for (const p of projects) map.set(p.key, p.name)
        jiraProjectsRef.current = map
      })
    }
  }, [addPanelOpen, addMode, linkJiraEntryId, ltt])

  const healedRef = useRef<Set<string>>(new Set())
  useEffect(() => {
    const withJira = entries.filter(e => e.jiraKey && !healedRef.current.has(e.jiraKey))
    if (withJira.length === 0) return
    const seen = new Set<string>()
    const toCheck = withJira.filter(e => { if (seen.has(e.jiraKey!)) return false; seen.add(e.jiraKey!); return true })
    toCheck.forEach(e => {
      healedRef.current.add(e.jiraKey!)
      ltt.jiraGetClientName(e.jiraKey!).then(name => {
        if (name && name !== e.clientName) {
          entries.filter(x => x.jiraKey === e.jiraKey && x.clientName !== name).forEach(x => {
            updateEntry({ ...x, clientName: name, updatedAt: new Date().toISOString() })
          })
        }
      }).catch(() => {})
    })
  }, [entries, ltt, patchEntry, updateEntry])

  const handleAddEntry = async () => {
    const name = manualInput.trim()
    if (!name) return
    const entry: TimeEntry = {
      id: newEntryId(),
      name,
      ms: 0,
      ts: Date.now(),
      jiraSent: false,
      untracked: false,
      carriedOver: false,
      removedFromTimer: false,
      deletedFromBulk: false,
      updatedAt: new Date().toISOString(),
      tab: activeSubTab,
    }
    await addEntry(entry)
    setManualInput('')
    setAddPanelOpen(false)
  }

  const handleStart = async (id: number) => {
    const prevSaved = await start(id)
    if (prevSaved) patchEntry(prevSaved.id, prevSaved.ms)
  }
  const handlePause = async () => {
    await pause()
  }

  const addTaskToJira = async (base: TimeEntry) => {
    const newEntry: TimeEntry = {
      id: newEntryId(),
      name: base.name,
      ms: 0,
      ts: Date.now(),
      jiraKey: base.jiraKey,
      jiraSummary: base.jiraSummary,
      clientName: base.clientName,
      jiraSent: false,
      untracked: false,
      carriedOver: false,
      removedFromTimer: false,
      deletedFromBulk: false,
      updatedAt: new Date().toISOString(),
      tab: base.tab ?? activeSubTab,
    }
    const saved = await addEntry(newEntry)
    focusDescription(saved)
  }

  // Focus a description input once it is rendered (Edit description, Add task)
  useEffect(() => {
    if (focusDescId === null) return
    const el = document.querySelector<HTMLInputElement>(`input[data-desc-id="${focusDescId}"]`)
    if (el) { el.focus(); setFocusDescId(null) }
  }, [focusDescId, entries, collapsedGroups, activeSubTab])

  const handleStartRef = useRef(handleStart)
  useEffect(() => { handleStartRef.current = handleStart })
  useEffect(() => {
    const handler = (...args: unknown[]) => {
      handleStartRef.current(parseInt(args[0] as string, 10))
    }
    ltt.on('start-tracking-from-notification', handler)
    return () => ltt.off('start-tracking-from-notification', handler)
  }, [ltt])
  const isFavourite = (jiraKey: string) => (settings?.jiraFavourites ?? []).some(f => f.jiraKey === jiraKey)

  const modifyFavourites = async (fn: (current: NonNullable<typeof settings>['jiraFavourites']) => NonNullable<typeof settings>['jiraFavourites'], label?: string) => {
    console.log('[FAV] called, label:', label)
    const latest = await ltt.getSettings()
    const current = latest?.jiraFavourites ?? []
    const next = fn(current)
    console.log('[FAV] new array:', JSON.stringify(next))
    updateSetting('jiraFavourites', next)
    await ltt.setSettings({ ...(latest ?? {}), jiraFavourites: next })
    const session = await ltt.getSession()
    if (session) {
      const userId = JSON.parse(atob(session.access_token.split('.')[1])).sub as string
      await ltt.pushSettings(userId)
    }
  }

  const todayEntries = todayTabEntries(entries, { manualTimerCleanup: settings?.manualTimerCleanup })

  const tomorrowEntries = entries.filter(e =>
    !e.removedFromTimer && !e.deletedFromBulk && e.tab === 'tomorrow'
  )
  const laterEntries = entries.filter(e =>
    !e.removedFromTimer && !e.deletedFromBulk && e.tab === 'later'
  )

  const orderedEntries = useMemo(() => {
    const source = activeSubTab === 'today' ? todayEntries : activeSubTab === 'tomorrow' ? tomorrowEntries : laterEntries
    return sortTabEntries(source, activeSubTab)
  }, [todayEntries, tomorrowEntries, laterEntries, activeSubTab])

  const reorderEntries = async (fromId: number | null, toId: number) => {
    if (fromId === null) return
    const draggedEntry = entries.find(e => e.id === fromId)
    if (draggedEntry && (draggedEntry.tab ?? 'today') !== activeSubTab) return
    const result = reorder(dragOrderedEntries ?? orderedEntries, fromId, toId)
    if (!result) return
    setDragOrderedEntries(result.order)
    // Renumber the whole tab (one request) so entries without a position (e.g. meetings) can't make it jump
    const updatedAt = new Date().toISOString()
    const changed = result.changed.flatMap(({ id, sortOrder }) => {
      const e = entries.find(x => x.id === id)
      return e ? [{ ...e, sortOrder, updatedAt }] : []
    })
    await updateEntries(changed)
    setDragOrderedEntries(null)
  }

  const groupedItems = useMemo((): GroupedItem[] => {
    const source = dragOrderedEntries ?? orderedEntries
    const seen = new Set<string>()
    const items: GroupedItem[] = []
    for (const entry of source) {
      if (!entry.jiraKey) { items.push({ type: 'single', entry }); continue }
      if (seen.has(entry.jiraKey)) continue
      const groupEntries = source.filter(e => e.jiraKey === entry.jiraKey)
      seen.add(entry.jiraKey)
      if (groupEntries.length === 1) items.push({ type: 'single', entry: groupEntries[0] })
      else items.push({ type: 'group', jiraKey: entry.jiraKey, entries: groupEntries })
    }
    return items
  }, [dragOrderedEntries, orderedEntries])

  const activeId = timerState?.activeEntryId ?? null
  const isRunning = timerState?.running ?? false
  const totalMs = totalWithLive(todayEntries, timerState, now)
  const menuEntry = openMenuId !== null ? (dragOrderedEntries ?? orderedEntries).find(e => e.id === openMenuId) ?? null : null

  /** Saves a manual time change; if this entry is on the timer, the timer continues from the new value. */
  const setEntryTime = async (entry: TimeEntry, newMs: number) => {
    await updateEntry({ ...entry, ms: newMs, updatedAt: new Date().toISOString() })
    if (timerState?.activeEntryId === entry.id) {
      await ltt.setTimerBase(entry.id, newMs)
      await refreshTimer()
    }
  }

  /** If `entry` is on the timer, stop it (saves its time) and return the entry with the saved ms. */
  const stopIfActive = async (entry: TimeEntry): Promise<TimeEntry> => {
    if (timerState?.activeEntryId !== entry.id) return entry
    const saved = await stop()
    if (!saved) return entry
    patchEntry(saved.id, saved.ms)
    return { ...entry, ms: saved.ms }
  }

  /** Moves an entry to another tab, at the bottom. Leaving Today stops its timer. */
  const moveEntryToTab = async (entry: TimeEntry, tab: 'today' | 'tomorrow' | 'later') => {
    if ((entry.tab ?? 'today') === tab) return
    const current = tab !== 'today' ? await stopIfActive(entry) : entry
    await updateEntry({ ...current, tab, sortOrder: nextSortOrder(entries), updatedAt: new Date().toISOString() })
  }

  /** Puts the cursor into an entry's description (expands its group if needed). */
  const focusDescription = (entry: TimeEntry) => {
    if (entry.jiraKey) setCollapsedGroups(prev => { const next = new Set(prev); next.delete(entry.jiraKey!); return next })
    setFocusDescId(entry.id)
  }

  const renderSingleEntry = (entry: TimeEntry, isFirst: boolean) => {
    const isActive = activeId === entry.id
    const isActiveRunning = isActive && isRunning
    const displayMs = isActiveRunning ? liveMs : entry.ms


    return (
      <div
        key={entry.id}
        draggable={true}
        onDragStart={() => { dragIdRef.current = entry.id }}
        onDragOver={e => { e.preventDefault(); dragOverIdRef.current = entry.id; setDragOverId(entry.id) }}
        onDragEnd={() => { setDragOverId(null); dragIdRef.current = null; dragOverIdRef.current = null }}
        onDrop={() => { reorderEntries(dragIdRef.current, entry.id); setDragOverTab(null) }}
        style={{
          padding: '8px 14px',
          borderTop: dragOverId === entry.id ? '2px solid rgba(100,160,255,0.6)' : isFirst ? 'none' : '1px solid var(--border-entry)',
          background: activeSubTab === 'today' && isActiveRunning ? 'var(--bg-entry-running)' : 'transparent',
          opacity: entry.jiraSent ? 0.5 : 1,
          cursor: 'grab',
        }}
      >
        {/* 2-column layout */}
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>

          {/* Left column: play button + entry body */}
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 7, flex: 1, minWidth: 0 }}>

            {/* Play button (today only) */}
            {activeSubTab === 'today' && (
              <button
                draggable={false}
                onMouseDown={e => e.stopPropagation()}
                onClick={entry.jiraSent ? undefined : () => isActiveRunning ? handlePause() : handleStart(entry.id)}
                style={{
                  width: 22,
                  height: 22,
                  borderRadius: '50%',
                  background: entry.jiraSent ? 'var(--bg-entry-running)' : isActiveRunning ? 'var(--accent-running-bg)' : 'var(--bg-btn-subtle)',
                  border: `1px solid ${entry.jiraSent ? 'var(--accent-running-border)' : isActiveRunning ? 'var(--accent-running-border)' : 'var(--border-btn)'}`,
                  color: entry.jiraSent || isActiveRunning ? 'var(--accent)' : 'var(--text-secondary)',
                  cursor: entry.jiraSent ? 'default' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                  fontSize: 8,
                  padding: 0,
                  marginTop: 2,
                }}
              >
                {entry.jiraSent ? '✓' : isActiveRunning ? '⏸' : '▶'}
              </button>
            )}

            {/* Entry body */}
            <div style={{ flex: 1, minWidth: 0 }}>

              {/* Badges row */}
              {(entry.clientName || entry.jiraKey || entry.isMeeting || entry.gcalEventId) && (
                <div style={{ display: 'flex', gap: 4, marginBottom: 4, flexWrap: 'wrap', alignItems: 'center' }}>
                  {entry.clientName && (() => {
                    const color = getClientColor(entry.clientName, settings?.clientColors, theme)
                    return (
                      <span draggable={false} style={{
                        fontSize: 9,
                        fontWeight: 700,
                        padding: '2px 7px',
                        borderRadius: 99,
                        background: color ? color.bg : 'var(--bg-btn-subtle)',
                        border: `1px solid ${color ? color.border : 'var(--border-entry)'}`,
                        color: color ? color.text : 'var(--text-secondary)',
                        whiteSpace: 'nowrap',
                      }}>
                        {entry.clientName}
                      </span>
                    )
                  })()}
                  {entry.jiraKey && (
                    <span draggable={false} style={{
                      fontSize: 9,
                      fontWeight: 500,
                      color: 'var(--text-muted)',
                      letterSpacing: '0.02em',
                      whiteSpace: 'nowrap',
                    }}>
                      {entry.jiraKey}
                    </span>
                  )}
                  {(entry.isMeeting || entry.gcalEventId) && (
                    entry.gcalMeetLink ? (
                      <button
                        draggable={false}
                        onMouseDown={e => e.stopPropagation()}
                        onClick={(e) => { e.stopPropagation(); window.ltt?.openExternal(entry.gcalMeetLink!) }}
                        style={{
                          fontSize: 9, fontWeight: 600, padding: '3px 9px', borderRadius: 99,
                          background: 'transparent',
                          border: '1px solid var(--accent-meeting-border)',
                          color: 'var(--accent-meeting-text)',
                          cursor: 'pointer', fontFamily: 'inherit',
                          display: 'inline-flex', alignItems: 'center', gap: 4, whiteSpace: 'nowrap',
                        }}
                      >
                        ▶ Join meeting · {formatMeetingTime(entry.ts)}
                      </button>
                    ) : (
                      <span draggable={false} style={{
                        fontSize: 9, fontWeight: 700, padding: '2px 7px', borderRadius: 99,
                        background: 'transparent',
                        border: '1px solid var(--accent-meeting-border)',
                        color: 'var(--accent-meeting-text)',
                        letterSpacing: '0.02em', whiteSpace: 'nowrap',
                      }}>
                        Meeting
                      </span>
                    )
                  )}
                </div>
              )}

              {/* Task name with pulse dot */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginBottom: 2, overflow: 'hidden' }}>
                {activeSubTab === 'today' && isActiveRunning && (
                  <div style={{
                    width: 6,
                    height: 6,
                    borderRadius: '50%',
                    background: 'var(--accent-pulse)',
                    flexShrink: 0,
                    animation: 'ltt-pulse 1.5s ease-in-out infinite',
                  }} />
                )}
                <span style={{
                  fontSize: 12,
                  fontWeight: 600,
                  flex: 1,
                  color: activeSubTab === 'today' && isActiveRunning ? 'var(--accent)' : 'var(--text-primary)',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}>
                  {entry.name}
                </span>
              </div>

              {/* Description */}
              <input
                type="text"
                className="desc-field"
                data-desc-id={entry.id}
                placeholder="Add description..."
                draggable={false}
                onMouseDown={e => e.stopPropagation()}
                value={editingDescId === entry.id ? localDesc : (entry.jiraDesc ?? '')}
                onFocus={() => { setEditingDescId(entry.id); setLocalDesc(entry.jiraDesc ?? '') }}
                onChange={e => setLocalDesc(e.target.value)}
                onBlur={() => {
                  if (!escapeRef.current && localDesc !== (entry.jiraDesc ?? '')) {
                    updateEntry({ ...entry, jiraDesc: localDesc, updatedAt: new Date().toISOString() })
                  }
                  escapeRef.current = false
                  setEditingDescId(null)
                }}
                onKeyDown={e => {
                  if (e.key === 'Enter') { e.preventDefault(); (e.currentTarget as HTMLInputElement).blur() }
                  if (e.key === 'Escape') { escapeRef.current = true; (e.currentTarget as HTMLInputElement).blur() }
                }}
                style={{
                  fontSize: 10,
                  color: editingDescId === entry.id ? 'var(--text-secondary)' : entry.jiraDesc ? 'var(--text-muted)' : 'var(--text-muted)',
                  outline: 'none',
                  cursor: 'text',
                  background: 'transparent',
                  border: 'none',
                  width: '100%',
                  boxSizing: 'border-box',
                  fontFamily: 'inherit',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  minHeight: '1.2em',
                  padding: 0,
                }}
              />
            </div>
          </div>

          {/* Right column: time (today only) + menu */}
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6, flexShrink: 0 }}>
            {activeSubTab === 'today' && (
              <span style={{
                fontSize: 11,
                fontWeight: 600,
                color: isActiveRunning ? 'var(--accent)' : 'var(--text-secondary)',
                fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Text", sans-serif',
                fontVariantNumeric: 'tabular-nums',
                letterSpacing: '0.02em',
              }}>
                {(displayMs > 0 || isActive) ? formatMs(displayMs) : null}
              </span>
            )}
            <EntryMenu
              open={openMenuId === entry.id}
              onOpen={() => setOpenMenuId(entry.id)}
              onClose={() => setOpenMenuId(null)}
            />
          </div>
        </div>
      </div>
    )
  }

  const renderGroupedEntryRow = (entry: TimeEntry) => {
    const isActive = activeId === entry.id
    const isActiveRunning = isActive && isRunning
    const displayMs = isActiveRunning ? liveMs : entry.ms
    return (
      <div
        key={entry.id}
        style={{
          padding: '8px 14px 8px 38px',
          display: 'flex', alignItems: 'center', gap: 9,
          borderTop: '1px solid var(--border-entry)',
          background: activeSubTab === 'today' && isActiveRunning ? 'var(--bg-entry-running)' : 'transparent',
          opacity: entry.jiraSent ? 0.5 : 1,
        }}
      >
        {activeSubTab === 'today' && (
          <button
            onMouseDown={e => e.stopPropagation()}
            onClick={entry.jiraSent ? undefined : () => isActiveRunning ? handlePause() : handleStart(entry.id)}
            style={{
              width: 22, height: 22, borderRadius: '50%',
              background: entry.jiraSent ? 'var(--bg-entry-running)' : isActiveRunning ? 'var(--accent-running-bg)' : 'var(--bg-btn-subtle)',
              border: `1px solid ${entry.jiraSent ? 'var(--accent-running-border)' : isActiveRunning ? 'var(--accent-running-border)' : 'var(--border-btn)'}`,
              color: entry.jiraSent || isActiveRunning ? 'var(--accent)' : 'var(--text-secondary)',
              cursor: entry.jiraSent ? 'default' : 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              flexShrink: 0, fontSize: 8, padding: 0,
            }}
          >
            {entry.jiraSent ? '✓' : isActiveRunning ? '⏸' : '▶'}
          </button>
        )}
        <div style={{ flex: 1, minWidth: 0 }}>
          {(entry.isMeeting || entry.gcalEventId) && (
            <div style={{ marginBottom: 3 }}>
              {entry.gcalMeetLink ? (
                <button
                  onMouseDown={e => e.stopPropagation()}
                  onClick={(e) => { e.stopPropagation(); window.ltt?.openExternal(entry.gcalMeetLink!) }}
                  style={{
                    fontSize: 9, fontWeight: 600, padding: '3px 9px', borderRadius: 99,
                    background: 'transparent', border: '1px solid var(--accent-meeting-border)',
                    color: 'var(--accent-meeting-text)', cursor: 'pointer', fontFamily: 'inherit',
                    display: 'inline-flex', alignItems: 'center', gap: 4, whiteSpace: 'nowrap',
                  }}
                >
                  ▶ Join meeting · {formatMeetingTime(entry.ts)}
                </button>
              ) : (
                <span style={{
                  fontSize: 9, fontWeight: 700, padding: '2px 7px', borderRadius: 99,
                  background: 'transparent', border: '1px solid var(--accent-meeting-border)',
                  color: 'var(--accent-meeting-text)', letterSpacing: '0.02em', whiteSpace: 'nowrap',
                }}>
                  Meeting
                </span>
              )}
            </div>
          )}
          <input
            type="text"
            className="desc-field"
            data-desc-id={entry.id}
            placeholder="Add description..."
            onMouseDown={e => e.stopPropagation()}
            value={editingDescId === entry.id ? localDesc : (entry.jiraDesc ?? '')}
            onFocus={() => { setEditingDescId(entry.id); setLocalDesc(entry.jiraDesc ?? '') }}
            onChange={e => setLocalDesc(e.target.value)}
            onBlur={() => {
              if (!escapeRef.current && localDesc !== (entry.jiraDesc ?? '')) {
                updateEntry({ ...entry, jiraDesc: localDesc, updatedAt: new Date().toISOString() })
              }
              escapeRef.current = false
              setEditingDescId(null)
            }}
            onKeyDown={e => {
              if (e.key === 'Enter') { e.preventDefault(); (e.currentTarget as HTMLInputElement).blur() }
              if (e.key === 'Escape') { escapeRef.current = true; (e.currentTarget as HTMLInputElement).blur() }
            }}
            style={{
              fontSize: 11,
              color: isActiveRunning ? 'var(--accent)' : (editingDescId === entry.id ? 'var(--text-secondary)' : 'var(--text-muted)'),
              outline: 'none', cursor: 'text', background: 'transparent', border: 'none',
              width: '100%', boxSizing: 'border-box', fontFamily: 'inherit',
              overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
              minHeight: '1.2em', padding: 0,
            }}
          />
        </div>
        {activeSubTab === 'today' && (
          <span style={{
            fontSize: 11, fontWeight: 600, color: isActiveRunning ? 'var(--accent)' : 'var(--text-secondary)',
            fontVariantNumeric: 'tabular-nums', flexShrink: 0,
          }}>
            {(displayMs > 0 || isActive) ? formatMs(displayMs) : null}
          </span>
        )}
        <EntryMenu
          open={openMenuId === entry.id}
          onOpen={() => setOpenMenuId(entry.id)}
          onClose={() => setOpenMenuId(null)}
        />
      </div>
    )
  }

  if (bulkSendOpen) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
        <BulkSendView
          entries={entries.filter(e => !e.tab || e.tab === 'today')}
          updateEntry={updateEntry}
          onBack={() => setBulkSendOpen(false)}
          onTimerStopped={() => { void refreshTimer() }}
        />
      </div>
    )
  }

  if (standupOpen) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
        <StandupView
          entries={entries.filter(e => !e.tab || e.tab === 'today')}
          todayEntries={sortTabEntries(todayEntries, 'today')}
          onBack={() => setStandupOpen(false)}
        />
      </div>
    )
  }

  return (
    <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
      <style>{`.desc-field::placeholder { color: var(--text-muted); }`}</style>

      {/* Sub-tab bar + add button */}
      {!addPanelOpen && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 14px', borderBottom: '1px solid var(--border-subtle)', overflow: 'visible' }}>
          <div style={{ display: 'flex', alignItems: 'flex-end' }}>
            {(['today', 'tomorrow', 'later'] as const).map(tab => (
              <button
                key={tab}
                onClick={() => { setActiveSubTab(tab); setAddPanelOpen(false) }}
                onDragOver={e => {
                  e.preventDefault()
                  setDragOverTab(tab)
                  if (dragTabTimerRef.current) clearTimeout(dragTabTimerRef.current)
                  dragTabTimerRef.current = setTimeout(() => { setActiveSubTab(tab) }, 600)
                }}
                onDragLeave={() => {
                  if (dragTabTimerRef.current) clearTimeout(dragTabTimerRef.current)
                  setDragOverTab(null)
                }}
                onDrop={async () => {
                  if (dragTabTimerRef.current) clearTimeout(dragTabTimerRef.current)
                  setDragOverTab(null)
                  const draggedId = dragIdRef.current
                  if (draggedId === null) return
                  const draggedEntry = entries.find(e => e.id === draggedId)
                  if (!draggedEntry) return
                  await moveEntryToTab(draggedEntry, tab)
                }}
                style={{
                  fontSize: 10,
                  padding: '11px 14px',
                  marginBottom: -2,
                  background: dragOverTab === tab ? 'var(--bg-btn-subtle)' : 'none',
                  borderRadius: dragOverTab === tab ? 6 : 0,
                  border: 'none',
                  borderBottom: activeSubTab === tab ? '2px solid var(--accent-tab)' : '2px solid transparent',
                  color: activeSubTab === tab ? 'var(--text-header)' : 'var(--text-muted)',
                  fontWeight: activeSubTab === tab ? 600 : 400,
                  fontFamily: 'inherit',
                  cursor: 'pointer',
                }}
              >
                {tab === 'today' ? 'Today' : tab === 'tomorrow' ? 'Tomorrow' : 'Later'}
              </button>
            ))}
          </div>
          <button
            aria-label="Add new task"
            onClick={() => setAddPanelOpen(true)}
            style={{ width: 20, height: 20, borderRadius: '50%', background: 'var(--bg-btn-subtle)', border: '1px solid var(--border-btn)', fontSize: 14, color: 'var(--text-secondary)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0, paddingBottom: 1, lineHeight: '1', fontFamily: 'inherit', flexShrink: 0 }}
          >
            +
          </button>
        </div>
      )}
      {/* Add panel */}
      {addPanelOpen && (
        <div className="ltt-panel-scroll" style={{ flex: 1, display: 'flex', flexDirection: 'column', overflowY: 'auto' }}>
          <style>{`.ltt-panel-scroll::-webkit-scrollbar { display: none; } .ltt-panel-scroll { scrollbar-width: none; } .ltt-jira-search::placeholder { color: var(--text-muted); } .ltt-manual-input::placeholder { color: var(--text-muted); }`}</style>

          {/* Mode tabs + close button */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)', flexShrink: 0 }}>
            <div style={{ display: 'flex', paddingLeft: 14 }}>
              {(['jira', 'manual', 'recent'] as const).map((mode) => (
                <button
                  key={mode}
                  onClick={() => { setAddMode(mode); setSelectedRecent(new Set()) }}
                  style={{
                    fontSize: 10,
                    padding: '11px 12px',
                    marginBottom: -1,
                    background: 'none',
                    border: 'none',
                    borderBottom: addMode === mode ? '2px solid var(--accent-tab)' : '2px solid transparent',
                    color: addMode === mode ? 'var(--text-header)' : 'var(--text-muted)',
                    fontWeight: addMode === mode ? 600 : 400,
                    cursor: 'pointer',
                    fontFamily: 'inherit',
                  }}
                >
                  {mode === 'jira' ? 'Jira task' : mode === 'manual' ? 'Manual' : 'Recent'}
                </button>
              ))}
            </div>
            <button
              onClick={() => { setAddPanelOpen(false); setSelectedRecent(new Set()) }}
              style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', fontSize: 14, padding: '0 14px', lineHeight: 1, fontFamily: 'inherit' }}
            >
              ×
            </button>
          </div>

          {/* Jira mode */}
          {addMode === 'jira' && (
            <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
              <div style={{ padding: '10px 14px 8px', flexShrink: 0 }}>
                <input
                  autoFocus
                  placeholder="Search Jira issues…"
                  value={jiraQuery}
                  onChange={e => {
                    const q = e.target.value
                    setJiraQuery(q)
                    if (jiraDebounceRef.current) clearTimeout(jiraDebounceRef.current)
                    if (!q.trim()) { setJiraResults([]); setJiraSearching(false); return }
                    setJiraSearching(true)
                    jiraDebounceRef.current = setTimeout(async () => {
                      const results = await ltt.jiraSearch(q)
                      setJiraResults(results)
                      setJiraSearching(false)
                    }, 300)
                  }}
                  className="ltt-jira-search"
                  style={{ width: '100%', boxSizing: 'border-box', background: 'var(--bg-input)', border: '1px solid var(--border-input)', borderRadius: 99, padding: '7px 12px', fontSize: 11, color: 'var(--text-primary)', outline: 'none', fontFamily: 'inherit' }}
                />
              </div>
              {jiraSearching && (
                <div style={{ fontSize: 10, color: 'var(--text-muted)', padding: '2px 14px 8px', textAlign: 'center' }}>
                  Searching…
                </div>
              )}
              {!jiraSearching && jiraQuery.trim() && jiraResults.length === 0 && (
                <div style={{ fontSize: 10, color: 'var(--text-muted)', padding: '2px 14px 8px', textAlign: 'center' }}>
                  No results
                </div>
              )}
              {!jiraSearching && jiraResults.length > 0 && (
                <div style={{ borderTop: '1px solid var(--border-entry)' }}>
                  {jiraResults.map(issue => {
                    const favs = settings?.jiraFavourites ?? []
                    const isFav = favs.some(f => f.jiraKey === issue.key)
                    return (
                    <JiraRow
                      key={issue.key}
                      icon="◈"
                      jiraKey={issue.key}
                      name={issue.summary}
                      onClick={async () => {
                        const clientName = undefined
                        const entry: TimeEntry = {
                          id: newEntryId(),
                          name: issue.summary,
                          ms: 0,
                          ts: Date.now(),
                          jiraKey: issue.key,
                          jiraSummary: issue.summary,
                          clientName,
                          jiraSent: false,
                          untracked: false,
                          carriedOver: false,
                          removedFromTimer: false,
                          deletedFromBulk: false,
                          updatedAt: new Date().toISOString(),
                          tab: activeSubTab,
                        }
                        const saved = await addEntry(entry)
                        setJiraQuery('')
                        setJiraResults([])
                        setAddPanelOpen(false)
                        ltt.jiraGetClientName(issue.key).then(name => {
                          if (name) updateEntry({ ...saved, clientName: name, updatedAt: new Date().toISOString() })
                        })
                      }}
                      onUnfav={isFav ? () => modifyFavourites(cur => (cur ?? []).filter(f => f.jiraKey !== issue.key), `remove:${issue.key}`) : undefined}
                      onFav={!isFav ? () => modifyFavourites(cur => [{ jiraKey: issue.key, jiraSummary: issue.summary, clientName: undefined }, ...(cur ?? [])] as NonNullable<typeof settings>['jiraFavourites'], `add:${issue.key}`) : undefined}
                    />
                    )
                  })}
                </div>
              )}
              {!jiraQuery.trim() && (() => {
                const favKeys = (settings?.jiraFavourites ?? []).filter(f => !!f?.jiraKey)
                const seenRecent = new Set<string>()
                const recentEntries = [...entries]
                  .filter(e => !!e.jiraKey)
                  .sort((a, b) => b.ts - a.ts)
                  .filter(e => { if (seenRecent.has(e.jiraKey!)) return false; seenRecent.add(e.jiraKey!); return true })
                  .slice(0, 30)
                const makeEntry = (jiraKey: string, name: string, jiraSummary: string | undefined): TimeEntry => ({
                  id: newEntryId(),
                  name,
                  ms: 0,
                  ts: Date.now(),
                  jiraKey,
                  jiraSummary,
                  clientName: undefined,
                  jiraSent: false,
                  untracked: false,
                  carriedOver: false,
                  removedFromTimer: false,
                  deletedFromBulk: false,
                  updatedAt: new Date().toISOString(),
                  tab: activeSubTab,
                })
                return (
                  <>
                    {favKeys.length > 0 && (
                      <div style={{ padding: '8px 0 0' }}>
                        <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: '0.08em', color: 'var(--text-muted)', textTransform: 'uppercase', padding: '0 14px 5px' }}>
                          ★ Favourites
                        </div>
                        {favKeys.map(fav => (
                          <JiraRow
                            key={fav.jiraKey}
                            icon=""
                            jiraKey={fav.jiraKey}
                            name={fav.jiraSummary ?? fav.jiraKey}
                            onClick={async () => {
                              const saved = await addEntry(makeEntry(fav.jiraKey, fav.jiraSummary ?? fav.jiraKey, fav.jiraSummary))
                              setAddPanelOpen(false)
                              ltt.jiraGetClientName(fav.jiraKey).then(name => {
                                if (name) updateEntry({ ...saved, clientName: name, updatedAt: new Date().toISOString() })
                              })
                            }}
                            onUnfav={() => modifyFavourites(cur => (cur ?? []).filter(f => f.jiraKey !== fav.jiraKey), `remove-fav:${fav.jiraKey}`)}
                          />
                        ))}
                      </div>
                    )}
                    {recentEntries.length > 0 && (
                      <div style={{ borderTop: '1px solid var(--border-entry)', marginTop: 4 }}>
                        <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: '0.08em', color: 'rgba(255,255,255,0.22)', textTransform: 'uppercase', padding: '0 14px 5px', marginTop: 8 }}>
                          ◷ Recent
                        </div>
                        {recentEntries.map(e => (
                          <JiraRow
                            key={e.jiraKey}
                            icon=""
                            jiraKey={e.jiraKey!}
                            name={e.jiraSummary ?? e.name}
                            onClick={async () => {
                              const saved = await addEntry(makeEntry(e.jiraKey!, e.jiraSummary ?? e.name, e.jiraSummary))
                              setAddPanelOpen(false)
                              ltt.jiraGetClientName(e.jiraKey!).then(name => {
                                if (name) updateEntry({ ...saved, clientName: name, updatedAt: new Date().toISOString() })
                              })
                            }}
                          />
                        ))}
                      </div>
                    )}
                  </>
                )
              })()}
            </div>
          )}

          {/* Manual mode */}
          {addMode === 'manual' && (
            <div style={{ display: 'flex', gap: 6, padding: '10px 14px 8px' }}>
              <input
                value={manualInput}
                onChange={e => setManualInput(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') handleAddEntry() }}
                placeholder="Task name…"
                className="ltt-manual-input"
                style={{ flex: 1, background: 'var(--bg-input)', border: '1px solid var(--border-input)', borderRadius: 99, padding: '7px 12px', fontSize: 11, color: 'var(--text-primary)', outline: 'none', fontFamily: 'inherit' }}
              />
              <button
                onClick={handleAddEntry}
                style={{ fontSize: 10, padding: '6px 12px', borderRadius: 99, background: 'var(--bg-btn-subtle)', border: '1px solid var(--border-btn)', color: 'var(--text-header)', cursor: 'pointer', fontFamily: 'inherit' }}
              >
                Add
              </button>
            </div>
          )}

          {/* Recent mode */}
          {addMode === 'recent' && (() => {
            const seen = new Set<string>()
            const recent = [...entries]
              .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
              .filter(e => {
                const key = `${e.name}||${e.jiraDesc ?? ''}`
                if (seen.has(key)) return false
                seen.add(key)
                return true
              })
              .slice(0, 30)
            const handleAddSelected = async () => {
              const toAdd = recent.filter(e => selectedRecent.has(`${e.name}||${e.jiraDesc ?? ''}`))
              for (const e of toAdd) {
                await addEntry({
                  id: newEntryId(),
                  name: e.name,
                  ms: 0,
                  ts: Date.now(),
                  jiraKey: e.jiraKey,
                  jiraSummary: e.jiraSummary,
                  jiraDesc: e.jiraDesc,
                  clientName: e.clientName,
                  jiraSent: false,
                  untracked: false,
                  carriedOver: false,
                  removedFromTimer: false,
                  deletedFromBulk: false,
                  updatedAt: new Date().toISOString(),
                  tab: activeSubTab,
                })
              }
              setSelectedRecent(new Set())
              setAddPanelOpen(false)
            }
            return recent.length === 0 ? (
              <div style={{ padding: '12px 14px', fontSize: 11, color: 'var(--text-muted)', textAlign: 'center' }}>
                No recent entries
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <div>
                  {recent.map(e => {
                    const key = `${e.name}||${e.jiraDesc ?? ''}`
                    return (
                      <RecentRow
                        key={`${key}||${e.id}`}
                        entry={e}
                        selected={selectedRecent.has(key)}
                        clientColors={settings?.clientColors}
                        onToggle={() => setSelectedRecent(prev => {
                          const next = new Set(prev)
                          next.has(key) ? next.delete(key) : next.add(key)
                          return next
                        })}
                      />
                    )
                  })}
                </div>
                {selectedRecent.size > 0 && (
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '7px 14px', borderTop: '1px solid var(--border-subtle)', background: 'var(--bg-overlay)', position: 'sticky', bottom: 0, flexShrink: 0 }}>
                    <span style={{ fontSize: 9, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                      {selectedRecent.size} selected
                    </span>
                    <button
                      onClick={handleAddSelected}
                      style={{ fontSize: 11, fontWeight: 700, padding: '5px 14px', borderRadius: 99, background: 'var(--accent-jira-bg)', border: '1px solid var(--accent-jira-border)', color: 'var(--accent-jira-text)', cursor: 'pointer', fontFamily: 'inherit' }}
                    >
                      Add
                    </button>
                  </div>
                )}
              </div>
            )
          })()}
        </div>
      )}

      {/* Entry list */}
      <div style={{ flex: 1, overflowY: 'auto', display: addPanelOpen ? 'none' : 'flex', flexDirection: 'column', paddingTop: 6 }}>
        {orderedEntries.length === 0 && (
          <div style={{ color: 'rgba(255,255,255,0.22)', fontSize: 12, padding: '28px 16px', textAlign: 'center' }}>
            {activeSubTab === 'today' ? 'No entries today' : activeSubTab === 'tomorrow' ? 'No tasks for tomorrow yet.' : 'No backlog tasks yet. Add tasks you want to work on later.'}
          </div>
        )}
        {groupedItems.map((item, itemIndex) => {
          if (item.type === 'single') {
            return renderSingleEntry(item.entry, itemIndex === 0)
          }
          const { jiraKey, entries: groupEntries } = item
          const isCollapsed = collapsedGroups.has(jiraKey)
          const first = groupEntries[0]
          const clientColor = first.clientName ? getClientColor(first.clientName, settings?.clientColors, theme) : null
          return (
            <div
              key={`group-${jiraKey}`}
              draggable={true}
              onDragStart={() => { dragIdRef.current = first.id }}
              onDragOver={e => { e.preventDefault(); dragOverIdRef.current = first.id; setDragOverId(first.id) }}
              onDragEnd={() => { setDragOverId(null); dragIdRef.current = null; dragOverIdRef.current = null }}
              onDrop={() => { reorderEntries(dragIdRef.current, first.id); setDragOverTab(null) }}
              style={{
                borderTop: dragOverId === first.id ? '2px solid rgba(100,160,255,0.6)' : itemIndex === 0 ? 'none' : '1px solid var(--border-entry)',
                cursor: 'grab',
              }}
            >
              {/* Group header */}
              <div
                onClick={() => toggleGroup(jiraKey)}
                style={{ padding: '9px 14px', display: 'flex', alignItems: 'center', gap: 9, cursor: 'pointer' }}
              >
                <button
                  draggable={false}
                  onMouseDown={e => e.stopPropagation()}
                  style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: 0, fontSize: 10, display: 'flex', alignItems: 'center', flexShrink: 0 }}
                >
                  {isCollapsed ? '▶' : '▼'}
                </button>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', gap: 4, marginBottom: 3, flexWrap: 'wrap', alignItems: 'center' }}>
                    {first.clientName && (
                      <span style={{
                        fontSize: 9, fontWeight: 700, padding: '2px 7px', borderRadius: 99,
                        background: clientColor ? clientColor.bg : 'var(--bg-btn-subtle)',
                        border: `1px solid ${clientColor ? clientColor.border : 'var(--border-entry)'}`,
                        color: clientColor ? clientColor.text : 'var(--text-secondary)',
                        whiteSpace: 'nowrap',
                      }}>
                        {first.clientName}
                      </span>
                    )}
                    <span style={{ fontSize: 9, fontWeight: 500, color: 'var(--text-muted)', letterSpacing: '0.02em', whiteSpace: 'nowrap' }}>
                      {jiraKey}
                    </span>
                  </div>
                  <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {first.jiraSummary ?? first.name}
                  </div>
                </div>
                <button
                  draggable={false}
                  onMouseDown={e => e.stopPropagation()}
                  onClick={(e) => { e.stopPropagation(); addTaskToJira(first) }}
                  style={{
                    width: 20, height: 20, borderRadius: '50%',
                    background: 'var(--bg-btn-subtle)', border: '1px solid var(--border-btn)',
                    color: 'var(--text-secondary)', cursor: 'pointer',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: 13, padding: 0, paddingBottom: 1, lineHeight: '1',
                    fontFamily: 'inherit', flexShrink: 0,
                  }}
                >
                  +
                </button>
              </div>
              {/* Entry rows (only when expanded) */}
              {!isCollapsed && groupEntries.map(entry => renderGroupedEntryRow(entry))}
            </div>
          )
        })}
      </div>

      {sendError && <ErrorNote message={sendError} onDismiss={() => setSendError(null)} />}

      {/* Footer */}
      {activeSubTab === 'today' && <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '9px 14px',
        borderTop: '1px solid var(--border-subtle)',
      }}>
        <span style={{
          fontSize: 9,
          fontWeight: 700,
          letterSpacing: '0.06em',
          textTransform: 'uppercase',
          color: 'var(--text-muted)',
        }}>
          Total Today
        </span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            onClick={() => setBulkSendOpen(true)}
            style={{
              fontSize: 9,
              padding: '3px 7px',
              borderRadius: 99,
              background: 'var(--accent-jira-bg)',
              border: '1px solid var(--accent-jira-border)',
              color: 'var(--accent-jira-text)',
              cursor: 'pointer',
              fontFamily: 'inherit',
              fontWeight: 600,
            }}>
            ↑ Jira
          </button>
          <button
            onClick={() => setStandupOpen(true)}
            style={{
              fontSize: 9,
              padding: '3px 7px',
              borderRadius: 99,
              background: 'var(--bg-btn-subtle)',
              border: '1px solid var(--border-btn)',
              color: 'var(--text-secondary)',
              cursor: 'pointer',
              fontFamily: 'inherit',
              fontWeight: 600,
            }}>
            Standup
          </button>
          <span style={{
            fontSize: 13,
            fontWeight: 700,
            color: 'var(--text-header)',
            fontVariantNumeric: 'tabular-nums',
          }}>
            {formatMsHHMM(totalMs)}
          </span>
        </div>
      </div>}

      <BottomSheet
        open={openMenuId !== null}
        onClose={() => setOpenMenuId(null)}
        ms={menuEntry ? (menuEntry.id === activeId ? liveMs : menuEntry.ms) : 0}
        currentTab={activeSubTab}
        onDelete={async () => {
          if (!menuEntry) return
          await stopIfActive(menuEntry)
          await deleteEntry(menuEntry.id)
        }}
        onEditDesc={() => { if (menuEntry) focusDescription(menuEntry) }}
        // Time edits: not for tasks already sent to Jira (the worklog would no longer match)
        onAddTime={menuEntry && !menuEntry.jiraSent ? async (added) => {
          const isActive = timerState?.activeEntryId === menuEntry.id
          await setEntryTime(menuEntry, (isActive ? liveMs : menuEntry.ms) + added)
        } : undefined}
        onEditTime={menuEntry && !menuEntry.jiraSent ? async (newMs) => { await setEntryTime(menuEntry, newMs) } : undefined}
        onAddTask={menuEntry?.jiraKey ? () => addTaskToJira(menuEntry) : undefined}
        onAddToFavourites={menuEntry?.jiraKey && !isFavourite(menuEntry.jiraKey) ? () => modifyFavourites(cur =>
          [{ jiraKey: menuEntry.jiraKey!, jiraSummary: menuEntry.jiraSummary, clientName: menuEntry.clientName }, ...(cur ?? [])] as NonNullable<typeof settings>['jiraFavourites'],
        `add-entry:${menuEntry.jiraKey}`) : undefined}
        onRemoveFromFavourites={menuEntry?.jiraKey && isFavourite(menuEntry.jiraKey) ? () => modifyFavourites(cur =>
          (cur ?? []).filter(f => f.jiraKey !== menuEntry.jiraKey), `remove-entry:${menuEntry.jiraKey}`) : undefined}
        // Send: needs a Jira key and time, and not sent yet (sending twice would duplicate the worklog)
        onSendToJira={menuEntry?.jiraKey && !menuEntry.jiraSent && (menuEntry.ms > 0 || menuEntry.id === activeId) ? async () => {
          setSendError(null)
          const current = await stopIfActive(menuEntry)
          if (current.ms <= 0) return
          const result = await ltt.jiraLogTime(current.jiraKey!, current.ms, current.jiraDesc, worklogStarted(current))
          if (result.success) await updateEntry({ ...current, jiraSent: true, updatedAt: new Date().toISOString() })
          else setSendError(`Couldn't send ${current.jiraKey} to Jira: ${jiraErrorText(result.error)}.`)
        } : undefined}
        onLinkToJira={menuEntry && !menuEntry.jiraKey ? () => { setLinkJiraEntryId(menuEntry.id); setJiraQuery(''); setJiraResults([]) } : undefined}
        // Not after sending: the worklog is already on the old issue
        onChangeJiraLink={menuEntry?.jiraKey && !menuEntry.jiraSent ? () => { setLinkJiraEntryId(menuEntry.id); setJiraQuery(''); setJiraResults([]) } : undefined}
        // "Hide from Today" only makes sense on Today (Tomorrow/Later have no timer; use Delete)
        onRemoveFromTimer={menuEntry && activeSubTab === 'today' ? async () => {
          const current = await stopIfActive(menuEntry)
          await updateEntry({ ...current, removedFromTimer: true, updatedAt: new Date().toISOString() })
        } : undefined}
        onDuplicate={menuEntry ? () => addEntry({
          id: newEntryId(),
          name: menuEntry.name,
          ms: 0,
          ts: Date.now(),
          jiraKey: menuEntry.jiraKey,
          jiraSummary: menuEntry.jiraSummary,
          jiraDesc: menuEntry.jiraDesc,
          clientName: menuEntry.clientName,
          jiraSent: false,
          untracked: false,
          carriedOver: false,
          removedFromTimer: false,
          deletedFromBulk: false,
          updatedAt: new Date().toISOString(),
          tab: menuEntry.tab ?? 'today',
        }) : undefined}
        onMoveTo={menuEntry ? (tab) => moveEntryToTab(menuEntry, tab) : undefined}
      />

      {/* Link to Jira modal */}
      {linkJiraEntryId !== null && (() => {
        const linkEntry = entries.find(e => e.id === linkJiraEntryId)
        if (!linkEntry) return null

        const closeLinkModal = () => { setLinkJiraEntryId(null); setJiraQuery(''); setJiraResults([]) }

        const handleLinkPick = async (issue: { key: string; summary: string }) => {
          const clientName = undefined
          const updated = {
            ...linkEntry,
            name: issue.summary,
            jiraKey: issue.key,
            jiraSummary: issue.summary,
            jiraDesc: linkEntry.jiraDesc || linkEntry.name,
            clientName,
            updatedAt: new Date().toISOString(),
          }
          await updateEntry(updated)
          closeLinkModal()
          ltt.jiraGetClientName(issue.key).then(name => {
            if (name) updateEntry({ ...updated, clientName: name, updatedAt: new Date().toISOString() })
          })
        }

        const favKeys = (settings?.jiraFavourites ?? []).filter(f => !!f?.jiraKey)
        const seenRecent = new Set<string>()
        const recentEntries = [...entries]
          .filter(e => !!e.jiraKey)
          .sort((a, b) => b.ts - a.ts)
          .filter(e => { if (seenRecent.has(e.jiraKey!)) return false; seenRecent.add(e.jiraKey!); return true })
          .slice(0, 30)

        return (
          <div
            style={{ position: 'fixed', inset: 0, zIndex: 200, background: 'rgba(0,0,0,0.55)', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end' }}
            onMouseDown={closeLinkModal}
          >
            <style>{`.ltt-jira-search::placeholder { color: var(--text-muted); }`}</style>
            <div
              style={{ background: 'var(--bg-overlay)', borderTop: '1px solid var(--border-subtle)', display: 'flex', flexDirection: 'column', maxHeight: '80%' }}
              onMouseDown={e => e.stopPropagation()}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px 6px', flexShrink: 0 }}>
                <span style={{ fontSize: 9, fontWeight: 700, letterSpacing: '0.08em', color: 'var(--text-muted)', textTransform: 'uppercase' }}>{linkEntry.jiraKey ? 'Change Jira link' : 'Link to Jira'}</span>
                <button onMouseDown={closeLinkModal} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', fontSize: 14, padding: 0, lineHeight: 1, fontFamily: 'inherit' }}>×</button>
              </div>
              <div style={{ padding: '4px 14px 8px', flexShrink: 0 }}>
                <input
                  autoFocus
                  placeholder="Search Jira issues…"
                  value={jiraQuery}
                  onChange={e => {
                    const q = e.target.value
                    setJiraQuery(q)
                    if (jiraDebounceRef.current) clearTimeout(jiraDebounceRef.current)
                    if (!q.trim()) { setJiraResults([]); setJiraSearching(false); return }
                    setJiraSearching(true)
                    jiraDebounceRef.current = setTimeout(async () => {
                      const results = await ltt.jiraSearch(q)
                      setJiraResults(results)
                      setJiraSearching(false)
                    }, 300)
                  }}
                  className="ltt-jira-search"
                  style={{ width: '100%', boxSizing: 'border-box', background: 'var(--bg-input)', border: '1px solid var(--border-input)', borderRadius: 99, padding: '7px 12px', fontSize: 11, color: 'var(--text-primary)', outline: 'none', fontFamily: 'inherit' }}
                />
              </div>
              <div className="ltt-panel-scroll" style={{ overflowY: 'auto', flexShrink: 1 }}>
                {jiraSearching && <div style={{ fontSize: 10, color: 'var(--text-muted)', padding: '2px 14px 8px', textAlign: 'center' }}>Searching…</div>}
                {!jiraSearching && jiraQuery.trim() && jiraResults.length === 0 && <div style={{ fontSize: 10, color: 'var(--text-muted)', padding: '2px 14px 8px', textAlign: 'center' }}>No results</div>}
                {!jiraSearching && jiraResults.length > 0 && (
                  <div style={{ borderTop: '1px solid var(--border-entry)' }}>
                    {jiraResults.map(issue => {
                      const favs = settings?.jiraFavourites ?? []
                      const isFav = favs.some(f => f.jiraKey === issue.key)
                      return (
                        <JiraRow key={issue.key} icon="◈" jiraKey={issue.key} name={issue.summary}
                          onClick={() => handleLinkPick(issue)}
                          onUnfav={isFav ? () => modifyFavourites(cur => (cur ?? []).filter(f => f.jiraKey !== issue.key), `modal-remove:${issue.key}`) : undefined}
                          onFav={!isFav ? () => modifyFavourites(cur => [{ jiraKey: issue.key, jiraSummary: issue.summary, clientName: undefined }, ...(cur ?? [])] as NonNullable<typeof settings>['jiraFavourites'], `modal-add:${issue.key}`) : undefined}
                        />
                      )
                    })}
                  </div>
                )}
                {!jiraQuery.trim() && (
                  <>
                    {favKeys.length > 0 && (
                      <div style={{ padding: '8px 0 0' }}>
                        <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: '0.08em', color: 'var(--text-muted)', textTransform: 'uppercase', padding: '0 14px 5px' }}>★ Favourites</div>
                        {favKeys.map(fav => (
                          <JiraRow key={fav.jiraKey} icon="" jiraKey={fav.jiraKey} name={fav.jiraSummary ?? fav.jiraKey}
                            onClick={() => handleLinkPick({ key: fav.jiraKey, summary: fav.jiraSummary ?? fav.jiraKey })} />
                        ))}
                      </div>
                    )}
                    {recentEntries.length > 0 && (
                      <div style={{ borderTop: favKeys.length > 0 ? '1px solid var(--border-entry)' : 'none', marginTop: favKeys.length > 0 ? 4 : 0 }}>
                        <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: '0.08em', color: 'var(--text-muted)', textTransform: 'uppercase', padding: '0 14px 5px', marginTop: 8 }}>◷ Recent</div>
                        {recentEntries.map(e => (
                          <JiraRow key={e.jiraKey} icon="" jiraKey={e.jiraKey!} name={e.jiraSummary ?? e.name}
                            onClick={() => handleLinkPick({ key: e.jiraKey!, summary: e.jiraSummary ?? e.name })} />
                        ))}
                      </div>
                    )}
                    {favKeys.length === 0 && recentEntries.length === 0 && (
                      <div style={{ fontSize: 10, color: 'var(--text-muted)', padding: '12px 14px', textAlign: 'center' }}>No favourites or recent Jira tasks</div>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        )
      })()}

    </div>
  )
}
