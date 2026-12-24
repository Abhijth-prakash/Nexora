import { useMobile } from "../../utils/useMobile"
import { DetailSkeleton } from "./DetailSkeleton"
import { ProductCardsSkeleton } from "./CatalogSkeletons"
import { ListSkeleton } from "./ListSkeleton"
import { Skeleton } from "./Skeleton"

export const wishlistGrid = "grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4"

export function WishlistSkeleton() {
  // Reserve one row at each breakpoint, even on a single-column phone.
  return <ProductCardsSkeleton count={4} className={`${wishlistGrid} [&>*:nth-child(n+2)]:hidden sm:[&>*:nth-child(2)]:block xl:[&>*:nth-child(3)]:block 2xl:[&>*:nth-child(4)]:block`} />
}

function StatsSkeleton() {
  return <div className="grid gap-4 sm:grid-cols-3">
    {[1, 2, 3].map(i => <Skeleton key={i} className="h-24" />)}
  </div>
}

export function AddressSkeleton() {
  return <div className="space-y-5">
    <Skeleton className="h-14 sm:hidden" />
    <StatsSkeleton />
    <Skeleton className="h-20" />
    <div className="grid gap-4 xl:grid-cols-2">
      {[1, 2].map(i => <Skeleton key={i} className="h-48" />)}
    </div>
  </div>
}

export function WalletSkeleton() {
  return <div className="mt-5 space-y-5">
    <Skeleton className="h-36 rounded-2xl" />
    <StatsSkeleton />
    <Skeleton className="h-7 w-44" />
    <ListSkeleton label="Loading wallet transactions" />
  </div>
}

function Content({ path }: { path: string }) {
  if (path === "/users/wallet") return <WalletSkeleton />
  if (path === "/users/wishlist") return <WishlistSkeleton />
  if (path === "/profile/address") return <AddressSkeleton />
  if (path.startsWith("/users/orders/returns/")) return <DetailSkeleton label="Loading return details" />
  if (path.startsWith("/users/orders")) return <ListSkeleton label="Loading orders" image />
  return <>
    <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-gray-100 p-6">
      <Skeleton variant="circle" className="size-16 shrink-0" />
      <Skeleton className="h-7 w-48 max-w-[50%]" />
      <Skeleton className="h-20 w-full xl:ml-auto xl:w-44" />
    </div>
    <Skeleton className="mt-6 h-7 w-40" />
    <Skeleton variant="text" className="mt-3 w-1/2" />
    <div className="mt-6 grid gap-5 xl:grid-cols-2">
      {[1, 2, 3, 4].map(i => <Skeleton key={i} className="h-28" />)}
    </div>
  </>
}

export function ProfileSkeleton({ path }: { path: string }) {
  const mobile = useMobile()
  if (mobile && path === "/myprofile") {
    return <div role="status" aria-busy="true" className="min-h-[calc(100dvh-5rem)] space-y-4 bg-[#f6f6f6] px-4 pt-4 pb-20">
      <span className="sr-only">Checking your session…</span>
      <div className="flex items-center gap-3 rounded-2xl border border-gray-100 bg-white p-4">
        <Skeleton variant="circle" className="size-14" />
        <div className="flex-1 space-y-3">
          <Skeleton className="h-5 w-2/3" />
          <Skeleton variant="text" />
          <Skeleton variant="text" className="w-1/2" />
        </div>
      </div>
      {[5, 3].map(count => <div key={count} className="rounded-2xl border border-gray-200 bg-white">
        {Array.from({length: count}, (_, i) => <div key={i} className="flex h-14 items-center gap-3 px-4">
          <Skeleton className="size-8" />
          <Skeleton variant="text" className="w-1/2" />
        </div>)}
      </div>)}
      <Skeleton className="h-12" />
    </div>
  }
  const form = path === "/profile/editprofile" || path === "/profile/changepassword"
  const order = /^\/users\/orders\/(?!returns$|cancelled$)[^/]+$/.test(path)
  return <div role="status" aria-busy="true" className="min-h-screen bg-[#f6f6f6] px-3 py-4 sm:px-4 lg:px-5">
    <span className="sr-only">Checking your session…</span>
    {/* Only announce the session check until private routes can mount. */}
    {form || order ? <div aria-hidden="true" className="mx-auto max-w-5xl py-8">
      <DetailSkeleton label="Loading details" layout={form ? "form" : "record"} />
    </div> : <div aria-hidden="true" className="grid grid-cols-1 gap-5 lg:grid-cols-[320px_minmax(0,1fr)]">
      <div className="flex h-11 items-center md:hidden"><Skeleton className="h-4 w-28" /></div>
      <div className="hidden md:block min-h-[calc(100vh-105px)] rounded-2xl border border-gray-200 bg-white shadow-sm">
        <div className="flex items-center gap-4 border-b border-gray-100 p-6">
          <Skeleton variant="circle" className="size-14 shrink-0" />
          <div className="flex-1 space-y-3">
            <Skeleton className="h-5 w-3/4" />
            <Skeleton variant="text" className="w-1/2" />
            <Skeleton variant="text" />
          </div>
        </div>
        <div className="space-y-7 p-5">
          {[3, 3, 2].map((count, group) => <div key={group}>
            <Skeleton className="mb-2 h-4 w-28" />
            {Array.from({ length: count }, (_, i) => <div key={i} className="flex h-[63px] items-center gap-3 px-3">
              <Skeleton className="size-9" />
              <Skeleton variant="text" className="w-1/2" />
            </div>)}
          </div>)}
        </div>
      </div>
      <div className="min-h-[calc(100vh-105px)] min-w-0 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm md:p-7 lg:p-9">
        <div className="mb-6 flex items-center justify-between border-b border-gray-100 pb-6">
          <div className="w-3/4 space-y-3">
            <Skeleton className="h-9 w-44 max-w-full" />
            <Skeleton variant="text" className="max-w-72" />
          </div>
          <Skeleton className="hidden size-14 sm:block" />
        </div>
        <Content path={path} />
      </div>
    </div>}
  </div>
}
