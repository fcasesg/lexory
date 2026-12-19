import { useState } from 'react'
import { Listen } from '../components/Listen'
import { cardFor, deck } from '../lib/deck'
import { baseLevel, isFading, isKnown, learned, missingProofs, strengthOf, type Progress, type Strength, type WordProgress, upgrade } from '../lib/schedule'

const names = deck.map((c) => c.word)
const LEVELS: { id: Strength; label: string; note: string }[] = [
  { id: 'weak', label: 'Weak', note: 'Not right yet, missed or fading' },
  { id: 'mid', label: 'Mid', note: 'You have got these right' },
  { id: 'strong', label: 'Strong', note: 'You have typed and said these, over different days' },
]

/** What would move this word up. */
function nextStep(w: WordProgress, now: Date): string {
  const { drops, rightDays } = upgrade(w)
  const level = baseLevel(w)
  if (isFading(w, now)) return level === 'weak' ? 'Fading. Time for a review.' : `Fading. One good review makes it ${level} again.`
  if (!rightDays!.length) return 'Get it right once without a hint to make it mid.'
  if (drops) return `Missed. Get it right next time to make it ${level === 'weak' ? 'mid' : 'strong'} again.`
  if (level === 'strong') return 'Nothing left to do. Reviews keep it here.'
  const todo = missingProofs(w).map((e) => (e === 'gap' ? 'type it without a hint' : 'say it from memory in your own sentence'))
  if (!todo.length) return 'Get it right on another day to make it strong.'
  return `To make it strong, ${todo.join(' and ')}${rightDays!.length < 2 ? ', with a right answer on another day' : ''}.`
}

interface Props {
  progress: Progress
  onPractise: (words: string[]) => void
  onKnown: (word: string, on: boolean) => void
  onExit: () => void
}

export function Words({ progress, onPractise, onKnown, onExit }: Props) {
  const [filter, setFilter] = useState<Strength | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const [credits, setCredits] = useState(false)
  const now = new Date()
  const strength = (w: string) => strengthOf(progress.words[w], now)
  const mine = learned(progress, names).sort((a, b) => progress.words[a].memory.stability - progress.words[b].memory.stability)
  const shown = filter ? mine.filter((w) => strength(w) === filter) : mine
  const known = names.filter((w) => isKnown(progress, w))

  const row = (w: string, badge: string, label: string) => {
    const card = cardFor(w)
    return (
      <li key={w}>
        <button className="word" aria-expanded={open === w} onClick={() => setOpen(open === w ? null : w)}>
          <span>{w}</span><em className={badge}>{label}</em>
        </button>
        {open === w && (
          <div className="detail">
            <div><p>{card.definition}</p><Listen text={w} /></div>
            <p>{card.sentence}</p>
            {badge !== 'known' && <p className="todo">{nextStep(progress.words[w], now)}</p>}
            <button className="hint-btn" onClick={() => onKnown(w, badge !== 'known')}>
              {badge === 'known' ? 'Practise this again' : 'I know this one'}
            </button>
          </div>
        )}
      </li>
    )
  }

  return (
    <main className="screen words">
      <header className="top">
        <button className="back" onClick={onExit} aria-label="Back to home">
          <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
        </button>
        <h1>My words</h1>
        <span className="total">{mine.length + known.length} of {names.length}</span>
      </header>
      <div className="levels">
        {LEVELS.map((l) => (
          <button key={l.id} className={l.id} aria-pressed={filter === l.id} onClick={() => setFilter(filter === l.id ? null : l.id)}>
            <b>{mine.filter((w) => strength(w) === l.id).length}</b>{l.label}
          </button>
        ))}
      </div>
      <p className="note">{LEVELS.find((l) => l.id === filter)?.note ?? 'Tap a group to see only those words'}</p>
      {mine.length + known.length === 0
        ? <p className="card">Words appear here once you have practised them.</p>
        : <ul className="list">
            {shown.map((w) => row(w, strength(w), LEVELS.find((l) => l.id === strength(w))!.label))}
            {!filter && known.map((w) => row(w, 'known', 'Known'))}
          </ul>}
      {filter && shown.length === 0 && <p className="card">Nothing here yet.</p>}
      <button className="hint-btn credits" onClick={() => setCredits(!credits)} aria-expanded={credits}>Credits</button>
      {credits && (
        <p className="card small">
          Words chosen from the <a href="https://github.com/openlanguageprofiles/olp-en-cefrj">Octanove Vocabulary Profile C1/C2</a> by
          Octanove Labs (<a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>), with new definitions and exercises added.
          Meanings checked against the <a href="https://github.com/globalwordnet/english-wordnet">Open English WordNet</a> (CC BY 4.0),
          derived from Princeton WordNet. This deck is shared under CC BY-SA 4.0.
        </p>
      )}
      {shown.length > 0 && (
        <div className="actions stick">
          <button className="btn dark" onClick={() => onPractise(shown)}>
            {filter ? `Practise ${filter} words` : 'Practise my weakest'}
          </button>
        </div>
      )}
    </main>
  )
}
