import { Skeleton } from "./Skeleton"

export function TableRowsSkeleton({ columns, count = 5, image = false }: {
  columns: number
  count?: number
  image?: boolean
}) {
  return <>{Array.from({ length: count }, (_, row) => (
    <tr key={row} aria-hidden="true" className="border-b border-slate-100">
      {Array.from({ length: columns }, (_, cell) => (
        <td key={cell} className="px-5 py-4">
          <div className="flex items-center gap-3">
            {image && cell === 0 && <Skeleton className="size-11 shrink-0" />}
            <Skeleton variant="text" className={cell === 0 ? "w-28 max-w-full" : "w-16 max-w-full"} />
          </div>
        </td>
      ))}
    </tr>
  ))}</>
}

export function ListSkeleton({ label, count = 3, columns, image = false }: {
  label: string
  count?: number
  columns: { count: number; className: string }
  image?: boolean
}) {
  return <div role="status" aria-label={label} aria-busy="true" className="divide-y divide-slate-100">
    {Array.from({ length: count }, (_, index) => (
      <div key={index} className={`grid grid-cols-2 items-center gap-4 px-5 py-5 ${columns.className}`}>
        {image && <div className="flex min-w-0 items-center gap-3">
          <Skeleton className="size-12 shrink-0" />
          <Skeleton variant="text" className="w-24 max-w-full" />
        </div>}
        {Array.from({ length: columns.count - Number(image) }, (_, cell) => (
          <Skeleton key={cell} variant="text" className="w-20 max-w-full" />
        ))}
      </div>
    ))}
  </div>
}
