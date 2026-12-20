import { useEffect, useRef, useState } from 'react'
import { track } from '../lib/analytics'
import { checkSentence, problemText, type Verdict } from '../lib/check'

/** How long to wait before offering to mark it yourself instead. */
const SLOW = 8000

export function SelfRate({ found, onRate }: { found: boolean; onRate: (ok: boolean) => void }) {
  return (
    <>
      <p className="ask">How did yours go?</p>
      <div className="actions row">
        <button className="btn light" onClick={() => onRate(false)}>Shaky</button>
        <button className="btn dark" onClick={() => onRate(found)}>Nailed it</button>
      </div>
    </>
  )
}

/**
 * Marks the sentence as soon as it appears. A sentence counts when the word came without help
 * and was used well. A correction never lowers the level of a word. If no answer comes, people mark their own.
 */
export function Check({ word, sentence, found, onRate }: { word: string; sentence: string; found: boolean; onRate: (ok: boolean) => void }) {
  const [verdict, setVerdict] = useState<Verdict | null>(null)
  const [problem, setProblem] = useState('')
  const [slow, setSlow] = useState(false)
  const [disputed, setDisputed] = useState(false)
  const asked = useRef(false)
  const foot = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (asked.current) return
    asked.current = true
    checkSentence(word, sentence).then((v) => {
      setVerdict(v)
      if (v.correct) navigator.vibrate?.(20)
      track('sentence_check', { result: v.correct ? 'right' : 'fixed' })
    }, (e) => setProblem(problemText(e)))
    setTimeout(() => setSlow(true), SLOW)
  }, [])
  useEffect(() => { foot.current?.scrollIntoView({ block: 'end', behavior: 'smooth' }) }, [verdict, problem, slow])

  function dispute() {
    setDisputed(true)
    track('check_disputed', { word })
  }

  if (!verdict) {
    return (
      <>
        <p className="note" role="status">{problem || 'Checking your sentence...'}</p>
        {(problem || slow) && <div className="check" ref={foot}><SelfRate found={found} onRate={onRate} /></div>}
      </>
    )
  }
  return (
    <>
      <div className="card example" role="status">
        {disputed ? <p className="verdict">Thanks. We will go with yours.</p> : (
          <>
            <p className="verdict">{verdict.correct ? `You used ${word} well.` : 'Nearly. Try this:'}</p>
            {!verdict.correct && <><p className="sentence">{verdict.fixed}</p><p className="why">{verdict.why}</p></>}
            <div className="check-foot">
              {verdict.correct ? <span /> : <button className="hint-btn" onClick={dispute}>This seems wrong</button>}
              <span>{verdict.left} left today</span>
            </div>
          </>
        )}
      </div>
      <div className="actions" ref={foot}>
        <button className="btn dark" onClick={() => onRate(found && (verdict.correct || disputed))}>Continue</button>
      </div>
    </>
  )
}
