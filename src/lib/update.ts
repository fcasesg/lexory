// Loads a new version as soon as it is ready, but never in the middle of a round.
let atHome = true
let ready = false

const reload = () => { if (ready && atHome) location.reload() }

export function setAtHome(home: boolean) {
  atHome = home
  reload()
}

export function watchForUpdates() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  const sw = navigator.serviceWorker
  // The first install also takes control, but there is nothing newer to load then.
  let installed = Boolean(sw.controller)
  sw.addEventListener('controllerchange', () => {
    if (installed) { ready = true; reload() }
    installed = true
  })
  addEventListener('load', async () => {
    const registration = await sw.register('./sw.js', { scope: './' }).catch(() => null)
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) registration?.update().catch(() => {})
    })
  })
}
