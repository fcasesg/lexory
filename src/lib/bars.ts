import { useEffect } from 'react'

/** Matches the phone's own bars, and the space around the page, to the colour of the screen. */
export function useBars() {
  useEffect(() => {
    const screen = document.querySelector('main.screen')
    const colour = screen && getComputedStyle(screen).getPropertyValue('--bg').trim()
    if (!colour) return
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', colour)
    document.documentElement.style.setProperty('--screen', colour)
  })
}
