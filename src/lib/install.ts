import { useEffect, useState } from 'react'

interface BIPEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}
let deferred: BIPEvent | null = null
const subs = new Set<() => void>()
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault()
  deferred = e as BIPEvent
  subs.forEach((f) => f())
})
window.addEventListener('appinstalled', () => {
  deferred = null
  subs.forEach((f) => f())
})

export const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true

/** canInstall = browser offered install; call install() from a tap. */
export function useInstall() {
  const [, force] = useState(0)
  useEffect(() => {
    const f = () => force((x) => x + 1)
    subs.add(f)
    return () => {
      subs.delete(f)
    }
  }, [])
  return {
    canInstall: !!deferred && !isStandalone(),
    installed: isStandalone(),
    async install() {
      if (!deferred) return false
      await deferred.prompt()
      const r = await deferred.userChoice
      deferred = null
      force((x) => x + 1)
      return r.outcome === 'accepted'
    },
  }
}
