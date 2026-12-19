import { act, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { getCart } from "../../redux/features/cartSlice"
import Cart from "../../pages/cart/Cart"
import Checkout from "../../pages/orders/Checkout"
import { checkoutCouponContext, checkoutHistoryState, getCheckoutCoupon } from "../../utils/checkoutAddressDraft"
import { mockApi, unexpectedRequest } from "../mocks/api"
import { renderApp } from "../render"

const coupon = {
  _id: "offer", code: "SAVE", minOrderAmount: 500, discountType: "fixed", discountValue: 50,
  isActive: true, startDate: "2020-01-01", expiryDate: "2099-01-01", applicableCategories: ["shoes"],
}
const other = { ...coupon, _id: "other", code: "MORE", discountValue: 65 }
const coupons = [coupon, other, { ...coupon, _id: "old", code: "OLD", expiryDate: "2021-01-01" },
  { ...coupon, _id: "off", code: "OFF", isActive: false },
  { ...coupon, _id: "restricted", code: "BOOKS", applicableCategories: ["books"] }]
const item = { _id: "row", productId: "shoe", variantId: "blue", category: "shoes", size: "M",
  price: 250, quantity: 2, name: "Runner", available: true, stock: 5 }
const selection = { productId: "shoe", variantId: "blue", size: "M", quantity: 2 }
const buyNowItem = { ...selection, name: "Runner", price: 1, stock: 3 }
const endpoint = "/users/cart/coupons"

function setup(quantity = 2) {
  const api = mockApi((method, url, config) => {
    const body = config.data ? JSON.parse(config.data) : {}
    const subtotal = quantity * item.price
    if (url === "/auth/user") return { data: { user: { _id: "customer" } } }
    if (url === "/profile/address") return { data: { address: [] } }
    if (url === "/users/cart/row" && method === "patch") quantity = body.quantity
    if (url === "/users/cart" || url === "/users/cart/row") {
      return { data: { items: [{ ...item, quantity }], subtotal: quantity * item.price, totalItems: quantity } }
    }
    if (url === endpoint && method === "get") return { data: coupons }
    if (url === endpoint || url === "/users/order/orderSummary") {
      const requested = body.couponID || body.couponId || config.params?.couponId
      const selected = coupons.find(c => c._id === requested || c.code === body.code)
      if (body.code && !selected) return new Error(body.code === "EXPIRED" ? "Coupon has expired" : "Invalid coupon code")
      const amount = body.buyNowItem ? 500 : subtotal
      if (selected && amount < selected.minOrderAmount) return new Error("Minimum order amount not met for coupon")
      const discount = selected?.discountValue ?? 0
      return { data: { subtotal: amount, coupon: selected ?? null, items: [item], discount, finalAmount: amount - discount } }
    }
    return unexpectedRequest(method, url)
  })
  return () => api.mock.calls.filter(([r]) => r.url === endpoint && r.method === "post").map(([r]) => JSON.parse(r.data))
}

const button = (name: string) => screen.getByRole("button", { name })
const input = () => screen.getByRole("textbox", { name: "Coupon code" })

test("cart recalculates the shortfall, unlocks at the exact minimum and invalidates after a decrease", async () => {
  const requests = setup(1)
  const user = userEvent.setup()
  renderApp(<Cart />)
  expect(await screen.findByRole("button", { name: "Apply SAVE" })).toBeDisabled()
  expect(screen.getAllByText("Add ₹250.00 more to unlock this coupon").length).toBeGreaterThan(0)
  await user.type(input(), "save")
  expect(button("Apply")).toBeDisabled()
  expect(requests()).toEqual([])
  await user.click(button("Increase quantity"))
  await waitFor(() => expect(button("Apply SAVE")).toBeEnabled())
  for (const name of ["OLD", "OFF", "BOOKS"]) expect(button("Apply " + name)).toBeDisabled()
  await user.click(button("Apply SAVE"))
  expect(await screen.findByText("SAVE applied")).toBeVisible()
  expect(getCheckoutCoupon("cart")).toBe("offer")
  await user.click(button("Decrease quantity"))
  await waitFor(() => expect(getCheckoutCoupon("cart")).toBe(""))
  expect(screen.queryByText("SAVE applied")).not.toBeInTheDocument()
  expect(button("Apply SAVE")).toBeDisabled()
  expect(requests()).toEqual([{ couponID: "offer" }, { couponID: "offer" }])
})

test("manual cart codes persist across remounts, survive failed replacement and sync with listed offers", async () => {
  const requests = setup()
  const user = userEvent.setup()
  const first = renderApp(<Cart />)
  await user.type(await screen.findByRole("textbox", { name: "Coupon code" }), " save ")
  await user.click(button("Apply"))
  expect(await screen.findByText("SAVE applied")).toBeVisible()
  expect(requests()).toEqual([{ code: "SAVE" }])
  first.unmount()
  renderApp(<Cart />)
  expect(await screen.findByText("SAVE applied")).toBeVisible()
  for (const [code, message] of [["BAD", "Invalid coupon code"], ["EXPIRED", "Coupon has expired"]]) {
    await user.clear(input())
    await user.type(input(), code)
    await user.click(button("Apply"))
    expect(await screen.findByRole("alert")).toHaveTextContent(message)
    expect(getCheckoutCoupon("cart")).toBe("offer")
  }
  await user.click(button("Apply MORE"))
  expect(await screen.findByText("MORE applied")).toBeVisible()
  expect(getCheckoutCoupon("cart")).toBe("other")
  await user.click(button("Remove coupon"))
  expect(getCheckoutCoupon("cart")).toBe("")
  expect(button("Apply MORE")).toBeEnabled()
})

test.each([false, true])("checkout uses server totals and isolates the saved code (Buy Now %s)", async isBuyNow => {
  const requests = setup(isBuyNow ? 1 : 2)
  const user = userEvent.setup()
  const selected = isBuyNow ? buyNowItem : undefined
  const context = checkoutCouponContext(selected)
  const open = () => renderApp(<Checkout />, { initialEntries: [{
    pathname: "/users/checkout", state: checkoutHistoryState({ isBuyNow, buyNowItem: selected }),
  }] })
  const first = open()
  await waitFor(() => expect(button("Apply SAVE")).toBeEnabled())
  await user.type(input(), "save")
  await user.click(button("Apply"))
  expect(await screen.findByText("SAVE applied")).toBeVisible()
  expect(screen.getByText("₹450.00")).toBeVisible()
  expect(requests()).toEqual([isBuyNow ? { code: "SAVE", buyNowItem: selection } : { code: "SAVE" }])
  expect(getCheckoutCoupon(context)).toBe("offer")
  if (isBuyNow) expect(getCheckoutCoupon("cart")).toBeUndefined()
  first.unmount()
  open()
  expect(await screen.findByText("SAVE applied")).toBeVisible()
  await user.click(button("Apply MORE"))
  expect(await screen.findByText("MORE applied")).toBeVisible()
  expect(getCheckoutCoupon(context)).toBe("other")
  await user.click(button("Remove coupon"))
  await waitFor(() => expect(button("Apply MORE")).toBeEnabled())
  expect(getCheckoutCoupon(context)).toBe("")
})

test("checkout revalidates a saved coupon when a different product has the same subtotal", async () => {
  let row = item
  const requests: (string | undefined)[] = []
  mockApi((method, url, config) => {
    if (url === "/auth/user") return { data: { user: { _id: "customer" } } }
    if (url === "/profile/address") return { data: { address: [] } }
    if (url === "/users/cart") return { data: { items: [row], subtotal: 500, totalItems: 2 } }
    if (url === endpoint && method === "get") return { data: [coupon] }
    if (url === endpoint) return { data: { coupon, discount: 50, finalAmount: 450 } }
    if (url === "/users/order/orderSummary") {
      const id = config.params?.couponId
      requests.push(id)
      if (id && row.category === "books") return new Error("Coupon is not applicable to all items")
      return { data: { subtotal: 500, coupon: id ? coupon : null, discount: id ? 50 : 0, finalAmount: id ? 450 : 500 } }
    }
    return unexpectedRequest(method, url)
  })
  const { store } = renderApp(<Checkout />)
  await waitFor(() => expect(button("Apply SAVE")).toBeEnabled())
  await userEvent.setup().click(button("Apply SAVE"))
  await screen.findByText("SAVE applied")
  row = { ...item, productId: "novel", category: "books" }
  await act(async () => { await store.dispatch(getCart()) })
  await waitFor(() => expect(getCheckoutCoupon("cart")).toBe(""))
  expect(button("Apply SAVE")).toBeDisabled()
  expect(requests).toEqual(["", "offer", "offer", ""])
})

test("a pending manual validation locks both Apply paths and checkout until the server replies", async () => {
  let reply!: (response: unknown) => void
  const pending = new Promise(resolve => { reply = resolve })
  const api = mockApi((method, url) => {
    if (url === "/auth/user") return { data: { user: { _id: "customer" } } }
    if (url === "/users/cart") return { data: { items: [item], subtotal: 500, totalItems: 2 } }
    if (url === endpoint) return method === "get" ? { data: [coupon] } : pending
    return unexpectedRequest(method, url)
  })
  renderApp(<Cart />)
  const user = userEvent.setup()
  await user.type(await screen.findByRole("textbox", { name: "Coupon code" }), "manual{Enter}")
  expect(button("Checking…")).toBeDisabled()
  expect(button("Apply SAVE")).toBeDisabled()
  expect(button("Proceed to Checkout")).toBeDisabled()
  expect(getCheckoutCoupon("cart")).toBeUndefined()
  reply(new Error("Coupon usage limit reached"))
  expect(await screen.findByRole("alert")).toHaveTextContent("Coupon usage limit reached")
  expect(button("Apply SAVE")).toBeEnabled()
  expect(api.mock.calls.filter(([r]) => r.method === "post")).toHaveLength(1)
})
