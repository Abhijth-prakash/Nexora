import { AddressSchema } from "../../utils/Validation"
import { checkoutCouponContext, clearCheckoutSession, getCheckoutCoupon, setCheckoutCoupon } from "../../utils/checkoutAddressDraft"

const address = { fullName: "Test Customer", address: "42 Market Road", city: "Delhi", state: "Delhi", zipCode: "110001", type: "Home" };

test.each([
  ["98765 43210", "India", "+919876543210"],
  ["+44 (20) 7946-0958", "United Kingdom", "+442079460958"],
  ["1234567890", "India", null],
  ["98765ABCDE", "India", null],
  ["02079460958", "United Kingdom", null],
  ["+1234567890123456", "Canada", null],
])("validates and normalizes %s for %s", (phone, country, expected) => {
  const result = AddressSchema.safeParse({ ...address, phone, country })
  expect(result.success ? result.data.phone : null).toBe(expected)
})

test("retains separate cart and Buy Now coupons and discards both at the customer boundary", () => {
  const buy = checkoutCouponContext({ productId: "item", variantId: "blue", size: "M", quantity: 1 })
  setCheckoutCoupon("cart", "regular-coupon")
  setCheckoutCoupon(buy, "buy-now-coupon")
  expect(getCheckoutCoupon("cart")).toBe("regular-coupon")
  expect(getCheckoutCoupon(buy)).toBe("buy-now-coupon")
  setCheckoutCoupon(buy, "")
  expect(getCheckoutCoupon(buy)).toBe("")
  expect(getCheckoutCoupon("cart")).toBe("regular-coupon")
  clearCheckoutSession()
  expect(getCheckoutCoupon("cart")).toBeUndefined()
  expect(getCheckoutCoupon(buy)).toBeUndefined()
})
