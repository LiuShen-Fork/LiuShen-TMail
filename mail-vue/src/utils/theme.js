export function applyTheme(nextIsDark) {
  const root = document.documentElement
  root.classList.toggle('dark', nextIsDark)
  const isMobile = !window.matchMedia("(pointer: fine) and (hover: hover)").matches
  document.getElementById('theme-color-meta')?.setAttribute(
    'content',
    nextIsDark ? (isMobile ? '#191c1a' : '#1a1d1b') : (isMobile ? '#FFFFFF' : '#FAFCFB')
  )
}

export function setTheme(nextIsDark, event) {
  const root = document.documentElement
  if (!document.startViewTransition) {
    applyTheme(nextIsDark)
    return
  }
  const x = event?.clientX ?? window.innerWidth / 2
  const y = event?.clientY ?? window.innerHeight / 2
  const endRadius = Math.hypot(
    Math.max(x, window.innerWidth - x),
    Math.max(y, window.innerHeight - y)
  )
  root.setAttribute('data-theme-to', nextIsDark ? 'dark' : 'light')
  root.style.setProperty('--vt-x', `${x}px`)
  root.style.setProperty('--vt-y', `${y}px`)
  root.style.setProperty('--vt-end-radius', `${endRadius + 10}px`)
  document.startViewTransition(() => applyTheme(nextIsDark))
}
