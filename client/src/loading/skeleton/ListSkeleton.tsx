import { Skeleton } from "./Skeleton"

export function ListSkeleton({ label, count = 3, image = false }: {
  label: string
  count?: number
  image?: boolean
}) {
  return <div role="status" aria-label={label} aria-busy="true" className="divide-y divide-slate-100">
    {Array.from({ length: count }, (_, index) => (
      <div key={index} className="flex items-center gap-4 rounded-xl border border-slate-100 bg-white p-5">
        {image && <Skeleton className="size-12 shrink-0" />}
        <div className="flex-1 space-y-3">
          <Skeleton variant="text" className="w-1/2 max-w-48" />
          <Skeleton variant="text" className="w-1/3 max-w-32" />
        </div>
        <Skeleton className="h-8 w-16 shrink-0 sm:w-24" />
      </div>
    ))}
  </div>
}
