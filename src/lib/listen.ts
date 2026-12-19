// Chrome's speech recognition. TypeScript has no built-in types for it.
interface Recognition {
  lang: string
  interimResults: boolean
  onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void
  onerror: (e: { error: string }) => void
  onend: () => void
  start(): void
  stop(): void
}
const w = window as unknown as Record<string, (new () => Recognition) | undefined>
const Api = w.SpeechRecognition ?? w.webkitSpeechRecognition

/** Browsers allow the microphone only on https pages or localhost. */
export const canListen = Boolean(Api) && window.isSecureContext

/** Starts listening and returns a function that stops it. */
export function listen({ onText, onEnd }: { onText: (t: string) => void; onEnd: (problem?: string) => void }): () => void {
  const r = new Api!()
  let problem: string | undefined
  r.lang = 'en-GB'
  r.interimResults = true
  r.onresult = (e) => onText(Array.from(e.results, (x) => x[0].transcript).join(' '))
  r.onerror = (e) => {
    if (e.error === 'aborted') return
    problem = e.error === 'not-allowed' ? 'The microphone is blocked. You can type instead.'
      : e.error === 'no-speech' ? 'I did not hear anything. Try again?'
      : 'The microphone is not working. You can type instead.'
  }
  r.onend = () => onEnd(problem)
  r.start()
  return () => r.stop()
}
