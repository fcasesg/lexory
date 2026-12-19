import { emptyProgress, type Progress } from './schedule'

const KEY = 'vocab-progress-v2'

export function load(): Progress {
  try {
    return { ...emptyProgress(), ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }
  } catch {
    return emptyProgress()
  }
}

export function save(p: Progress) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p))
  } catch {
    // Private browsing can refuse storage. The session still works.
  }
}
