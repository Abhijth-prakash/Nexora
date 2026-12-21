import userEvent from "@testing-library/user-event"
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { Route, Routes } from "react-router-dom"
import Payment from "../../pages/orders/Payment"
import { mockApi, unexpectedRequest } from "../mocks/api"
import { renderApp } from "../render"

const order = {
  _id: "000000000000000000ABCDEF",
  orderStatus: "payment_pending",
  isBuyNow: false,
  subtotal: 549,
  discountAmount: 50,
  coupon: { _id: "discount", code: "SAVE50" },
  totalAmount: 499,
  address: { fullName: "Test Recipient", address: "42 Test Road", city: "Delhi", phone: "+919876543210" },
  items: [{ _id: "item", price: 549, name: "Stored Runner", color: "Blue", size: "M", quantity: 1 }],
}

function setup({ expired = false, paidAfter = false, retryAfter = true, balance = 600, failBalance = false, rejectWallet = false } = {}) {
  let statusReads = 0
  const api = mockApi((method, url) => {
    if (url === "/users/wallet") {
      if (failBalance) {
        failBalance = false
        return new Error("Could not load wallet")
      }
      return { data: { balance } }
    }
    if (url.endsWith("/payment-status")) {
      statusReads += 1
      return { data: {
        order, expiresAt: expired ? new Date(0).toISOString() : null, orderStatus: order.orderStatus, isPaid: paidAfter && statusReads > 1,
        razorpayOrderId: statusReads > 1 ? "provider-order" : null, canSwitchPayment: statusReads > 1 && retryAfter,
        reservationValid: retryAfter || statusReads === 1, retrySafe: retryAfter || statusReads === 1,
      } }
    }
    if (url === "/users/order/payment/razorpay") return { data: { keyId: "key", razorpayOrderId: "provider-order", amount: 49900, currency: "INR", orderId: order._id } }
    if (url === "/users/order/razorpay/verifypayment") return { data: [{ ...order, paymentStatus: "paid" }] }
    if (url.endsWith("/pay-wallet")) {
      balance = rejectWallet ? 100 : balance - order.totalAmount
      if (rejectWallet) return new Error("Insufficient wallet balance")
      return { data: [{ ...order, paymentStatus: "paid", paymentMethod: "wallet" }] }
    }
    if (url === "/users/order/cod/sendOtp") return { data: null }
    if (url === "/users/order/cod/veirfyOtp") return { data: [{ ...order, paymentStatus: "cod", paymentMethod: "cod" }] }
    if (url === "/users/cart") return { data: { items: [], subtotal: 0, totalItems: 0 } }
    return unexpectedRequest(method, url)
  })
  let options: ConstructorParameters<NonNullable<typeof window.Razorpay>>[0]
  let fail!: () => void
  const close = jest.fn(() => {
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument()
    options.modal?.ondismiss?.()
  })
  const open = jest.fn()
  window.Razorpay = jest.fn(function (config): InstanceType<NonNullable<typeof window.Razorpay>> {
    options = config
    return { open, close, on: (_event, callback) => {
      fail = () => callback({ error: { code: "fixture", description: "", reason: "", source: "", step: "", metadata: { order_id: "provider-order", payment_id: "payment" } } })
    } }
  }) as unknown as typeof window.Razorpay
  const { store } = renderApp(<Routes>
    <Route path="/users/payment" element={<Payment />} />
    <Route path="/users/payment/success" element={<p>Confirmed payment</p>} />
  </Routes>, { initialEntries: [`/users/payment?orderId=${order._id}`] })
  return {
    options: () => options, api, store, open, close, fail: () => fail(),
    dismiss: () => options.modal?.ondismiss?.(),
    succeed: () => options.handler({ razorpay_order_id: "provider-order", razorpay_payment_id: "payment", razorpay_signature: "signature" }),
  }
}

afterEach(() => { delete window.Razorpay })

test("loads the persisted summary by order reference and closes Razorpay before showing a confirmed failure", async () => {
  const { api, open, close, fail } = setup()
  expect(await screen.findByText("Stored Runner")).toBeVisible()
  expect(screen.getByText("Blue · M · Qty 1")).toBeVisible()
  expect(screen.getByText(/42 Test Road/)).toBeVisible()
  const summary = within(screen.getByRole("region", { name: "Order summary" }))
  expect(summary.getByText("₹499.00")).toBeVisible()
  expect(summary.getByText("Coupon discount (SAVE50)")).toBeVisible()
  expect(summary.getByText("−₹50.00")).toBeVisible()
  expect(screen.getByRole("radio", { name: "Online Payment" })).toBeChecked()
  const pay = screen.getByRole("button", { name: "Pay ₹499.00" })
  fireEvent.click(pay)
  fireEvent.click(pay)
  await waitFor(() => expect(open).toHaveBeenCalledTimes(1))
  expect(api.mock.calls.filter(([request]) => request.url === "/users/order/payment/razorpay")).toHaveLength(1)
  act(fail)
  expect(await screen.findByRole("alertdialog")).toHaveTextContent("Payment failed")
  expect(close).toHaveBeenCalledTimes(1)
  expect(screen.getByRole("button", { name: "Try again" })).toBeEnabled()
  fireEvent.click(screen.getByRole("button", { name: "Choose another method" }))
  for (const name of ["Cash on Delivery", "Nexora Wallet"]) {
    expect(screen.getByRole("radio", { name })).toBeEnabled()
  }
})

test("a success callback wins over dismissal and a stale failure", async () => {
  const { open, succeed, dismiss, fail } = setup()
  await screen.findByText("Stored Runner")
  fireEvent.click(screen.getByRole("button", { name: "Pay ₹499.00" }))
  await waitFor(() => expect(open).toHaveBeenCalled())
  await act(async () => {
    const verified = succeed()
    dismiss()
    fail()
    await verified
  })
  expect(await screen.findByText("Confirmed payment")).toBeVisible()
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument()
})

test("dismissal reconciles an already paid order instead of showing a failure", async () => {
  const { open, dismiss } = setup({ paidAfter: true })
  await screen.findByText("Stored Runner")
  fireEvent.click(screen.getByRole("button", { name: "Pay ₹499.00" }))
  await waitFor(() => expect(open).toHaveBeenCalled())
  act(dismiss)
  expect(await screen.findByText("Confirmed payment")).toBeVisible()
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument()
})

test("an expired reservation has no retry action", async () => {
  const { open, dismiss } = setup({ retryAfter: false })
  await screen.findByText("Stored Runner")
  fireEvent.click(screen.getByRole("button", { name: "Pay ₹499.00" }))
  await waitFor(() => expect(open).toHaveBeenCalled())
  act(dismiss)
  expect(await screen.findByRole("alertdialog")).toHaveTextContent("stock reservation expired")
  expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument()
})


test("wallet submits once and refreshes the server balance before confirmation", async () => {
  const { api, store } = setup()
  expect(await screen.findByText("Available balance: ₹600.00")).toBeVisible()
  fireEvent.click(screen.getByRole("radio", { name: "Nexora Wallet" }))
  expect(screen.getByText(/Wallet payment: ₹499.00/)).toBeVisible()
  const pay = screen.getByRole("button", { name: "Pay with wallet" })
  fireEvent.click(pay)
  expect(pay).toBeDisabled()
  fireEvent.click(pay)
  await waitFor(() => expect(store.getState().walletData.wallet?.balance).toBe(101))
  const requests = api.mock.calls.filter(([r]) => r.url?.endsWith("/pay-wallet"))
  expect(requests).toHaveLength(1)
  expect(requests[0][0].data).toBeUndefined()
  expect(await screen.findByText("Confirmed payment", {}, { timeout: 4000 })).toBeVisible()
})

test("COD OTP confirmation uses the canonical success route", async () => {
  setup()
  await screen.findByText("Stored Runner")
  fireEvent.click(screen.getByRole("radio", { name: "Cash on Delivery" }))
  expect(screen.getByText("Due on delivery")).toBeVisible()
  fireEvent.click(screen.getByRole("button", { name: "Place Order" }))
  await screen.findByRole("heading", { name: "Confirm your order" })
  screen.getAllByRole("textbox").forEach((input, index) => fireEvent.change(input, { target: { value: String(index + 1) } }))
  fireEvent.click(screen.getByRole("button", { name: "Verify & Confirm Order" }))
  expect(await screen.findByText("Confirmed payment")).toBeVisible()
})

test("insufficient funds disable only wallet payment", async () => {
  const { api } = setup({ balance: 498 })
  expect(await screen.findByText(/Insufficient wallet balance/)).toBeVisible()
  const pay = screen.getByRole("radio", { name: "Nexora Wallet" })
  expect(pay).toBeDisabled()
  await userEvent.setup().click(pay)
  expect(api.mock.calls.some(([r]) => r.url?.endsWith("/pay-wallet"))).toBe(false)
  expect(screen.getByRole("button", { name: "Pay ₹499.00" })).toBeEnabled()
  expect(screen.getByRole("radio", { name: "Cash on Delivery" })).toBeEnabled()
})

test("wallet lookup can be retried and an exact balance is sufficient", async () => {
  setup({ balance: 499, failBalance: true })
  expect(screen.getByText(/Loading wallet balance/)).toBeVisible()
  expect(await screen.findByText(/Could not load wallet/)).toBeVisible()
  const pay = screen.getByRole("radio", { name: "Nexora Wallet" })
  expect(pay).toBeDisabled()
  fireEvent.click(screen.getByRole("button", { name: "Retry balance" }))
  await waitFor(() => expect(pay).toBeEnabled())
})

test("a server rejection refreshes a stale balance without confirming the order", async () => {
  setup({ rejectWallet: true })
  const pay = screen.getByRole("radio", { name: "Nexora Wallet" })
  await waitFor(() => expect(pay).toBeEnabled())
  fireEvent.click(pay)
  fireEvent.click(screen.getByRole("button", { name: "Pay with wallet" }))
  expect(await screen.findByText("Available balance: ₹100.00")).toBeVisible()
  expect(pay).toBeDisabled()
  expect(screen.queryByText("Confirmed payment")).not.toBeInTheDocument()
})

test("switching methods never charges until submission and Razorpay takes the full discounted total", async () => {
  const { api, open, options } = setup()
  await screen.findByText("Available balance: ₹600.00")
  fireEvent.click(screen.getByRole("radio", { name: "Nexora Wallet" }))
  fireEvent.click(screen.getByRole("radio", { name: "Cash on Delivery" }))
  fireEvent.click(screen.getByRole("radio", { name: "Online Payment" }))
  expect(api.mock.calls.every(([r]) => r.method === "get")).toBe(true)
  fireEvent.click(screen.getByRole("button", { name: "Pay ₹499.00" }))
  await waitFor(() => expect(open).toHaveBeenCalledTimes(1))
  expect(options()).toMatchObject({ amount: 49900, currency: "INR", order_id: "provider-order" })
  screen.getAllByRole("radio").forEach(radio => expect(radio).toBeDisabled())
})

test("closing Razorpay checks payment status before allowing a retry", async () => {
  const { open, dismiss, api } = setup()
  fireEvent.click(await screen.findByRole("button", { name: "Pay ₹499.00" }))
  await waitFor(() => expect(open).toHaveBeenCalledTimes(1))
  act(dismiss)
  expect(await screen.findByRole("alertdialog")).toHaveTextContent("Payment cancelled")
  expect(api.mock.calls.filter(([r]) => r.url?.endsWith("/payment-status"))).toHaveLength(2)
  expect(screen.getByRole("button", { name: "Try again" })).toBeEnabled()
  fireEvent.click(screen.getByRole("button", { name: "Choose another method" }))
  for (const name of ["Cash on Delivery", "Nexora Wallet"]) {
    expect(screen.getByRole("radio", { name })).toBeEnabled()
  }
})


test("an open checkout disables submission at the reservation deadline and refreshes cart", async () => {
  const { api, open } = setup({ expired: true })
  expect(await screen.findByText(/stock reservation expired/i)).toBeVisible()
  expect(screen.getByRole("button", { name: "Pay ₹499.00" })).toBeDisabled()
  expect(open).not.toHaveBeenCalled()
  expect(api.mock.calls.some(([config]) => config.url === "/users/cart")).toBe(true)
})
