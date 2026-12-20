import { Blob } from '../components/Blob'
import { practisedOn, type Progress } from '../lib/schedule'
import { dayKey, streak, type DayState } from '../lib/streak'

const LABELS: Record<DayState, string> = { hit: 'goal reached', free: 'free miss', missed: 'missed', today: 'today', before: 'not started' }

interface Props { progress: Progress; onGoal: (goal: number) => void; onStart: () => void; onWords: () => void; onAccount: () => void; email?: string; onConsent?: (c: 'yes' | 'no') => void }

export function Home({ progress, onGoal, onStart, onWords, onAccount, email, onConsent }: Props) {
  const now = new Date()
  const today = dayKey(now)
  const { count, week } = streak(progress.hits, today)
  const done = practisedOn(progress, today)
  const { goal } = progress
  const reached = progress.hits.includes(today)
  const letter = (i: number) =>
    new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6 + i).toLocaleDateString('en-GB', { weekday: 'narrow' })

  return (
    <main className="screen home">
      <div className="home-top">
        <span className="brand">Lexory</span>
        <button className="account-btn" onClick={onAccount} aria-label={email ? `Account, ${email}` : undefined}>{email ? email[0].toUpperCase() : 'Sign in'}</button>
      </div>
      <section className="hero">
        <Blob mood={reached ? 'happy' : 'idle'} size={132} />
        <p className="count">{count}</p>
        <h1>day streak</h1>
      </section>
      <ol className="week">
        {week.map((s, i) => <li key={i} className={s} aria-label={LABELS[s]}><span>{letter(i)}</span></li>)}
      </ol>
      <div className="card today">
        <div className="today-row"><strong>Today</strong><span>{done} of {goal} words</span></div>
        <div className="bar"><i style={{ width: `${Math.min(100, (done / goal) * 100)}%` }} /></div>
        <div className="today-row goal">
          <span>Daily goal</span>
          <div>
            <button aria-label="Lower goal" disabled={goal <= 5} onClick={() => onGoal(goal - 5)}>−</button>
            <b>{goal}</b>
            <button aria-label="Raise goal" disabled={goal >= 30} onClick={() => onGoal(goal + 5)}>+</button>
          </div>
        </div>
      </div>
      <div className="actions"><button className="btn dark" onClick={onStart}>{done ? 'Keep going' : 'Start'}</button>
        <button className="btn plain" onClick={onWords}>My words</button>
      </div>
      {onConsent && (
        <aside className="sheet" role="region" aria-label="Analytics choice">
          <strong>May we count visits?</strong>
          <p>Google Analytics cookies would show how people use the app, so it can improve. What you type or say is never included.</p>
          <div className="actions row">
            <button className="btn light" onClick={() => onConsent('no')}>No thanks</button>
            <button className="btn light" onClick={() => onConsent('yes')}>That is fine</button>
          </div>
        </aside>
      )}
    </main>
  )
}
