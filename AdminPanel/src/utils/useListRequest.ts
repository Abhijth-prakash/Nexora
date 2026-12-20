import { useCallback, useEffect, useState } from "react"

type Request = Promise<unknown> & { abort: () => void }
type Load = () => Request

// Account for the render before dispatch (including debounce) and same-query retries.
// The Redux slice still owns the records and guards responses by request ID.
export function useListRequest(load: Load, delay = 0) {
  const [revision, setRevision] = useState(0)
  const [completed, setCompleted] = useState<{ load: Load; revision: number }>()
  const refresh = useCallback(() => setRevision(value => value + 1), [])

  useEffect(() => {
    let current = true
    let request: Request | undefined
    const start = () => {
      request = load()
      void request.then(() => {
        if (current) setCompleted({ load, revision })
      })
    }
    const timer = delay ? window.setTimeout(start, delay) : undefined
    if (!delay) start()
    return () => {
      current = false
      window.clearTimeout(timer)
      request?.abort()
    }
  }, [load, delay, revision])

  return { waiting: completed?.load !== load || completed.revision !== revision, refresh }
}
