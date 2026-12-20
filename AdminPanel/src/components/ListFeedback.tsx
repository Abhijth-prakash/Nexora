type Props = {
  error?: string | null
  filtered: boolean
  reset: () => void
  retry: () => void
}

export default function ListFeedback({ error, filtered, reset, retry }: Props) {
  return (
    <div role={error ? "alert" : "status"} className="py-16 text-center text-sm text-slate-700">
      <p className="font-semibold">
        {error ? "Unable to load records." : filtered ? "No matching results." : "No records available."}
      </p>
      {error && <p className="mt-1 text-slate-500">{error}</p>}
      {(error || filtered) && (
        <button type="button" onClick={error ? retry : reset}
          className="mt-3 font-semibold text-orange-600 hover:underline">
          {error ? "Try again" : "Reset filters"}
        </button>
      )}
    </div>
  )
}
