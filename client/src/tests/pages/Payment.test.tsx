import { act, fireEvent, screen, waitFor } from "@testing-library/react"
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
  totalAmount: 499,
  address: { fullName: "Test Recipient", address: "42 Test Road", city: "Delhi", phone: "+919876543210" },
  items: [{ _id: "item", name: "Stored Runner", color: "Blue", size: "M", quantity: 1 }],
}

function setup({ paidAfter = false, retryAfter = true } = {}) {
  let statusReads = 0
  const api = mockApi((method, url) => {
    if (url.endsWith("/payment-status")) {
      statusReads += 1
      return { data: {
        order, orderStatus: order.orderStatus, isPaid: paidAfter && statusReads > 1,
        reservationValid: retryAfter || statusReads === 1, retrySafe: retryAfter || statusReads === 1,
      } }
    }
    if (url === "/users/order/payment/razorpay") return { data: { keyId: "key", razorpayOrderId: "provider-order", amount: 49900, currency: "INR", orderId: order._id } }
    if (url === "/users/order/razorpay/verifypayment") return { data: [{ ...order, paymentStatus: "paid" }] }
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
  window.Razorpay = jest.fn(function (config) {
    options = config
    return { open, close, on: (_event, callback) => {
      fail = () => callback({ error: { code: "fixture", description: "", reason: "", source: "", step: "", metadata: { order_id: "provider-order", payment_id: "payment" } } })
    } }
  }) as unknown as typeof window.Razorpay
  renderApp(<Routes>
    <Route path="/users/payment" element={<Payment />} />
    <Route path="/users/payment/sucess" element={<p>Confirmed payment</p>} />
  </Routes>, { initialEntries: [`/users/payment?orderId=${order._id}`] })
  return {
    api, open, close, fail: () => fail(),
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
  expect(screen.getByText("₹499.00")).toBeVisible()
  const pay = screen.getByRole("button", { name: /pay with razorpay/i })
  fireEvent.click(pay)
  fireEvent.click(pay)
  await waitFor(() => expect(open).toHaveBeenCalledTimes(1))
  expect(api.mock.calls.filter(([request]) => request.url === "/users/order/payment/razorpay")).toHaveLength(1)
  act(fail)
  expect(await screen.findByRole("alertdialog")).toHaveTextContent("Payment failed")
  expect(close).toHaveBeenCalledTimes(1)
  expect(screen.getByRole("button", { name: "Try again" })).toBeEnabled()
})

test("a success callback wins over dismissal and a stale failure", async () => {
  const { open, succeed, dismiss, fail } = setup()
  await screen.findByText("Stored Runner")
  fireEvent.click(screen.getByRole("button", { name: /pay with razorpay/i }))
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
  fireEvent.click(screen.getByRole("button", { name: /pay with razorpay/i }))
  await waitFor(() => expect(open).toHaveBeenCalled())
  act(dismiss)
  expect(await screen.findByText("Confirmed payment")).toBeVisible()
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument()
})

test("an expired reservation has no retry action", async () => {
  const { open, dismiss } = setup({ retryAfter: false })
  await screen.findByText("Stored Runner")
  fireEvent.click(screen.getByRole("button", { name: /pay with razorpay/i }))
  await waitFor(() => expect(open).toHaveBeenCalled())
  act(dismiss)
  expect(await screen.findByRole("alertdialog")).toHaveTextContent("stock reservation expired")
  expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument()
})
