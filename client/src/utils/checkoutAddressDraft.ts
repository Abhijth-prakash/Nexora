import type { BuyNowPayload } from "./apiTypes"
import type { BaseAddress } from "./baseTypes"

export const CHECKOUT_PATH = "/users/Checkout"
const storageKey = "nexora.checkoutAddressDraft"
const lifetime = 30 * 60 * 1000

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
