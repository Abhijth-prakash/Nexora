import type { BuyNowPayload } from "./apiTypes"
import type { BaseAddress, BaseCartItem, Baseorder } from "./baseTypes"

export const CHECKOUT_PATH = "/users/Checkout"
const storageKey = "nexora.checkoutAddressDraft"
const sessionKey = "nexora.checkoutSession"
let fallbackSession: string | undefined
const lifetime = 30 * 60 * 1000

function checkoutSession() {
  fallbackSession ??= `${Date.now()}-${Math.random()}`
  try {
    const saved = sessionStorage.getItem(sessionKey)
    if (saved) return saved
    sessionStorage.setItem(sessionKey, fallbackSession)
  } catch { /* An in-memory marker still isolates sessions in this document. */ }
  return fallbackSession
}

export function checkoutHistoryState(checkout: CheckoutState) {
  return { checkout, session: checkoutSession() }
}

export function readCheckoutHistoryState(state: unknown): CheckoutState | undefined {
  const entry = state as ReturnType<typeof checkoutHistoryState> | null
  return entry?.session === checkoutSession() ? entry.checkout : undefined
}

export function clearCheckoutSession() {
  fallbackSession = undefined
  clearAddressDraft()
  try {
    for (const key of Object.keys(sessionStorage)) {
      if (key.startsWith("nexora.coupon:")) sessionStorage.removeItem(key)
    }
    sessionStorage.removeItem(sessionKey)
  } catch { /* Storage can be unavailable. */ }
}

export type CheckoutState = {
  isBuyNow?: boolean
  buyNowItem?: BuyNowPayload
  couponId?: string
  addressId?: string
}

type AddressDraft = {
  checkoutKey: string
  userId: string
  checkout: CheckoutState
  expiresAt: number
}

export function saveAddressDraft(checkoutKey: string, userId: string, checkout: CheckoutState) {
  sessionStorage.setItem(storageKey, JSON.stringify({
    checkoutKey, userId, checkout, expiresAt: Date.now() + lifetime,
  }))
}

export function readAddressDraft(checkoutKey: string | undefined, userId: string | undefined) {
  if (!checkoutKey || !userId) return null
  try {
    const draft: AddressDraft | null = JSON.parse(sessionStorage.getItem(storageKey) ?? "null")
    if (draft?.checkoutKey === checkoutKey && draft.userId === userId && draft.expiresAt > Date.now()) {
      return draft
    }
  } catch {
    return null
  }
  return null
}

export function clearAddressDraft() {
  try {
    sessionStorage.removeItem(storageKey)
  } catch {
    // Checkout can proceed when browser storage is unavailable.
  }
}

export function deliveryAddressId(addresses: BaseAddress[], preferred?: string) {
  return addresses.find(({ _id }) => _id === preferred)?._id ??
    addresses.find(({ isDefault }) => isDefault)?._id ?? addresses[0]?._id ?? ""
}


export function getCheckoutCoupon(context: string): string | undefined {
  try { return sessionStorage.getItem(`nexora.coupon:${checkoutSession()}:${context}`) ?? undefined }
  catch { return undefined }
}

export function setCheckoutCoupon(context: string, coupon: string) {
  try { sessionStorage.setItem(`nexora.coupon:${checkoutSession()}:${context}`, coupon) }
  catch { /* Checkout still uses the coupon in memory. */ }
}

// Revalidate even when a product swap leaves the subtotal unchanged.
export function cartCouponKey(items: BaseCartItem[], subtotal: number) {
  return JSON.stringify([subtotal, items.map(item => [
    item._id, item.productId, item.variantId, item.size, item.category, item.quantity, item.available,
  ])])
}

export function checkoutCouponContext(item?: BuyNowPayload) {
  return item ? `buy:${JSON.stringify([item.productId, item.variantId ?? null, item.size ?? null, item.quantity ?? 1])}` : "cart"
}

export function isInvalidCheckoutCoupon(error: unknown) {
  return typeof error === "string" && /coupon|minimum order amount/i.test(error) &&
    !/try again|failed to|unavailable/i.test(error)
}


export function clearPaidOrderCoupon(order: Baseorder) {
  const [item] = order.items;
  if (!order.isBuyNow) setCheckoutCoupon("cart", "");
  else if (item) {
    const productId = typeof item.product === "string" ? item.product : item.product?._id;
    const variantId = typeof item.variantId === "string" ? item.variantId : item.variantId?._id;
    if (productId) setCheckoutCoupon(checkoutCouponContext({
      productId, variantId: variantId ?? null, size: item.size ?? null, quantity: item.quantity,
    }), "");
  }
}
