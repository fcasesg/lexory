import { useEffect, useRef, useState } from 'react'
import { consent, setConsent, track } from './lib/analytics'
import { deck, shuffle, startWith } from './lib/deck'
import { buildReview, buildRound, record, setGoal, setKnown, type Progress, type Step } from './lib/schedule'
import { load, save } from './lib/store'
import { useBars } from './lib/bars'
import { setAtHome } from './lib/update'
import { useAccount } from './lib/useAccount'
import { Account } from './screens/Account'
import { Home } from './screens/Home'
import { Practice } from './screens/Practice'
import { Words } from './screens/Words'

const words = deck.map((c) => c.word)

interface Round { id: number; steps: Step[] }
type View = { name: 'home' } | { name: 'words' } | { name: 'account' } | { name: 'practice'; round: Round }

export function App() {
  const [progress, setProgress] = useState<Progress>(load)
  const [view, setView] = useState<View>({ name: 'home' })
  const [asked, setAsked] = useState(() => consent() !== null)
  const [, refresh] = useState(0)
  const account = useAccount(progress, setProgress)
  const hits = useRef(progress.hits.length)

  useBars()
  useEffect(() => save(progress), [progress])
  useEffect(() => setAtHome(view.name === 'home'), [view.name])
  useEffect(() => {
    if (progress.hits.length === hits.current + 1) track('goal_reached', { goal: progress.goal })
    hits.current = progress.hits.length
  }, [progress.hits.length])
  useEffect(() => {
    // The phone's back button returns home instead of closing the app.
    const back = () => setView({ name: 'home' })
    // Reopening the app on a new day shows the right day.
    const wake = () => { if (!document.hidden) refresh((n) => n + 1) }
    addEventListener('popstate', back)
    document.addEventListener('visibilitychange', wake)
    return () => { removeEventListener('popstate', back); document.removeEventListener('visibilitychange', wake) }
  }, [])

  function go(next: View) {
    if (view.name === 'home') history.pushState(null, '')
    scrollTo(0, 0)
    setView(next)
  }
  function practise(steps: Step[]) {
    track('round_start', { cards: steps.length })
    go({ name: 'practice', round: { id: Date.now(), steps } })
  }
  const newRound = () => practise(buildRound(progress, words, new Date(), shuffle, startWith))
  const exit = () => history.back()
  const known = (word: string, on: boolean) => setProgress((p) => setKnown(p, word, on, new Date()))

  if (view.name === 'practice') {
    return (
      <Practice
        key={view.round.id}
        signedIn={Boolean(account.account)}
        steps={view.round.steps}
        onResult={(step, result, proved) => {
          track('answer', { exercise: step.kind, result })
          setProgress((p) => record(p, step.word, step.kind, result, new Date(), proved))
        }}
        onDone={(right, total) => track('round_end', { right, total })}
        onKnown={(word) => known(word, true)}
        onAgain={newRound}
        onExit={exit}
      />
    )
  }
  if (view.name === 'account') return <Account state={account} onExit={exit} />
  if (view.name === 'words') {
    return <Words progress={progress} onKnown={known} onExit={exit} onPractise={(w) => practise(buildReview(progress, w, shuffle))} />
  }
  return (
    <Home
      progress={progress}
      onGoal={(g) => setProgress((p) => setGoal(p, g, new Date()))}
      onStart={newRound}
      onWords={() => go({ name: 'words' })}
      onAccount={() => go({ name: 'account' })}
      email={account.account?.email}
      onConsent={asked ? undefined : (choice) => { setConsent(choice); setAsked(true) }}
    />
  )
}
