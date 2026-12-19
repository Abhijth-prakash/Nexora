import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import Payment from "../../pages/orders/Payment"
import { Route, Routes, useNavigate } from "react-router-dom"
import Address from "../../pages/Address/Address"
import Checkout from "../../pages/orders/Checkout"
import { PaymentRoutes } from "../../components/ProtectedRoutes"
import { mockApi, unexpectedRequest } from "../mocks/api"
import { renderApp } from "../render"
import { checkoutHistoryState, getCheckoutCoupon, setCheckoutCoupon } from "../../utils/checkoutAddressDraft"

const person = { _id: "user", name: "Test Shopper", email: "shopper@example.test" }
const address = {
  _id: "address", fullName: "Test Shopper", phone: "9876543210", type: "Home",
  address: "42 Market Road", city: "Delhi", state: "Delhi", country: "India", zipCode: "110001",
  isDefault: true,
}

test("restores a Buy Now checkout from Manage addresses and creates an order only on explicit submission", async () => {
  const item = { productId: "shoe", variantId: "blue", quantity: 2, size: "M", name: "Blue Runner", price: 100 }
  const summary = { coupon: null, subtotal: 200, finalAmount: 200, discount: 0 }
  const details = { productId: "shoe", variantId: "blue", quantity: 2, size: "M" }
  const api = mockApi((method, url, config) => {
    switch (url) {
      case "/auth/user": return { data: { user: person } }
      case "/profile/address": return { data: { address: [address] } }
      case "/users/cart/coupons": return { data: [] }
      case "/users/order/orderSummary":
        expect(JSON.parse(config.data)).toEqual({ couponId: "summer", isBuyNow: true, buyNowItem: details })
        return { data: summary }
      case "/users/order/GenerateOrder":
        expect(JSON.parse(config.data)).toEqual({
          addressId: "address", couponId: "summer", isBuyNow: true, buyNowItem: details,
        })
        return { data: { summary, orderId: "order", reservationId: "reservation", address } }
      default: return unexpectedRequest(method, url)
    }
  })
  renderApp(<Routes>
    <Route path="/users/checkout" element={<Checkout />} />
    <Route path="/profile/address" element={<Address />} />
    <Route element={<PaymentRoutes />}>
      <Route path="/users/payment" element={<h1>Payment step</h1>} />
    </Route>
  </Routes>, { initialEntries: [{ pathname: "/users/checkout", state: checkoutHistoryState({ isBuyNow: true, buyNowItem: item, couponId: "summer" }) }] })
  const user = userEvent.setup()

  await screen.findByText("Phone: 9876543210")
  await user.click(screen.getByRole("button", { name: "Manage addresses" }))
  await user.click(await screen.findByRole("button", { name: "Next" }))
  expect(await screen.findByText("Blue Runner")).toBeVisible()
  expect(api.mock.calls.filter(([request]) => request.url === "/users/order/GenerateOrder")).toHaveLength(0)
  await user.click(screen.getByRole("button", { name: "Continue to payment" }))
  expect(await screen.findByRole("heading", { name: "Payment step" })).toBeVisible()
})

test("a direct visit to payment without a checkout order redirects to the storefront", async () => {
  renderApp(<Routes>
    <Route path="/" element={<h1>Storefront</h1>} />
    <Route element={<PaymentRoutes />}>
      <Route path="/users/payment" element={<h1>Payment step</h1>} />
    </Route>
  </Routes>, { initialEntries: ["/users/payment"] })
  expect(await screen.findByRole("heading", { name: "Storefront" })).toBeVisible()
  expect(screen.queryByRole("heading", { name: "Payment step" })).not.toBeInTheDocument()
})

test("revalidates the saved cart coupon on entry and removes it when the backend reports expiration", async () => {
  setCheckoutCoupon("cart", "expired-coupon")
  const api = mockApi((method, url, config) => {
    switch (url) {
      case "/auth/user": return { data: { user: person } }
      case "/profile/address": return { data: { address: [address] } }
      case "/users/cart": return { data: { items: [], subtotal: 100, totalItems: 1 } }
      case "/users/cart/coupons": return { data: [] }
      case "/users/order/orderSummary": return config.params?.couponId
        ? new Error("Coupon has expired")
        : { data: { coupon: null, subtotal: 100, finalAmount: 100, discount: 0 } }
      default: return unexpectedRequest(method, url)
    }
  })
  renderApp(<Routes><Route path="/users/checkout" element={<Checkout />} /></Routes>,
    { initialEntries: ["/users/checkout"] })
  await waitFor(() => expect(api.mock.calls.filter(([request]) =>
    request.url === "/users/order/orderSummary").map(([request]) => request.params?.couponId))
    .toEqual(["expired-coupon", undefined]))
  expect(getCheckoutCoupon("cart")).toBe("")
})

test("cart checkout allows management at the address limit while the summary loads", async () => {
  const second = { ...address, _id: "office", address: "10 Office Road", isDefault: false }
  const item = { _id: "line", productId: "shoe", variantId: "blue", name: "Cart Runner", size: "M", quantity: 2, price: 100 }
  let finish!: () => void
  const pending = new Promise<void>(resolve => { finish = resolve })
  let summaries = 0
  let saved = [address, second]
  let firstDelete = true
  const api = mockApi(async (method, url, config) => {
    switch (url) {
      case "/auth/user": return { data: { user: person } }
      case "/profile/address/address":
        if (method !== "patch") return unexpectedRequest(method, url)
        saved[0] = { ...address, ...JSON.parse(config.data) }
        return { data: null }
      case "/profile/address":
        if (method === "delete") {
          if (firstDelete) {
            firstDelete = false
            return new Error("Delete failed")
          }
          saved = saved.filter(item => item._id !== JSON.parse(config.data).id)
          return { data: null }
        }
        return { data: { address: [...saved] } }
      case "/users/cart": return { data: { items: [item], subtotal: 200, totalItems: 2 } }
      case "/users/cart/coupons": return { data: [] }
      case "/users/order/orderSummary":
        if (++summaries === 1) await pending
        return { data: { subtotal: 200, finalAmount: 200, discount: 0 } }
      default: return unexpectedRequest(method, url)
    }
  })
  const user = userEvent.setup()
  renderApp(<Routes>
    <Route path="/users/checkout" element={<Checkout />} />
    <Route path="/profile/address" element={<Address />} />
  </Routes>, { initialEntries: [{ pathname: "/users/checkout", state: checkoutHistoryState({ couponId: "summer" }) }] })
  await user.click(await screen.findByRole("button", { name: /10 Office Road/ }))
  expect(screen.getByRole("button", { name: "Add New Address" })).toBeDisabled()
  const manage = screen.getByRole("button", { name: "Manage addresses" })
  expect(manage).toBeEnabled()
  await user.click(manage)
  expect(await screen.findByRole("radio", { name: "Deliver to 10 Office Road" })).toBeChecked()
  await user.click(screen.getAllByRole("button", { name: "Edit" })[0])
  const street = screen.getByDisplayValue("42 Market Road")
  await user.clear(street)
  await user.type(street, "44 Market Road")
  await user.click(screen.getByRole("button", { name: "Update Address" }))
  await screen.findByRole("radio", { name: "Deliver to 44 Market Road" })
  const removeOffice = async () => {
    await user.click(screen.getAllByRole("button", { name: "Delete" })[1])
    await user.click(screen.getByRole("button", { name: "Yes" }))
  }
  await removeOffice()
  expect(await screen.findByText("Delete failed")).toBeVisible()
  expect(screen.getByRole("button", { name: "Next" })).toBeEnabled()
  await removeOffice()
  await waitFor(() => expect(screen.getByRole("radio", { name: "Deliver to 44 Market Road" })).toBeChecked())
  finish()
  await user.click(screen.getByRole("button", { name: "Next" }))
  expect(await screen.findByRole("button", { name: /44 Market Road/ })).toHaveAttribute("aria-pressed", "true")
  expect(screen.getByText("Cart Runner")).toBeVisible()
  expect(screen.getByText("Quantity: 2")).toBeVisible()
  expect(screen.getByText("Size: M")).toBeVisible()
  expect(api.mock.calls.filter(([r]) => r.url === "/users/order/orderSummary")
    .map(([r]) => [r.method, r.params.couponId])).toEqual([["get", "summer"], ["get", "summer"]])
  expect(api.mock.calls.some(([r]) => r.url === "/users/order/GenerateOrder")).toBe(false)
})

function BrowserBack() {
  const navigate = useNavigate()
  return <button onClick={() => navigate(-1)}>Browser back</button>
}

test.each([true, false])("payment restores the selected address without submitting again (Buy Now: %s)", async isBuyNow => {
  const office = { ...address, _id: "office", address: "10 Office Road", isDefault: false }
  const item = { _id: "line", productId: "shoe", name: "Blue Runner", variantId: "blue", size: "M", quantity: 2, price: 100 }
  const summary = { subtotal: 200, finalAmount: 200, discount: 0 }
  const api = mockApi((method, url) => {
    switch (url) {
      case "/auth/user": return { data: { user: person } }
      case "/profile/address": return { data: { address: [address, office] } }
      case "/users/cart": return { data: { items: [item], subtotal: 200, totalItems: 2 } }
      case "/users/cart/coupons": return { data: [] }
      case "/users/order/orderSummary": return { data: summary }
      case "/users/order/GenerateOrder": return { data: { summary, orderId: "order", reservationId: "reservation", address: office } }
      case "/users/wallet": return { data: { balance: 100 } }
      case "/users/order/order/payment-status": return { data: {
        orderStatus: "payment_pending", reservationValid: true, isPaid: false,
        order: { _id: "order", isBuyNow, address: office, orderStatus: "payment_pending",
          subtotal: 200, totalAmount: 200, discountAmount: 0, items: [{ ...item, product: "shoe" }] },
      } }
      default: return unexpectedRequest(method, url)
    }
  })
  renderApp(<Routes>
    <Route path="/users/checkout" element={<Checkout />} />
    <Route path="/users/payment" element={<><Payment /><BrowserBack /></>} />
  </Routes>, { initialEntries: [{ pathname: "/users/checkout", state: checkoutHistoryState({
    isBuyNow, buyNowItem: isBuyNow ? item : undefined,
  }) }] })
  const user = userEvent.setup()
  await user.click(await screen.findByRole("button", { name: /10 Office Road/ }))
  await user.click(screen.getByRole("button", { name: "Continue to payment" }))
  expect(await screen.findByRole("button", { name: "Pay ₹200.00" })).toBeEnabled()
  expect(screen.getByText(/10 Office Road/)).toBeVisible()
  await user.click(screen.getByRole("button", { name: isBuyNow ? "Edit Order" : "Browser back" }))
  expect(await screen.findByRole("button", { name: /10 Office Road/ })).toHaveAttribute("aria-pressed", "true")
  expect(screen.getByText("Blue Runner")).toBeVisible()
  expect(api.mock.calls.filter(([r]) => r.url === "/users/order/GenerateOrder")).toHaveLength(1)
  if (isBuyNow) expect(api.mock.calls.some(([r]) => r.url === "/users/cart")).toBe(false)
})
