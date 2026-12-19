import { useEffect, useRef, useState } from 'react'
import { track } from './analytics'
import { mergeProgress, sameProgress } from './merge'
import { checkGoal, emptyProgress, type Progress } from './schedule'
import { createSyncer, type SyncStatus } from './syncer'

const OWNER = 'vocab-owner'
const loadCloud = () => import('./cloud')
type Account = { uid: string; email: string }

export interface AccountState {
  account: Account | null
  status: SyncStatus
  error: string
  prepare: () => void
  signIn: () => Promise<void>
  signOut: () => Promise<void>
  remove: () => Promise<void>
}

export function useAccount(progress: Progress, setProgress: (f: (p: Progress) => Progress) => void): AccountState {
  const [wanted, setWanted] = useState(() => Boolean(localStorage.getItem(OWNER)))
  const [account, setAccount] = useState<Account | null>(null)
  const [status, setStatus] = useState<SyncStatus>('saving')
  const [error, setError] = useState('')
  const latest = useRef(progress)
  const syncer = useRef<ReturnType<typeof createSyncer> | null>(null)
  latest.current = progress

  useEffect(() => {
    if (!wanted) return
    let off: (() => void) | undefined
    let gone = false
    loadCloud().then((c) => { if (!gone) off = c.watchAccount(setAccount) }, () => setError('Could not load sign-in. Check your connection.'))
    return () => { gone = true; off?.() }
  }, [wanted])

  const uid = account?.uid
  useEffect(() => {
    if (!uid) return
    const owner = localStorage.getItem(OWNER)
    if (owner && owner !== uid) {
      // Someone else used this device. Never mix their progress into this account.
      latest.current = emptyProgress()
      setProgress(() => emptyProgress())
    }
    localStorage.setItem(OWNER, uid)
    const s = createSyncer({
      read: () => latest.current,
      apply: (merged) => {
        const next = checkGoal(mergeProgress(latest.current, merged), new Date())
        if (sameProgress(next, latest.current)) return
        latest.current = next
        setProgress((p) => checkGoal(mergeProgress(p, merged), new Date()))
      },
      push: async (local) => (await loadCloud()).syncProgress(uid, local),
      onStatus: setStatus,
    })
    syncer.current = s
    s.flush()
    // Save when leaving the app, and catch up with other devices on return.
    const sync = () => { s.flush() }
    document.addEventListener('visibilitychange', sync)
    addEventListener('online', sync)
    return () => {
      s.stop()
      syncer.current = null
      document.removeEventListener('visibilitychange', sync)
      removeEventListener('online', sync)
    }
  }, [uid, setProgress])

  useEffect(() => syncer.current?.changed(), [progress])

  function forget() {
    syncer.current?.stop()
    localStorage.removeItem(OWNER)
    setProgress(() => emptyProgress())
  }
  async function attempt(action: () => Promise<void>) {
    setError('')
    try {
      await action()
    } catch (e) {
      const code = (e as { code?: string }).code ?? ''
      if (/popup-closed|cancelled-popup/.test(code)) return
      setError(/popup-blocked/.test(code) ? 'Your browser blocked the sign-in window. Allow pop-ups and try again.'
        : /network|unavailable/.test(code) ? 'You seem to be offline. Try again in a moment.'
        : (e as Error).message === 'unsaved' ? 'Your latest progress is not saved yet. Connect to the internet, then sign out.'
        : 'That did not work. Please try again.')
    }
  }

  return {
    account, status, error,
    prepare: () => setWanted(true),
    signIn: () => attempt(async () => { await (await loadCloud()).signIn(); track('login', { method: 'google' }) }),
    signOut: () => attempt(async () => {
      if (!(await syncer.current?.flush())) throw new Error('unsaved')
      forget()
      await (await loadCloud()).leave()
    }),
    remove: () => attempt(async () => { await (await loadCloud()).deleteAccount(); forget() }),
  }
}
