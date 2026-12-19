import { useEffect, useState } from 'react'
import { deck, shuffle } from './lib/deck'
import { buildReview, buildRound, record, setGoal, setKnown, type Progress, type Step } from './lib/schedule'
import { load, save } from './lib/store'
import { Home } from './screens/Home'
import { Practice } from './screens/Practice'
import { Words } from './screens/Words'

const words = deck.map((c) => c.word)

interface Round { id: number; steps: Step[] }
type View = { name: 'home' } | { name: 'words' } | { name: 'practice'; round: Round }

export function App() {
  const [progress, setProgress] = useState<Progress>(load)
  const [view, setView] = useState<View>({ name: 'home' })
  const [, refresh] = useState(0)

  useEffect(() => save(progress), [progress])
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
  const practise = (steps: Step[]) => go({ name: 'practice', round: { id: Date.now(), steps } })
  const newRound = () => practise(buildRound(progress, words, new Date(), shuffle))
  const exit = () => history.back()
  const known = (word: string, on: boolean) => setProgress((p) => setKnown(p, word, on, new Date()))

  if (view.name === 'practice') {
    return (
      <Practice
        key={view.round.id}
        steps={view.round.steps}
        onResult={(step, result) => setProgress((p) => record(p, step.word, step.kind, result, new Date()))}
        onKnown={(word) => known(word, true)}
        onAgain={newRound}
        onExit={exit}
      />
    )
  }
  if (view.name === 'words') {
    return <Words progress={progress} onKnown={known} onExit={exit} onPractise={(w) => practise(buildReview(progress, w, shuffle))} />
  }
  return (
    <Home
      progress={progress}
      onGoal={(g) => setProgress((p) => setGoal(p, g, new Date()))}
      onStart={newRound}
      onWords={() => go({ name: 'words' })}
    />
  )
}
