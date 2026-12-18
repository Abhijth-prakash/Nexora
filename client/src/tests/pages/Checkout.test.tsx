import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { Route, Routes } from "react-router-dom"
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
