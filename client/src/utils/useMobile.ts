import { useSyncExternalStore } from "react"

// Keep conditional UI in sync with Tailwind's md breakpoint.
const mobile = window.matchMedia?.("(width < 48rem)")
const subscribe = (notify: () => void) => {
  mobile?.addEventListener("change", notify)
  return () => mobile?.removeEventListener("change", notify)
}

export function useMobile() {
  return useSyncExternalStore(subscribe, () => mobile?.matches ?? false)
}

// Fixed overlays otherwise stay behind the on-screen keyboard on mobile Safari.
export function trackVisibleViewport(element: HTMLElement) {
  const viewport = window.visualViewport
  if (!viewport) return
  const update = () => {
    const bottom = Math.max(0, window.innerHeight - viewport.offsetTop - viewport.height)
    element.style.setProperty("--visible-height", viewport.height + "px")
    element.style.setProperty("--keyboard", bottom + "px")
  }
  update()
  viewport.addEventListener("resize", update)
  viewport.addEventListener("scroll", update)
  return () => {
    viewport.removeEventListener("resize", update)
    viewport.removeEventListener("scroll", update)
    element.style.removeProperty("--visible-height")
    element.style.removeProperty("--keyboard")
  }
}
