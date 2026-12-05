import { useState, useEffect, useCallback } from 'react'
import { useLtt, type UpdateInfo } from './useLtt'

/** Latest-version info from main (GitHub release check) + manual check and download. */
export function useUpdateInfo() {
  const ltt = useLtt()
  const [info, setInfo] = useState<UpdateInfo | null>(null)

  useEffect(() => {
    ltt.getUpdateInfo().then(setInfo).catch(() => {})
    const onAvailable = (next: unknown) => setInfo(next as UpdateInfo)
    ltt.on('update-available', onAvailable)
    return () => ltt.off('update-available', onAvailable)
  }, [ltt])

  const check = useCallback(async () => {
    const next = await ltt.checkForUpdate()
    setInfo(next)
    return next
  }, [ltt])

  const download = useCallback(() => {
    if (info?.downloadUrl) ltt.openExternal(info.downloadUrl)
  }, [ltt, info])

  return { info, check, download }
}
