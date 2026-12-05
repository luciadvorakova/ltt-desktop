import { useState, useRef, useEffect } from 'react'
import { useLtt } from '../hooks/useLtt'
import { useSettings } from '../hooks/useSettings'
import type { TimeEntry } from '../../../types/index'
import { localDateStr, previousWorkingDay } from '../../../shared/dates'
import { standupAccomplished } from '../../../shared/entries'
import { ErrorNote } from './ErrorNote'
import { STANDUP_CHANNEL } from '../../../shared/standup'


function formatEntry(e: TimeEntry): string {
  const prefix = e.clientName ?? (e.jiraKey ? (e.jiraSummary ?? e.name) : e.name)
  const desc = e.jiraDesc?.trim()
  return desc ? `${prefix} - ${desc}` : prefix
}


function StandupCard({ text, onChange, checked, onToggle, onDragStart, onDragOver, onDrop, dragOver, autoFocus }: {
  text: string
  onChange: (text: string) => void
  checked: boolean
  onToggle: () => void
  onDragStart: () => void
  onDragOver: (e: React.DragEvent) => void
  onDrop: () => void
  dragOver: boolean
  autoFocus?: boolean
}) {
  return (
    <div
      draggable
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
      style={{
        display: 'flex', alignItems: 'center', gap: 6,
        background: 'var(--bg-btn-subtle)',
        border: dragOver ? '1px solid rgba(100,160,255,0.6)' : '1px solid var(--border-entry)',
        borderTop: dragOver ? '2px solid rgba(100,160,255,0.6)' : undefined,
        borderRadius: 8, padding: '6px 8px', marginBottom: 4,
        opacity: checked ? 1 : 0.4,
        cursor: 'grab',
      }}
    >
      <div
        onClick={onToggle}
        style={{
          width: 16, height: 16, borderRadius: 4, flexShrink: 0, cursor: 'pointer',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          border: checked ? '1.5px solid var(--accent-running-border)' : '1.5px solid var(--border-btn)',
          background: checked ? 'var(--accent-running-bg)' : 'var(--bg-btn-subtle)',
        }}
      >
        {checked && <span style={{ fontSize: 9, fontWeight: 700, color: 'var(--accent)', lineHeight: 1 }}>✓</span>}
      </div>
      <input
        type="text"
        autoFocus={autoFocus}
        value={text}
        onChange={e => onChange(e.target.value)}
        style={{ fontSize: 11, color: checked ? 'var(--text-primary)' : 'var(--text-secondary)', flex: 1, outline: 'none', background: 'transparent', border: 'none', fontFamily: 'inherit' }}
      />
    </div>
  )
}

function CardList({ cards, setCards, onCheckedCardsChange }: {
  cards: string[]
  setCards: (fn: (prev: string[]) => string[]) => void
  onCheckedCardsChange: (checkedCards: string[]) => void
}) {
  const dragIndexRef = useRef<number | null>(null)
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null)
  const [autoFocusIndex, setAutoFocusIndex] = useState<number | null>(null)
  const [checkedIndices, setCheckedIndices] = useState<Set<number>>(() => new Set(cards.map((_, i) => i)))

  const notifyParent = (nextCards: string[], nextChecked: Set<number>) => {
    onCheckedCardsChange(nextCards.filter((c, i) => nextChecked.has(i) && c.trim()))
  }

  const handleDrop = (toIndex: number) => {
    const fromIndex = dragIndexRef.current
    if (fromIndex === null || fromIndex === toIndex) { setDragOverIndex(null); return }
    setCards(prev => {
      const next = [...prev]
      const [moved] = next.splice(fromIndex, 1)
      next.splice(toIndex, 0, moved)
      // Remap checked indices to follow the moved card
      setCheckedIndices(prevChecked => {
        const arr = prev.map((_, i) => prevChecked.has(i))
        const [movedChecked] = arr.splice(fromIndex, 1)
        arr.splice(toIndex, 0, movedChecked)
        const nextChecked = new Set(arr.map((c, i) => c ? i : -1).filter(i => i >= 0))
        notifyParent(next, nextChecked)
        return nextChecked
      })
      return next
    })
    dragIndexRef.current = null
    setDragOverIndex(null)
  }

  const toggle = (i: number) => {
    setCheckedIndices(prev => {
      const next = new Set(prev)
      next.has(i) ? next.delete(i) : next.add(i)
      notifyParent(cards, next)
      return next
    })
  }

  const handleChange = (i: number, val: string) => {
    setCards(prev => {
      const next = prev.map((c, j) => j === i ? val : c)
      notifyParent(next, checkedIndices)
      return next
    })
  }

  const handleAdd = () => {
    const newIndex = cards.length
    setCards(prev => [...prev, ''])
    setCheckedIndices(prev => {
      const next = new Set([...prev, newIndex])
      notifyParent([...cards, ''], next)
      return next
    })
    setAutoFocusIndex(newIndex)
  }

  return (
    <div>
      {cards.map((text, i) => (
        <StandupCard
          key={i}
          text={text}
          checked={checkedIndices.has(i)}
          onToggle={() => toggle(i)}
          autoFocus={autoFocusIndex === i}
          onChange={val => handleChange(i, val)}
          onDragStart={() => { dragIndexRef.current = i; setDragOverIndex(null) }}
          onDragOver={e => { e.preventDefault(); setDragOverIndex(i) }}
          onDrop={() => handleDrop(i)}
          dragOver={dragOverIndex === i}
        />
      ))}
      <div
        onClick={handleAdd}
        style={{
          border: '1px dashed var(--border-btn)', borderRadius: 8, padding: '6px 8px',
          background: 'var(--bg-btn-subtle)', cursor: 'pointer',
          display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5,
          fontSize: 10, color: 'var(--text-muted)',
        }}
      >
        <span style={{ fontSize: 13, lineHeight: 1 }}>+</span>
        <span>Add task</span>
      </div>
    </div>
  )
}

/**
 * `entries`: all Today-tab entries (source for "I accomplished").
 * `todayEntries`: exactly what the Today tab shows, in its order ("I will work on").
 */
export function StandupView({ entries, todayEntries, onBack }: { entries: TimeEntry[]; todayEntries: TimeEntry[]; onBack: () => void }) {
  const ltt = useLtt()
  const [trackedDays, setTrackedDays] = useState<Record<string, string[]> | null>(null)
  useEffect(() => { ltt.getTrackedDays().then(setTrackedDays).catch(() => setTrackedDays({})) }, [ltt])
  if (!trackedDays) return null
  return <StandupForm entries={entries} todayEntries={todayEntries} trackedDays={trackedDays} onBack={onBack} />
}

function StandupForm({ entries, todayEntries, trackedDays, onBack }: {
  entries: TimeEntry[]; todayEntries: TimeEntry[]; trackedDays: Record<string, string[]>; onBack: () => void
}) {
  const ltt = useLtt()
  const { settings, updateSetting } = useSettings()

  const channel = STANDUP_CHANNEL
  const userId = settings?.slackUserId ?? ''

  // Tracked on the previous working day (also if tracking continued today).
  // lastTrackedDate/trackedDays only — never the creation date, which would include planned-but-untracked tasks.
  const previousEntries = standupAccomplished(entries, previousWorkingDay(), trackedDays)

  const [accomplishedCards, setAccomplishedCards] = useState<string[]>(() => previousEntries.map(formatEntry))
  const [workingOnCards, setWorkingOnCards]       = useState<string[]>(() => todayEntries.map(formatEntry))
  const [checkedAccomplished, setCheckedAccomplished] = useState<string[]>(() => previousEntries.map(formatEntry))
  const [checkedWorkingOn, setCheckedWorkingOn]       = useState<string[]>(() => todayEntries.map(formatEntry))
  const [problems, setProblems]                   = useState('')
  const [share, setShare]                         = useState('')
  const [sending, setSending]                     = useState(false)
  const [error, setError]                         = useState<string | null>(null)

  const handleSend = async () => {
    if (sending) return
    setSending(true)
    setError(null)
    const accomplished = checkedAccomplished.join('\n')
    const workingOn = checkedWorkingOn.join('\n')
    const result = await ltt.slackSendStandup({ channel, userId, accomplished, workingOn, problems, share })
    setSending(false)
    if (!result.success) {
      // Keep everything typed so the user can retry
      setError(`Couldn't send the standup to Slack (${result.error ?? 'unknown error'}). Try again.`)
      return
    }
    await updateSetting('lastStandupDate', localDateStr())
    window.dispatchEvent(new CustomEvent('standup-sent'))
    window.ltt?.standupSent()
    onBack()
  }

  const taStyle: React.CSSProperties = {
    width: '100%',
    background: 'var(--bg-btn-subtle)',
    border: '1px solid var(--border-entry)',
    borderRadius: 10,
    color: 'var(--text-primary)',
    fontFamily: 'inherit',
    fontSize: 11,
    lineHeight: '1.6',
    padding: '8px 10px',
    resize: 'none',
    outline: 'none',
    boxSizing: 'border-box',
  }

  const sectionHeaderStyle: React.CSSProperties = {
    display: 'flex', alignItems: 'center', gap: 7, marginBottom: 7,
  }
  const labelStyle: React.CSSProperties = {
    fontSize: 9, fontWeight: 700, letterSpacing: '0.08em',
    color: 'var(--text-muted)', textTransform: 'uppercase', flex: 1,
  }
  const sourceStyle: React.CSSProperties = {
    fontSize: 8, color: 'var(--text-muted)', fontWeight: 600, letterSpacing: '0.04em',
  }
  const sectionStyle: React.CSSProperties = {
    borderBottom: '1px solid var(--border-entry)',
    padding: '9px 14px 10px',
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <style>{`
        .standup-ta:focus { background: var(--bg-input) !important; border-color: var(--border-input) !important; }
        .standup-ta::placeholder { color: var(--text-muted); }
      `}</style>

      {/* Header */}
      <div
        onClick={onBack}
        style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '7px 14px',
          borderBottom: '1px solid var(--border-subtle)',
          cursor: 'pointer',
        }}
      >
        <span style={{ fontSize: 9, fontWeight: 700, letterSpacing: '0.08em', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
          ‹ Timer
        </span>
        <span style={{ fontSize: 9, fontWeight: 600, color: 'var(--text-muted)', letterSpacing: '0.04em' }}>
          {channel}
        </span>
      </div>

      {/* Scrollable sections */}
      <div style={{ flex: 1, overflowY: 'auto' }}>

        <div style={sectionStyle}>
          <div style={sectionHeaderStyle}>
            <span style={{ fontSize: 13 }}>🚀</span>
            <span style={labelStyle}>I accomplished</span>
            <span style={sourceStyle}>auto-filled from {new Date().getDay() === 1 ? 'friday' : 'yesterday'}</span>
          </div>
          <CardList cards={accomplishedCards} setCards={setAccomplishedCards} onCheckedCardsChange={setCheckedAccomplished} />
        </div>

        <div style={sectionStyle}>
          <div style={sectionHeaderStyle}>
            <span style={{ fontSize: 13 }}>⏩</span>
            <span style={labelStyle}>I will work on</span>
            <span style={sourceStyle}>auto-filled from today</span>
          </div>
          <CardList cards={workingOnCards} setCards={setWorkingOnCards} onCheckedCardsChange={setCheckedWorkingOn} />
        </div>

        <div style={sectionStyle}>
          <div style={sectionHeaderStyle}>
            <span style={{ fontSize: 13 }}>🚨</span>
            <span style={labelStyle}>Possible problems</span>
          </div>
          <textarea
            className="standup-ta"
            rows={2}
            value={problems}
            onChange={e => setProblems(e.target.value)}
            placeholder="Optional"
            style={taStyle}
          />
        </div>

        <div style={{ ...sectionStyle, borderBottom: 'none' }}>
          <div style={sectionHeaderStyle}>
            <span style={{ fontSize: 13 }}>🙋</span>
            <span style={labelStyle}>I would like to share</span>
          </div>
          <textarea
            className="standup-ta"
            rows={2}
            value={share}
            onChange={e => setShare(e.target.value)}
            placeholder="Optional"
            style={taStyle}
          />
        </div>

      </div>

      {error && <ErrorNote message={error} onDismiss={() => setError(null)} />}

      {/* Footer */}
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '8px 14px',
        borderTop: '1px solid var(--border-subtle)',
        background: 'transparent',
        flexShrink: 0,
      }}>
        <span style={{ fontSize: 9, fontWeight: 600, color: 'var(--text-muted)', letterSpacing: '0.03em' }}>
          {channel}
        </span>
        <button
          onClick={handleSend}
          disabled={sending}
          style={{
            fontSize: 9, padding: '3px 7px', borderRadius: 99,
            background: 'rgba(60,120,255,0.28)',
            border: '1px solid rgba(60,120,255,0.45)',
            color: 'rgba(120,170,255,0.9)',
            cursor: sending ? 'not-allowed' : 'pointer',
            fontFamily: 'inherit', fontWeight: 600,
            opacity: sending ? 0.5 : 1,
          }}
        >
          {sending ? 'Sending…' : '↑ Send to Slack'}
        </button>
      </div>
    </div>
  )
}
