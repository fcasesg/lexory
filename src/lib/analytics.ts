// Google Analytics loads only after someone agrees. Typed or spoken text is never sent.
import type { Analytics } from 'firebase/analytics'

const KEY = 'vocab-analytics'
export type Consent = 'yes' | 'no' | null

export const consent = (): Consent => localStorage.getItem(KEY) as Consent

let ready: Promise<{ ga: Analytics; log: typeof import('firebase/analytics').logEvent; enable: (on: boolean) => void }> | null = null

function start() {
  ready ??= Promise.all([import('firebase/analytics'), import('./firebase')]).then(([m, { app }]) => {
    const ga = m.initializeAnalytics(app, { config: { allow_google_signals: false, allow_ad_personalization_signals: false } })
    return { ga, log: m.logEvent, enable: (on) => m.setAnalyticsCollectionEnabled(ga, on) }
  })
  ready.catch(() => { ready = null })
  return ready
}

export function setConsent(choice: 'yes' | 'no') {
  localStorage.setItem(KEY, choice)
  if (choice === 'yes') start().then((a) => a.enable(true), () => {})
  else {
    ready?.then((a) => a.enable(false), () => {})
    for (const c of document.cookie.split('; ')) {
      const name = c.split('=')[0]
      if (name.startsWith('_ga')) for (const d of ['', `; domain=${location.hostname}`]) document.cookie = `${name}=; max-age=0; path=/${d}`
    }
  }
}

export function track(event: string, params: Record<string, string | number> = {}) {
  if (consent() === 'yes') start().then((a) => a.log(a.ga, event, params), () => {})
}

if (typeof window !== 'undefined' && typeof localStorage !== 'undefined' && consent() === 'yes') start().catch(() => {})
