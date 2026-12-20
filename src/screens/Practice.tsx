import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Blob, type Mood } from '../components/Blob'
import { Listen } from '../components/Listen'
import { cardFor, choiceOptions, definitionOptions, splitAround, usesWord, type Card } from '../lib/deck'
import type { Exercise, Result, Step } from '../lib/schedule'
import { Check, SelfRate } from '../components/Check'
import { useBars } from '../lib/bars'
import { CHECKS_ON, MAX_SENTENCE } from '../lib/check'
import { canListen, listen } from '../lib/listen'

type Kind = Step['kind']

const TITLES: Record<Kind, string> = {
  new: 'New word',
  guess: 'What does it mean?',
  gap: 'Fill the gap',
  choice: 'Pick the right one',
  say: 'Say it aloud',
}

interface Props {
  signedIn: boolean
  steps: Step[]
  onResult: (step: { word: string; kind: Exercise }, result: Result, proved: boolean) => void
  onKnown: (word: string) => void
  onDone: (right: number, total: number) => void
  onAgain: () => void
  onExit: () => void
}

export function Practice({ signedIn, steps, onResult, onKnown, onDone, onAgain, onExit }: Props) {
  const [queue, setQueue] = useState(steps)
  const [index, setIndex] = useState(0)
  const [result, setResult] = useState<boolean | null>(null)
  const [helped, setHelped] = useState(false)
  const [tally, setTally] = useState({ right: 0, asked: 0 })
  const step = queue[index]
  useBars()

  useEffect(() => { if (!step && tally.asked) onDone(tally.right, tally.asked) }, [!step])

  if (!step) return <RoundDone {...tally} empty={steps.length === 0} onAgain={onAgain} onExit={onExit} />
  const card = cardFor(step.word)

  function next() {
    setResult(null)
    setHelped(false)
    setIndex((i) => i + 1)
  }
  /** Only the first try counts. A missed word returns at the end of the round. */
  function grade(r: Result, proved = r === 'right') {
    if (step.kind !== 'new' && !step.retry) {
      onResult({ word: step.word, kind: step.kind }, r, proved)
      setTally((t) => ({ right: t.right + (r === 'wrong' ? 0 : 1), asked: t.asked + 1 }))
    }
    if (r === 'wrong') setQueue((q) => [...q, { ...step, retry: true }])
  }
  function answer(right: boolean) {
    setResult(right)
    if (right) navigator.vibrate?.(20)
    grade(right ? (helped ? 'helped' : 'right') : 'wrong')
  }
  function know() {
    onKnown(step.word)
    setQueue((q) => q.filter((s) => s.word !== step.word))
  }

  const mood: Mood = result === null ? 'idle' : result ? 'happy' : 'oops'
  const props = { card, done: result !== null, onAnswer: answer, onHint: () => setHelped(true) }

  return (
    <main className={`screen ${step.kind}`}>
      <header>
        <div className="top">
          <button className="close" onClick={onExit} aria-label="Leave round">
            <svg viewBox="0 0 24 24" width="24" height="24" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
          <ol className="dots" aria-label={`Card ${index + 1} of ${queue.length}`}>
            {queue.map((_, i) => <li key={i} className={i < index ? 'past' : i === index ? 'now' : ''} />)}
          </ol>
        </div>
        <div className="title">
          <h1>{TITLES[step.kind]}</h1>
          <Blob mood={mood} />
        </div>
      </header>
      <section className="body" key={`${index}-${step.word}`}>
        {step.kind === 'new' && <NewWord card={card} onNext={next} onKnow={know} />}
        {step.kind === 'guess' && <Guess {...props} />}
        {step.kind === 'gap' && <Gap {...props} />}
        {step.kind === 'choice' && <Choice {...props} />}
        {step.kind === 'say' && <Say card={card} signedIn={signedIn} onRate={(ok) => { grade(ok ? 'right' : 'helped'); next() }} />}
      </section>
      {result !== null && (
        <aside className={`sheet ${result ? 'right' : 'wrong'}`} role="status">
          <strong>{result ? 'Spot on' : 'Not this time'}</strong>
          <p><b>{card.word}</b> {card.definition}</p>
          <button className="btn dark" onClick={next} autoFocus>Continue</button>
        </aside>
      )}
    </main>
  )
}

interface ExerciseProps { card: Card; done: boolean; onAnswer: (right: boolean) => void; onHint: () => void }

function Sentence({ card }: { card: Card }) {
  const [before, word, after] = splitAround(card.sentence, card.word)
  return <p className="sentence">{before}<mark>{word}</mark>{after}</p>
}

/** A tap reveals help inside the card. */
function Hint({ label, onOpen, children }: { label: string; onOpen?: () => void; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  return open
    ? <p className="hint">{children}</p>
    : <button type="button" className="hint-btn" onClick={() => { setOpen(true); onOpen?.() }}>{label}</button>
}

function NewWord({ card, onNext, onKnow }: { card: Card; onNext: () => void; onKnow: () => void }) {
  return (
    <>
      <div className="card">
        <div className="headword"><h2>{card.word}</h2><Listen text={card.word} /></div>
        <span className="pos">{card.pos}</span>
        <p className="definition">{card.definition}</p>
        <Sentence card={card} />
      </div>
      <div className="actions">
        <button className="btn dark" onClick={onNext}>Got it</button>
        <button className="btn plain" onClick={onKnow}>I know this one</button>
      </div>
    </>
  )
}

function Options({ options, right, done, onAnswer }: { options: string[]; right: string; done: boolean; onAnswer: (ok: boolean) => void }) {
  const [picked, setPicked] = useState<string | null>(null)
  return (
    <div className="options">
      {options.map((o) => (
        <button
          key={o}
          disabled={done}
          className={`option ${done && o === right ? 'is-right' : ''} ${done && o === picked && o !== right ? 'is-wrong' : ''}`}
          onClick={() => { setPicked(o); onAnswer(o === right) }}
        >
          {o}
        </button>
      ))}
    </div>
  )
}

function Guess({ card, done, onAnswer, onHint }: ExerciseProps) {
  const options = useMemo(() => definitionOptions(card), [card])
  return (
    <>
      <div className="card">
        <Sentence card={card} />
        {!done && <Hint label="See another example" onOpen={onHint}>{card.choice_sentence.replace('{}', card.choice_answer)}</Hint>}
      </div>
      <Options options={options} right={card.definition} done={done} onAnswer={onAnswer} />
    </>
  )
}

function Choice({ card, done, onAnswer, onHint }: ExerciseProps) {
  const options = useMemo(() => choiceOptions(card), [card])
  const [before, after] = card.choice_sentence.split('{}')
  return (
    <>
      <div className="card">
        <p className="sentence">{before}<span className={`blank ${done ? 'filled' : ''}`}>{done ? card.choice_answer : ''}</span>{after}</p>
        {!done && <Hint label="Show the meaning" onOpen={onHint}>{card.definition}</Hint>}
      </div>
      <Options options={options} right={card.choice_answer} done={done} onAnswer={onAnswer} />
    </>
  )
}

function Gap({ card, done, onAnswer, onHint }: ExerciseProps) {
  const [typed, setTyped] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const target = card.gap_answer
  const [before, after] = card.gap_sentence.split('{}')
  const letters = done ? target : typed
  const full = typed.length === target.length

  return (
    <form onSubmit={(e) => {
      e.preventDefault()
      if (!full || done) return
      input.current?.blur()
      onAnswer(typed === target)
    }}>
      <div className="card">
        <p className="sentence">{before}<span className={`blank ${done ? 'filled' : ''}`}>{done ? target : ''}</span>{after}</p>
        {!done && <Hint label="Show the meaning" onOpen={onHint}>{card.definition}</Hint>}
      </div>
      <div className={`tiles ${target.length > 8 ? 'long' : ''}`}>
        {[...target].map((c, i) => (
          <span key={i} className={`tile ${letters[i] ? 'on' : ''} ${!done && i === typed.length ? 'next' : ''}`}>
            {letters[i] ?? (i === 0 ? <i>{c}</i> : '')}
          </span>
        ))}
        <input
          ref={input} value={typed} disabled={done} maxLength={target.length}
          onChange={(e) => setTyped(e.target.value.toLowerCase().replace(/[^a-z]/g, ''))}
          aria-label={`Type the missing word, ${target.length} letters, starting with ${target[0]}`}
          autoCapitalize="none" autoCorrect="off" autoComplete="off" spellCheck={false} enterKeyHint="done"
        />
      </div>
      {!done && (
        <div className="actions">
          <button className="btn dark" disabled={!full}>Check</button>
          <button type="button" className="btn plain" onClick={() => onAnswer(false)}>Show me</button>
        </div>
      )}
    </form>
  )
}

/** The word stays hidden: it has to be recalled and used. Only the first try without help counts. */
function Say({ card, signedIn, onRate }: { card: Card; signedIn: boolean; onRate: (ok: boolean) => void }) {
  const [text, setText] = useState('')
  const [shown, setShown] = useState(false)
  /** Null until checked, then whether the word came without help. */
  const [found, setFound] = useState<boolean | null>(null)
  /** Only Check sends a sentence, never Show me. */
  const [sent, setSent] = useState(false)
  const [note, setNote] = useState('')
  const [stop, setStop] = useState<(() => void) | null>(null)

  function toggleMic() {
    if (stop) return stop()
    setNote('')
    const end = listen({
      onText: setText,
      onEnd: (problem) => { setStop(null); if (problem) setNote(problem) },
    })
    setStop(() => end)
  }
  function compare() {
    stop?.()
    setShown(true)
  }
  const used = usesWord(text, card.word)
  const clue = found === false && !shown
  /** The first miss gives the first letter, the second shows the word. */
  function check() {
    if (used) { setFound((f) => f ?? true); setSent(true); compare() }
    else if (clue) compare()
    else setFound(false)
  }
  function reveal() {
    setFound(false)
    compare()
  }
  const verdict = used ? `You found it: ${card.word}.` : `The word was ${card.word}.`
  /** Signed in, Claude marks the sentence. Otherwise people mark their own. */
  const marked = CHECKS_ON && signedIn
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => { if (shown) end.current?.scrollIntoView({ block: 'end', behavior: 'smooth' }) }, [shown])

  return (
    <>
      <div className="card">
        <p className="definition">{card.situation}</p>
        {!shown ? (
          <p className="hint">Use the word that means: <b>{card.definition}</b></p>
        ) : (
          <>
            <div className="use">Use <mark>{card.word}</mark><Listen text={card.word} /></div>
            <Hint label="Show the meaning">{card.definition}</Hint>
          </>
        )}
      </div>
      <div className="card yours">
        <textarea
          value={text} onChange={(e) => setText(e.target.value)} rows={shown ? 2 : 3} readOnly={shown} maxLength={MAX_SENTENCE}
          placeholder={stop ? 'Listening...' : canListen ? 'Tap the microphone, or type' : 'Type your sentence'}
          aria-label="Your sentence"
        />
        {canListen && !shown && (
          <button className={`mic ${stop ? 'live' : ''}`} onClick={toggleMic} aria-label={stop ? 'Stop listening' : 'Say your sentence'}>
            <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
              <rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
            </svg>
          </button>
        )}
      </div>
      {clue && <p className="note" role="status">Good try, but I am after a word starting with <b>{card.word[0]}</b>.</p>}
      {note && <p className="note" role="status">{note}</p>}
      {shown ? (
        <>
          <div className="card example">
            <p className="verdict">{verdict}</p>
            <p className="sentence"><b>One way to say it</b><br />{card.example}</p>
          </div>
          {marked && sent ? <Check word={card.word} sentence={text} found={found === true} onRate={onRate} />
            : marked ? <div className="actions"><button className="btn dark" onClick={() => onRate(false)}>Continue</button></div>
            : <SelfRate found={found === true} onRate={onRate} />}
          <div ref={end} />
        </>
      ) : (
        <div className="actions">
          <button className="btn dark" disabled={!text.trim() || Boolean(stop)} onClick={check}>Check</button>
          <button className="btn plain" onClick={reveal}>Show me</button>
          {CHECKS_ON && (
            <p className="small check-note">
              {signedIn ? 'Check sends your sentence to Claude, an AI by Anthropic, without your name or email. It can make mistakes.'
                : 'Sign in to have your sentences checked.'}
            </p>
          )}
        </div>
      )}
    </>
  )
}

interface DoneProps { right: number; asked: number; empty: boolean; onAgain: () => void; onExit: () => void }

function RoundDone({ right, asked, empty, onAgain, onExit }: DoneProps) {
  return (
    <main className="screen finish">
      {!empty && <div className="confetti" aria-hidden="true">{Array.from({ length: 24 }, (_, i) => <i key={i} />)}</div>}
      <section className="finish-body">
        <Blob mood="happy" size={168} />
        <h1>{empty ? 'You know them all' : 'Round done'}</h1>
        {asked > 0 && <p>{right} of {asked} right first time</p>}
      </section>
      <div className="actions">
        {!empty && <button className="btn dark" onClick={onAgain}>Another round</button>}
        <button className="btn plain" onClick={onExit}>Home</button>
      </div>
    </main>
  )
}
