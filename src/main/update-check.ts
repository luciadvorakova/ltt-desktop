import { app, type BrowserWindow } from 'electron'
import { compareVersions } from '../shared/version'

// The app is not Apple-signed (internal tool), so macOS cannot self-update it.
// Instead we check GitHub for a newer release and let the user download the dmg.
const LATEST_RELEASE_URL = 'https://api.github.com/repos/luciadvorakova/ltt-desktop/releases/latest'
const CHECK_EVERY_MS = 60 * 60 * 1000
/** On window open, check again only if the last check is older than this. */
const RECHECK_ON_SHOW_MS = 30 * 60 * 1000

let lastCheckAt = 0

export interface UpdateInfo {
  currentVersion: string
  latestVersion?: string
  /** dmg of the latest version, or the release page if no matching dmg is attached. */
  downloadUrl?: string
  available: boolean
}

let info: UpdateInfo = { currentVersion: app.getVersion(), available: false }

export function getUpdateInfo(): UpdateInfo {
  return info
}

export async function checkForUpdate(getWindow: () => BrowserWindow | undefined): Promise<UpdateInfo> {
  lastCheckAt = Date.now()
  try {
    const res = await fetch(LATEST_RELEASE_URL, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'ltt-desktop' },
    })
    if (!res.ok) { console.error('[update] check failed, HTTP', res.status); return info }
    const release = await res.json() as {
      tag_name?: string
      html_url?: string
      assets?: { name: string; browser_download_url: string }[]
    }
    if (!release.tag_name) return info
    const latestVersion = release.tag_name.replace(/^v/i, '')
    const dmgs = (release.assets ?? []).filter(a => a.name.endsWith('.dmg') && a.name.includes(latestVersion))
    const dmg = dmgs.find(a => a.name.includes('arm64')) ?? dmgs[0]
    const wasAvailable = info.available
    info = {
      currentVersion: app.getVersion(),
      latestVersion,
      downloadUrl: dmg?.browser_download_url ?? release.html_url,
      available: compareVersions(latestVersion, app.getVersion()) > 0,
    }
    if (info.available && !wasAvailable) getWindow()?.webContents.send('update-available', info)
  } catch (err) {
    console.error('[update] check error:', err)
  }
  return info
}

/** Called when the window opens: checks if the last check is older than 30 min. */
export function checkForUpdateIfStale(getWindow: () => BrowserWindow | undefined): void {
  if (Date.now() - lastCheckAt >= RECHECK_ON_SHOW_MS) void checkForUpdate(getWindow)
}

export function startUpdateChecks(getWindow: () => BrowserWindow | undefined): void {
  void checkForUpdate(getWindow)
  setInterval(() => { void checkForUpdate(getWindow) }, CHECK_EVERY_MS)
}
