import { useState, useEffect, useCallback, useRef } from 'react'
import type { UserSettings, TimeEntry } from '../../../types/index'
import { useLtt } from './useLtt'
import { assignClientColors } from '../lib/clientColors'

const SETTING_CHANGED_EVENT = 'ltt-setting-changed'

interface UseSettingsResult {
  settings: UserSettings | null
  loading: boolean
  updateSetting: <K extends keyof UserSettings>(key: K, value: UserSettings[K]) => Promise<void>
  pushSettings: (userId: string) => Promise<void>
}

export function useSettings(entries?: TimeEntry[]): UseSettingsResult {
  const ltt = useLtt()
  const [settings, setSettings] = useState<UserSettings | null>(null)
  const settingsRef = useRef<UserSettings | null>(null)
  const userIdRef = useRef<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const load = async () => {
      const local = await ltt.getSettings()
      settingsRef.current = local
      setSettings(local)
      setLoading(false)

      const session = await ltt.getSession()
      if (!session) return
      let userId: string | null = null
      try { userId = JSON.parse(atob(session.access_token.split('.')[1])).sub as string } catch { /* ignore */ }

      if (!userId) return
      userIdRef.current = userId

      const remote = await ltt.pullSettings(userId)
      console.log('[SETTINGS] pulled:', JSON.stringify(remote?.jiraFavourites))
      if (!remote) return
      const merged = { ...remote, ...(local ?? {}) } as import('../../../types/index').UserSettings
      // Jira tokens are handled by the main process (it also picks up newer tokens from Supabase)
      settingsRef.current = merged
      setSettings(merged)
      await ltt.setSettings(merged)
    }
    load()
  }, [ltt])

  // Assign colors to any clientNames not yet in the map
  useEffect(() => {
    if (!entries?.length || !settingsRef.current || !userIdRef.current) return
    const updated = assignClientColors(entries, settingsRef.current.clientColors ?? {})
    if (!updated) return
    const next = { ...settingsRef.current, clientColors: updated }
    settingsRef.current = next
    setSettings(next)
    const userId = userIdRef.current
    ltt.setSettings(next).then(() => ltt.pushSettings(userId))
  }, [entries, ltt])

  const updateSetting = useCallback(
    async <K extends keyof UserSettings>(key: K, value: UserSettings[K]) => {
      // Start from the stored settings, not this copy: other useSettings copies may have written since,
      // and settings:set replaces the whole object.
      const latest = (await ltt.getSettings()) ?? settingsRef.current ?? {}
      const next = { ...latest, [key]: value } as UserSettings
      settingsRef.current = next
      setSettings(next)
      await ltt.setSettings(next)
      window.dispatchEvent(new CustomEvent(SETTING_CHANGED_EVENT, { detail: { key, value } }))
    },
    [ltt],
  )

  // Keep the other useSettings copies in step with single-setting changes.
  useEffect(() => {
    const onChanged = (e: Event) => {
      const { key, value } = (e as CustomEvent<{ key: keyof UserSettings; value: unknown }>).detail
      if (!settingsRef.current || settingsRef.current[key] === value) return
      const next = { ...settingsRef.current, [key]: value } as UserSettings
      settingsRef.current = next
      setSettings(next)
    }
    window.addEventListener(SETTING_CHANGED_EVENT, onChanged)
    return () => window.removeEventListener(SETTING_CHANGED_EVENT, onChanged)
  }, [])

  const pushSettings = useCallback(
    async (userId: string) => {
      await ltt.pushSettings(userId)
    },
    [ltt],
  )

  return { settings, loading, updateSetting, pushSettings }
}
