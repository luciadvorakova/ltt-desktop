import { useState, useEffect, useCallback, useRef } from 'react'
import type { TimeEntry } from '../../../types/index'
import { useLtt } from './useLtt'
import { nextSortOrder } from '../../../shared/entries'

interface UseEntriesResult {
  entries:     TimeEntry[]
  addEntry:    (entry: TimeEntry) => Promise<TimeEntry>
  updateEntry: (entry: TimeEntry) => Promise<void>
  updateEntries: (entries: TimeEntry[]) => Promise<void>
  deleteEntry: (id: number) => Promise<void>
  reload:      () => Promise<void>
  patchEntry:  (id: number, ms?: number, clientName?: string) => void
}

export function useEntries(): UseEntriesResult {
  const ltt = useLtt()
  const [entries, setEntries] = useState<TimeEntry[]>([])

  const reload = useCallback(async () => {
    const session = await ltt.getSession()
    const payload = session ? JSON.parse(atob(session.access_token.split('.')[1])) : null
    const userId: string | null = payload?.sub ?? null
    if (!session || !userId) return
    const loaded = await ltt.loadEntries(userId)
    const deletedIds = await ltt.getDeletedIds()
    const filtered = loaded.filter(e => !deletedIds.includes(e.id))
    setEntries(prev => {
      const remoteById = new Map(filtered.map(e => [e.id, e]))
      // Merge remote entries with local state
      const merged = filtered.map(remote => {
        const local = prev.find(e => e.id === remote.id)
        const keepLocal = !!(local && (
          (local.updatedAt && remote.updatedAt && local.updatedAt > remote.updatedAt) ||
          (local.jiraSent && !remote.jiraSent)
        ))
        return keepLocal ? local! : remote
      })
      // Preserve local-only entries not yet confirmed in remote (optimistic adds)
      const localOnly = prev.filter(e => !remoteById.has(e.id) && !deletedIds.includes(e.id))
      return [...localOnly, ...merged]
    })
  }, [ltt])

  // Load on mount
  useEffect(() => {
    reload()
  }, [reload])

  // Reload when main process signals new gcal entries were created
  useEffect(() => {
    ltt.on('reload-entries', reload)
    return () => ltt.off('reload-entries', reload)
  }, [ltt, reload])

  // Latest entries, so callbacks can read them synchronously.
  const entriesRef = useRef<TimeEntry[]>([])
  useEffect(() => { entriesRef.current = entries }, [entries])

  /** Adds an entry at the bottom (next sortOrder), saves it, and returns the saved entry. */
  const addEntry = useCallback(async (entry: TimeEntry): Promise<TimeEntry> => {
    const withOrder: TimeEntry = { ...entry, sortOrder: nextSortOrder(entriesRef.current) }
    entriesRef.current = [...entriesRef.current.filter(e => e.id !== withOrder.id), withOrder]
    setEntries(prev => {
      const idx = prev.findIndex(e => e.id === withOrder.id)
      return idx > -1 ? prev.map(e => (e.id === withOrder.id ? withOrder : e)) : [...prev, withOrder]
    })
    await ltt.saveEntry(withOrder)
    return withOrder
  }, [ltt])

  const updateEntry = useCallback(async (incoming: TimeEntry) => {
    // Callers sometimes hold an older copy of the entry; never let that drop its position.
    const current = entriesRef.current.find(e => e.id === incoming.id)
    const entry = incoming.sortOrder === undefined && current?.sortOrder !== undefined
      ? { ...incoming, sortOrder: current.sortOrder }
      : incoming
    entriesRef.current = entriesRef.current.map(e => (e.id === entry.id ? entry : e))
    try {
      await ltt.saveEntry(entry)
    } catch (e) {
      console.error('[useEntries] saveEntry error:', e)
    }
    setEntries(prev => prev.map(e => (e.id === entry.id ? entry : e)))
  }, [ltt])

  /** Saves several entries in one request (e.g. after drag-reorder). */
  const updateEntries = useCallback(async (list: TimeEntry[]) => {
    if (list.length === 0) return
    const byId = new Map(list.map(e => [e.id, e]))
    entriesRef.current = entriesRef.current.map(e => byId.get(e.id) ?? e)
    setEntries(prev => prev.map(e => byId.get(e.id) ?? e))
    try {
      await ltt.saveEntries(list)
    } catch (e) {
      console.error('[useEntries] saveEntries error:', e)
    }
  }, [ltt])

  const deleteEntry = useCallback(async (id: number) => {
    await ltt.deleteEntry(id)
    await ltt.addDeletedId(id)
    setEntries((prev) => prev.filter((e) => e.id !== id))
  }, [ltt])

  const patchEntry = useCallback((id: number, ms?: number, clientName?: string) => {
    setEntries((prev) => {
      return prev.map((e) => {
        if (Number(e.id) !== Number(id)) return e
        return {
          ...e,
          ...(ms !== undefined ? { ms, updatedAt: new Date().toISOString() } : {}),
          ...(clientName !== undefined ? { clientName } : {}),
        }
      })
    })
  }, [])

  return { entries, addEntry, updateEntry, updateEntries, deleteEntry, reload, patchEntry }
}
