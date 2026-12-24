import { X } from "lucide-react"
import { useLayoutEffect, useRef, type ReactNode } from "react"
import { trackVisibleViewport } from "../utils/useMobile"

type Props = {
  children: ReactNode
  onClose: () => void
  onApply: () => void
  onClear: () => void
}

export default function MobileFilterSheet({ children, onClose, onApply, onClear }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const sheet = ref.current!
    const overflow = document.documentElement.style.overflow
    document.documentElement.style.overflow = "hidden"
    sheet.showModal()
    const stop = trackVisibleViewport(sheet)
    return () => {
      stop?.()
      sheet.close()
      document.documentElement.style.overflow = overflow
    }
  }, [])

  return <dialog ref={ref} aria-labelledby="filter-heading"
    onCancel={onClose}
    onClick={event => { if (event.target === event.currentTarget) onClose() }}
    className="fixed inset-x-0 top-auto bottom-[var(--keyboard,0px)] m-0 h-[min(83dvh,var(--visible-height,100dvh))] max-h-none w-full max-w-none overflow-hidden rounded-t-3xl bg-white p-0 text-gray-900 backdrop:bg-black/40 motion-safe:transition-transform motion-safe:duration-200 starting:translate-y-full">
    <div className="flex h-full flex-col">
      <div className="shrink-0 px-4 pt-2">
        <div className="mx-auto h-1 w-10 rounded-full bg-gray-300" />
        <div className="flex items-center justify-between py-1">
          <h2 id="filter-heading" className="text-lg font-bold">Filters</h2>
          <button type="button" aria-label="Close filters" onClick={onClose} className="grid size-11 place-items-center"><X size={20} /></button>
        </div>
      </div>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain border-y border-gray-100 bg-gray-50 p-4 [overflow-wrap:anywhere] [&_button]:min-h-11 [&_label]:min-h-10 [&_input]:text-base">
        {children}
      </div>
      <div className="grid shrink-0 grid-cols-[1fr_2fr] gap-3 px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] text-sm font-semibold">
        <button type="button" className="min-h-11 rounded-xl border border-gray-300" onClick={onClear}>Clear All</button>
        <button type="button" className="min-h-11 rounded-xl bg-[#ff5a1f] text-white" onClick={onApply}>Apply Filters</button>
      </div>
    </div>
  </dialog>
}
