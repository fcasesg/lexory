export type Mood = 'idle' | 'happy' | 'oops'

/** The app's character. Its face reacts to each answer. */
export function Blob({ mood, size = 84 }: { mood: Mood; size?: number }) {
  return (
    <svg className={`blob ${mood}`} width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
      <path
        d="M50 10c25 0 42 14 42 36S75 82 50 82c-4 0-8-.4-12-1.2-6 6-14 10-23 11 4-5 6-11 6-17C12 68 8 58 8 46 8 24 25 10 50 10Z"
        fill="var(--ink)"
      />
      <g className="eyes">
        <circle cx="36" cy="42" r="10" fill="#fff" />
        <circle cx="64" cy="42" r="10" fill="#fff" />
        <circle cx={mood === 'oops' ? 33 : 38} cy={mood === 'oops' ? 46 : 42} r="5" fill="var(--ink)" />
        <circle cx={mood === 'oops' ? 61 : 66} cy={mood === 'oops' ? 46 : 42} r="5" fill="var(--ink)" />
      </g>
      {mood === 'happy' && <path d="M36 58h28c0 10-6 15-14 15s-14-5-14-15Z" fill="#ff6b6b" />}
      {mood === 'idle' && <path d="M41 62q9 7 18 0" stroke="#fff" strokeWidth="4" strokeLinecap="round" fill="none" />}
      {mood === 'oops' && <circle cx="50" cy="65" r="5" fill="#fff" />}
    </svg>
  )
}
