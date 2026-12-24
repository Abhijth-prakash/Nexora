import { Skeleton } from "./Skeleton"

export function ProductCardsSkeleton({ count = 6, className = "grid-cols-2 sm:grid-cols-3 lg:grid-cols-6", category = false, imageClassName }: {
  count?: number
  className?: string
  category?: boolean
  imageClassName?: string
}) {
  return <div role="status" aria-label={category ? "Loading categories" : "Loading products"} aria-busy="true"
    className={`grid gap-4 ${className}`}>
    {Array.from({ length: count }, (_, index) => (
      <div key={index} className={category ? "space-y-2" : "space-y-2 rounded-xl border border-slate-200 bg-white p-3"}>
        <Skeleton className={imageClassName ?? (category ? "aspect-[4/3] w-full" : "aspect-square w-full")} />
        <Skeleton variant="text" className="mt-3 w-3/4" />
        <Skeleton variant="text" className="w-1/3" />
      </div>
    ))}
  </div>
}

export function BannerSkeleton() {
  return <section aria-busy="true" aria-label="Loading banners" className="w-full bg-white pb-11 md:pb-0">
    <Skeleton className="w-full max-md:h-[clamp(220px,62vw,280px)] md:aspect-[3/1]" radius={0} />
  </section>
}
