import { sameProgress } from './merge'
import type { Progress } from './schedule'

export type SyncStatus = 'saving' | 'saved' | 'waiting'

interface Options {
  read: () => Progress
  apply: (merged: Progress) => void
  push: (local: Progress) => Promise<Progress>
  onStatus: (s: SyncStatus) => void
  delay?: number
}

/** Saves one change at a time. If something changes during a save, it saves again. */
export function createSyncer({ read, apply, push, onStatus, delay = 1500 }: Options) {
  let timer: ReturnType<typeof setTimeout> | undefined
  let running: Promise<boolean> | null = null
  let saved: Progress | null = null
  let stopped = false

  async function run(): Promise<boolean> {
    onStatus('saving')
    try {
      let sent: Progress
      do {
        sent = read()
        const merged = await push(sent)
        if (stopped) return false
        saved = merged
        apply(merged)
      } while (!sameProgress(read(), saved) && !sameProgress(read(), sent))
      onStatus('saved')
      return true
    } catch {
      if (!stopped) onStatus('waiting')
      return false
    }
  }
  /** Saves now. Resolves to false if it could not reach the server. */
  function flush(): Promise<boolean> {
    clearTimeout(timer)
    running ??= run().finally(() => { running = null })
    return running
  }
  return {
    flush,
    changed() {
      if (saved && sameProgress(read(), saved)) return
      clearTimeout(timer)
      timer = setTimeout(flush, delay)
    },
    stop() { stopped = true; clearTimeout(timer) },
  }
}
