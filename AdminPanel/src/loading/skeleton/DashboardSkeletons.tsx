import { Skeleton } from "./Skeleton"

export function ChartSkeleton({ label }: { label: string }) {
  return <div role="status" aria-busy="true" aria-label={label} className="flex h-44 items-end gap-3">
    {[40, 65, 52, 78, 61, 90, 74].map(height => <Skeleton key={height} height={`${height}%`} className="flex-1" />)}
  </div>
}

export function StatSkeleton() {
  return <>
    <Skeleton className="mt-3 h-8 w-24 max-w-full" />
    <Skeleton variant="text" className="mt-3 w-28 max-w-full" />
  </>
}
