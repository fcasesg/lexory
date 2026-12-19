import { speak } from '../lib/deck'

export function Listen({ text }: { text: string }) {
  return (
    <button className="listen" onClick={() => speak(text)} aria-label={`Listen to ${text}`}>
      <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 9v6h4l5 4V5L8 9H4Z" fill="currentColor" /><path d="M17 9q2 3 0 6M20 6q4 6 0 12" />
      </svg>
    </button>
  )
}
