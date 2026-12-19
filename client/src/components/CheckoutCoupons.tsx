import { useEffect, useRef, useState } from "react"
import { toast } from "react-toastify"
import { validateCoupon } from "../redux/features/cartSlice"
import { useAppDispatch, useAppSelector } from "../redux/hooks"
import type { BuyNowPayload, CouponValidationResponse } from "../utils/apiTypes"
import type { BaseCartItem, BaseCoupon } from "../utils/baseTypes"

const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" })
const button = "rounded-xl bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:cursor-not-allowed disabled:bg-gray-300"

function eligibility(coupon: BaseCoupon, items: BaseCartItem[], subtotal: number, now: number) {
  if (coupon.isActive === false) return "Coupon is inactive"
  if (Date.parse(coupon.expiryDate) <= now) return "Coupon has expired"
  if (Date.parse(coupon.startDate) > now) return "Coupon is not active yet"
  if (coupon.usageLimit != null && coupon.usedCount >= coupon.usageLimit) return "Coupon usage limit reached"
  const categories = coupon.applicableCategories
  if (categories?.length && items.some(item => !item.category || !categories.includes(item.category))) {
    return "Coupon is not applicable to all items in your order"
  }
  const missing = Math.round(coupon.minOrderAmount * 100) - Math.round(subtotal * 100)
  return missing > 0 ? `Add ${money.format(missing / 100)} more to unlock this coupon` : ""
}

type Props = {
  items: BaseCartItem[]
  subtotal: number
  buyNowItem?: BuyNowPayload
  disabled: boolean
  applied?: Pick<BaseCoupon, "_id" | "code"> | null
  onApply: (coupon: CouponValidationResponse["coupon"]) => void
  onRemove: () => void
}

export default function CheckoutCoupons({ items, subtotal, buyNowItem, disabled, applied, onApply, onRemove }: Props) {
  const dispatch = useAppDispatch()
  const { coupons, couponRequestId } = useAppSelector(state => state.cartData)
  const [input, setInput] = useState("")
  const [error, setError] = useState("")
  const [now, setNow] = useState(Date.now)
  const active = useRef(true)
  const code = input.trim().toUpperCase()
  const matching = coupons.find(c => c.code === code)
  const reason = matching && eligibility(matching, items, subtotal, now)
  const busy = disabled || !!couponRequestId || !items.length || items.some(item => item.available === false)

  useEffect(() => {
    active.current = true
    return () => { active.current = false }
  }, [])

  useEffect(() => {
    const dates = coupons.flatMap(c => [Date.parse(c.startDate), Date.parse(c.expiryDate)]).filter(t => t > now)
    if (!dates.length) return
    const timer = window.setTimeout(() => setNow(Date.now()), Math.min(Math.min(...dates) - Date.now(), 2147483647))
    return () => window.clearTimeout(timer)
  }, [coupons, now])

  useEffect(() => {
    const saved = coupons.find(c => c._id === applied?._id)
    if (!busy && saved && Date.parse(saved.expiryDate) <= now) {
      onRemove()
      setError("Coupon has expired")
    }
  }, [applied, busy, coupons, now, onRemove])

  const apply = async (selected?: BaseCoupon) => {
    if (busy || (!selected && (!code || reason || code === applied?.code))) return
    const selection = selected ? { couponID: selected._id } : { code }
    const details = buyNowItem && {
      productId: buyNowItem.productId, variantId: buyNowItem.variantId,
      size: buyNowItem.size, quantity: buyNowItem.quantity,
    }
    setError("")
    try {
      const result = await dispatch(validateCoupon({ ...selection, buyNowItem: details })).unwrap()
      if (!active.current) return
      onApply(result.coupon)
      setInput("")
      toast.success(`Coupon ${result.coupon.code} applied`)
    } catch (err) {
      if (active.current) setError(typeof err === "string" ? err : "Could not apply coupon. Please try again.")
    }
  }

  return (
    <section aria-label="Coupons" className="mt-5 space-y-3 border-b border-gray-200 pb-5">
      <h3 className="text-lg font-semibold text-gray-900">Coupons</h3>
      {applied && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-green-200 bg-green-50 p-3 text-sm">
          <span role="status" className="break-all font-semibold text-green-800">{applied.code} applied</span>
          <button type="button" disabled={!!couponRequestId || disabled} className="font-medium text-red-700"
            onClick={() => { setError(""); onRemove() }}>Remove coupon</button>
        </div>
      )}
      <form className="flex gap-2" onSubmit={event => { event.preventDefault(); void apply() }}>
        <input aria-label="Coupon code" placeholder="Enter coupon code" maxLength={50} autoComplete="off"
          className="min-w-0 flex-1 rounded-xl border border-gray-300 px-3 py-2 text-sm focus:border-red-600"
          value={input} disabled={!!couponRequestId}
          onChange={event => { setInput(event.target.value); setError("") }} />
        <button className={button} disabled={busy || !code || !!reason || code === applied?.code}>
          {couponRequestId ? "Checking…" : "Apply"}
        </button>
      </form>
      {(error || reason) && <p role="alert" className="text-sm text-red-700">{error || reason}</p>}
      <ul className="max-h-64 space-y-2 overflow-y-auto">
        {coupons.filter(c => c._id !== applied?._id).map(coupon => {
          const blocked = eligibility(coupon, items, subtotal, now)
          return (
            <li key={coupon._id} className="flex items-center justify-between gap-3 rounded-xl border border-dashed border-gray-300 p-3">
              <div className="min-w-0 space-y-1 text-xs text-gray-600">
                <p className="break-all text-sm font-semibold text-gray-900">{coupon.code}</p>
                <p>{coupon.discountType === "percentage" ? `${coupon.discountValue}%` : money.format(coupon.discountValue)} off
                  {coupon.maxDiscount != null && ` up to ${money.format(coupon.maxDiscount)}`}
                  {coupon.minOrderAmount > 0 && ` on ${money.format(coupon.minOrderAmount)} or more`}</p>
                {coupon.description && <p>{coupon.description}</p>}
                {blocked && coupon !== matching && <p className="font-medium text-amber-800">{blocked}</p>}
              </div>
              <button type="button" className={button} aria-label={`Apply ${coupon.code}`}
                disabled={busy || !!blocked} onClick={() => void apply(coupon)}>Apply</button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
