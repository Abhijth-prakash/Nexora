import { Skeleton } from "./Skeleton"

export function DetailSkeleton({ label, layout = "record" }: {
  label: string
  layout?: "product" | "record" | "form" | "profile" | "checkout"
}) {
  return <div role="status" aria-label={label} aria-busy="true" className="space-y-6">
    <Skeleton className="h-7 w-48 max-w-full" />
    <div className={`grid gap-5 ${layout === "product" ? "lg:grid-cols-2" : layout === "form" ? "" : "lg:grid-cols-[2fr_1fr]"}`}>
      <div className="space-y-4 rounded-xl border border-slate-100 bg-white p-4 sm:p-6">
        {layout === "product" ? <Skeleton variant="image" className="max-h-[26rem]" />
          : layout === "profile" ? <Skeleton variant="circle" className="size-16" />
          : <Skeleton variant="text" className="w-40 max-w-full" />}
        {Array.from({ length: layout === "form" ? 4 : 3 }, (_, index) => (
          <Skeleton key={index} className={layout === "form" ? "h-10 w-full" : "h-4 w-3/4"} />
        ))}
      </div>
      {layout !== "form" && <div className="space-y-4 rounded-xl border border-slate-100 bg-white p-4 sm:p-6">
        <Skeleton className="h-6 w-3/4" />
        <Skeleton variant="text" className="w-1/2" />
        <Skeleton variant="text" className="w-1/3" />
        <Skeleton className="h-10 w-full" />
      </div>}
    </div>
  </div>
}
