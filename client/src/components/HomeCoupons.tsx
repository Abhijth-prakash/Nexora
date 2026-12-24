import { ArrowUpRight, Check, Copy } from "lucide-react"
import { useEffect, useRef, useState, type ReactNode } from "react"
import { Link } from "react-router-dom"
import { toast } from "react-toastify"
import { useAppSelector } from "../redux/hooks"
import { Skeleton } from "../loading/skeleton"
import { CouponPromotionApi } from "../utils/api"
import type { PromotionalCoupon } from "../utils/apiTypes"

const currency = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 })
const expiryLabel = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" })
const themes = [
  "from-violet-200 via-indigo-100 to-sky-200 [&>div:first-child]:bg-violet-300/55",
  "from-amber-200 via-orange-100 to-rose-200 [&>div:first-child]:bg-orange-300/50",
  "from-sky-200 via-cyan-100 to-teal-200 [&>div:first-child]:bg-sky-300/55",
  "from-emerald-200 via-green-100 to-cyan-200 [&>div:first-child]:bg-emerald-300/55",
]
const cardMask = "mask-[radial-gradient(circle_at_left_center,transparent_8px,black_9px),radial-gradient(circle_at_right_center,transparent_8px,black_9px)] mask-intersect"
const grid = "grid auto-rows-fr gap-5 sm:grid-cols-2 lg:gap-6"

function countdown(milliseconds: number) {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1000))
  return [Math.floor(seconds / 86400), Math.floor(seconds / 3600) % 24, Math.floor(seconds / 60) % 60, seconds % 60]
    .map(value => String(value).padStart(2, "0")).join(" : ")
}

function Ticket({ theme, loading = false, children }: { theme: string; loading?: boolean; children: ReactNode }) {
  return (
    <div className="min-w-0 drop-shadow-[0_4px_8px_rgba(15,23,42,0.12)] motion-safe:transition-[translate,filter] motion-safe:duration-200 motion-safe:hover:-translate-y-0.5 hover:drop-shadow-[0_8px_14px_rgba(15,23,42,0.16)]">
      <article className={`grid h-full min-h-56 grid-cols-[2.65rem_minmax(0,1fr)] overflow-hidden rounded-2xl bg-linear-to-br text-slate-950 ${cardMask} ${theme}`}>
        <div aria-hidden="true" className="flex items-center justify-center border-r border-dashed border-slate-700/35">
          {!loading && <span className="-rotate-90 text-[0.625rem] font-bold tracking-[0.25em]">DISCOUNT</span>}
        </div>
        {children}
      </article>
    </div>
  )
}

function CouponCard({ coupon, expiry, now, index }: {
  coupon: PromotionalCoupon
  expiry: number | null
  now: number
  index: number
}) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timeout = window.setTimeout(() => setCopied(false), 2000)
    return () => window.clearTimeout(timeout)
  }, [copied])

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(coupon.code)
      setCopied(true)
      toast.success("Coupon code copied")
    } catch {
      toast.error("Couldn’t copy the code. You can select and copy it manually.")
    }
  }

  const discount = coupon.discountType === "percentage"
    ? `${coupon.discountValue}% off`
    : `${currency.format(coupon.discountValue)} off`
  const terms = [
    coupon.minOrderAmount > 0 && `Minimum order ${currency.format(coupon.minOrderAmount)}`,
    coupon.discountType === "percentage" && coupon.maxDiscount != null && `Save up to ${currency.format(coupon.maxDiscount)}`,
    coupon.categoryRestricted && "Selected categories",
  ].filter(Boolean).join(" · ")

  return (
    <Ticket theme={themes[index % themes.length]}>
      <div className="flex min-w-0 flex-col gap-3 px-4 py-4 sm:px-5">
        <div>
          <h3 className="break-words text-3xl font-black leading-none tracking-tight sm:text-4xl">{discount}</h3>
          {coupon.description && <p className="mt-1.5 line-clamp-2 break-words text-sm font-semibold leading-snug">{coupon.description}</p>}
          {terms && <p className="mt-1 break-words text-xs leading-relaxed text-slate-700">{terms}</p>}
        </div>
        <div className="mt-auto flex flex-col gap-2.5">
          {coupon.alreadyRedeemed && <p className="text-sm font-bold">Already redeemed</p>}
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed border-slate-700/45 bg-white/35 p-1.5 pl-2.5">
            <code aria-label={`Coupon code ${coupon.code}`} className="min-w-0 select-all font-mono text-sm font-bold tracking-wide [overflow-wrap:anywhere]">{coupon.code}</code>
            <button type="button" onClick={() => void copyCode()} disabled={copied}
              className="ml-auto inline-flex min-h-11 md:min-h-9 shrink-0 items-center gap-1.5 rounded-md bg-slate-900 px-2.5 text-xs font-semibold text-white hover:bg-slate-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950">
              {copied ? <Check aria-hidden="true" size={14} /> : <Copy aria-hidden="true" size={14} />}
              {copied ? "Copied!" : "Copy Code"}
            </button>
          </div>
          <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-1">
            {expiry !== null && (
              <div className="text-slate-700">
                <p role="timer" aria-label={`Time remaining for ${coupon.code}`} className="font-mono text-xs font-bold tabular-nums">{countdown(expiry - now)}</p>
                <p className="text-[0.625rem]">Days : Hours : Minutes : Seconds</p>
                <p className="mt-0.5 text-[0.6875rem] leading-snug">Ends <time dateTime={coupon.expiryDate ?? undefined}>{expiryLabel.format(expiry)}</time></p>
              </div>
            )}
            <Link to="/products" className="inline-flex min-h-11 md:min-h-6 shrink-0 items-center gap-1 rounded-sm text-xs font-bold underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950">
              Shop Now <ArrowUpRight aria-hidden="true" size={13} />
            </Link>
          </div>
        </div>
      </div>
    </Ticket>
  )
}

export default function HomeCoupons() {
  const { logged, sessionVersion } = useAppSelector(state => state.userData)
  return <PromotionList key={logged ? sessionVersion : "guest"} logged={logged} />
}

function PromotionList({ logged }: { logged: boolean }) {
  const pending = useRef<ReturnType<typeof CouponPromotionApi.list> | null>(null)
  const [coupons, setCoupons] = useState<PromotionalCoupon[]>()
  const [now, setNow] = useState(Date.now)

  useEffect(() => {
    let current = true
    function refresh() {
      if (document.hidden) return
      pending.current ??= CouponPromotionApi.list().finally(() => { pending.current = null })
      void pending.current.then(data => {
        if (!current) return
        setNow(Date.now())
        setCoupons(logged ? data : data.map(offer => ({ ...offer, alreadyRedeemed: false })))
      }, () => {
        if (current) setCoupons([])
      })
    }
    refresh()
    window.addEventListener("focus", refresh)
    document.addEventListener("visibilitychange", refresh)
    return () => {
      current = false
      window.removeEventListener("focus", refresh)
      document.removeEventListener("visibilitychange", refresh)
    }
  }, [logged])

  const visible = coupons?.map((coupon, index) => ({
    coupon, index, expiry: coupon.expiryDate ? Date.parse(coupon.expiryDate) : null,
  })).filter(({ expiry }) => expiry === null || expiry > now)
  const hasCountdown = Boolean(visible?.some(({ expiry }) => expiry !== null))

  useEffect(() => {
    if (!hasCountdown) return
    const refreshClock = () => setNow(Date.now())
    const interval = window.setInterval(refreshClock, 1000)
    document.addEventListener("visibilitychange", refreshClock)
    return () => {
      window.clearInterval(interval)
      document.removeEventListener("visibilitychange", refreshClock)
    }
  }, [hasCountdown])

  if (visible?.length === 0) return null

  return (
    <section aria-labelledby="home-coupons-title" className="w-full bg-white px-4 pb-8 md:px-6 md:pb-12 lg:px-16">
      <div className="mb-5">
        <h2 id="home-coupons-title" className="text-2xl font-bold tracking-tight text-slate-950">Exclusive Offers</h2>
        <p className="mt-1 text-sm text-slate-600">Extra savings on your favourite products.</p>
      </div>
      {visible ? (
        <div className={`${grid} ${visible.length > 2 ? "xl:grid-cols-3" : ""}`}>
          {visible.map(({ coupon, expiry, index }) => <CouponCard key={coupon.code} coupon={coupon}
            expiry={expiry} now={now} index={index} />)}
        </div>
      ) : (
        <div role="status" aria-label="Loading promotional offers" className={grid}>
          {[0, 1].map(index => (
            <Ticket key={index} theme="from-slate-50 to-slate-100 [&>div:first-child]:bg-slate-200/50" loading>
              <div className="space-y-3 px-4 py-4 sm:px-5">
                <Skeleton className="h-9 w-32" />
                <Skeleton variant="text" className="w-40 max-w-full" />
                <Skeleton className="mt-7 h-11 w-full" />
                <Skeleton variant="text" className="w-28" />
              </div>
            </Ticket>
          ))}
        </div>
      )}
    </section>
  )
}
