import { useEffect, useState } from 'react'
import { consent, setConsent } from '../lib/analytics'
import { CHECKS_ON } from '../lib/check'
import type { AccountState } from '../lib/useAccount'

const STATUS = { saving: 'Saving...', saved: 'Progress saved', waiting: 'Will save when you are back online' }

export function Account({ state, onExit }: { state: AccountState; onExit: () => void }) {
  const { account, status, error } = state
  const [busy, setBusy] = useState(false)
  const [sure, setSure] = useState(false)
  const [counting, setCounting] = useState(consent() === 'yes')
  // Loading sign-in early lets the Google window open straight from the tap.
  useEffect(() => state.prepare(), [])

  const run = (action: () => Promise<void>) => async () => {
    setBusy(true)
    await action()
    setBusy(false)
    setSure(false)
  }

  return (
    <main className="screen words">
      <header className="top">
        <button className="back" onClick={onExit} aria-label="Back to home">
          <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
        </button>
        <h1>Account</h1>
      </header>
      {account ? (
        <div className="card account">
          <p className="definition">{account.email}</p>
          <p role="status">{STATUS[status]}</p>
          <button className="btn dark" disabled={busy} onClick={run(state.signOut)}>Sign out</button>
        </div>
      ) : (
        <div className="card account">
          <p className="definition">Keep your progress on all your devices</p>
          <p>What you have practised here so far moves into your account.</p>
          <button className="btn dark google" disabled={busy} onClick={run(state.signIn)}>
            <svg viewBox="0 0 48 48" width="24" height="24" aria-hidden="true">
              <path fill="#EA4335" d="M24 9.5c3.5 0 6.7 1.2 9.2 3.600l6.9-6.900C35.9 2.4 30.5 0 24 0 14.6 0 6.5 5.4 2.6 13.200l8 6.200C12.4 13.7 17.7 9.5 24 9.500z" />
              <path fill="#4285F4" d="M47 24.600c0-1.6-.2-3.1-.4-4.600H24v9h12.900c-.6 3-2.2 5.5-4.8 7.200l7.7 6C44.4 38 47 32 47 24.600z" />
              <path fill="#FBBC05" d="M10.5 28.600a14.5 14.5 0 0 1 0-9.200l-8-6.200a24 24 0 0 0 0 21.600l8-6.200z" />
              <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.800l-7.7-6c-2.2 1.5-4.9 2.3-8.2 2.3-6.3 0-11.6-4.2-13.5-9.900l-8 6.200C6.5 42.6 14.6 48 24 48z" />
            </svg>
            Continue with Google
          </button>
        </div>
      )}
      {error && <p className="note" role="alert">{error}</p>}
      <label className="card switch">
        <span><b>Help improve the app</b>Counts visits, rounds and answers with Google Analytics. What you type or say is never included.</span>
        <input type="checkbox" checked={counting} onChange={(e) => { setCounting(e.target.checked); setConsent(e.target.checked ? 'yes' : 'no') }} />
      </label>
      <p className="small">
        Signing in stores your name, email and profile picture address with Google Firebase, and your word progress in London.
        The microphone uses your browser's speech service, which in Chrome sends audio to Google.
        {CHECKS_ON && ' When you are signed in, sentences you write in Say it aloud are checked by Claude, an AI by Anthropic, without your name or email. The app does not keep them.'}
      </p>
      {account && (sure ? (
        <div className="card account">
          <p className="definition">Delete your account and all progress?</p>
          <p>This cannot be undone. Google will ask you to confirm it is you.</p>
          <div className="actions row">
            <button className="btn light" disabled={busy} onClick={() => setSure(false)}>Keep it</button>
            <button className="btn dark" disabled={busy} onClick={run(state.remove)}>Delete</button>
          </div>
        </div>
      ) : <button className="hint-btn credits" onClick={() => setSure(true)}>Delete my account</button>)}
    </main>
  )
}
