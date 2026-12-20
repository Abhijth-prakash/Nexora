import { act, fireEvent, screen, waitFor } from "@testing-library/react"
import { Route, Routes, useNavigate } from "react-router-dom"
import Orders from "../../pages/order/Orders"
import Order from "../../pages/order/Order"
import Category from "../../pages/category/Category"
import Coupon from "../../pages/coupon/Coupon"
import OrderReturns from "../../pages/order/OrderReturns"
import { mockApi, unexpectedRequest } from "../mocks/api"
import { renderApp } from "../render"

function History() {
  const navigate = useNavigate()
  return <>
    <button onClick={() => navigate(-1)}>History back</button>
    <button onClick={() => navigate(1)}>History forward</button>
    <Routes>
      <Route path="/admin/orders" element={<Orders />} />
      <Route path="/admin/orders/:id" element={<Order />} />
    </Routes>
  </>
}

const row = { _id: "0123456789abcdef01234567", orderStatus: "confirmed", paymentStatus: "paid",
  items: [], orderDate: "2026-12-01", paymentMethod: "wallet", totalAmount: 100 }
const stats = { total: 42, confirmed: 15, shipped: 4, delivered: 8 }

test("order lookup is isolated and history restores search, filters, page and counts", async () => {
  const api = mockApi((method, url, { params }) => {
    if (url !== "/admin/orders") return unexpectedRequest(method, url)
    const detail = params.search === row._id
    return { data: { orders: [row], currentPage: params.page, totalPages: detail ? 1 : 2,
      totalOrders: detail ? 1 : 6, stats } }
  })
  const { store } = renderApp(<History />, { initialEntries: ["/admin/orders"] })
  const input = screen.getByPlaceholderText(/Search order ID/)
  fireEvent.change(input, { target: { value: "Sam" } })
  const [status, payment] = screen.getAllByRole("combobox")
  fireEvent.change(status, { target: { value: "confirmed" } })
  fireEvent.change(payment, { target: { value: "paid" } })
  fireEvent.click(await screen.findByText("Next"))
  await screen.findByText(/Showing 6–6 of 6/)
  const expected = { page: 2, search: "Sam", status: "confirmed", payment: "paid" }
  fireEvent.click(screen.getByText("View"))
  await screen.findByText("All orders")
  expect(store.getState().orderData).toMatchObject({ totalOrders: 6, page: 2, lastQuery: expected })
  fireEvent.click(screen.getByText("History back"))
  expect(screen.queryByText("#01234567")).toBeNull()
  await screen.findByText(/Showing 6–6 of 6/)
  expect(screen.getByDisplayValue("Sam")).toBeVisible()
  expect(api.mock.calls.at(-1)?.[0].params).toMatchObject(expected)
  fireEvent.click(screen.getByText("History forward"))
  fireEvent.click(await screen.findByText("All orders"))
  await screen.findByText(/Showing 6–6 of 6/)
  expect(api.mock.calls.at(-1)?.[0].params).toMatchObject(expected)
})

test("late category responses cannot replace newer rows or totals", async () => {
  let finish!: (result: unknown) => void
  const delayed = new Promise(resolve => { finish = resolve })
  const response = (name: string, total: number) => ({ data: {
    categories: [{ _id: name, name, description: "Fixture", isVisible: true, productCount: 2 }],
    globalTotal: 31, totalCategries: total, totalPages: Math.ceil(total / 8),
  } })
  const api = mockApi((method, url, { params }) => {
    if (url !== "/admin/category") return unexpectedRequest(method, url)
    if (params.search === "slow") return delayed
    return params.search ? response("Newest", 3) : response("Original", 31)
  })
  renderApp(<Category />)
  await screen.findByText("Original")
  expect(screen.getByText("31")).toBeVisible()
  const input = screen.getByPlaceholderText("Search categories...")
  fireEvent.change(input, { target: { value: "slow" } })
  await waitFor(() => expect(api.mock.calls.at(-1)?.[0].params.search).toBe("slow"))
  expect(screen.queryByText("Original")).toBeNull()
  expect(screen.queryByText("31")).toBeNull()
  expect(screen.getByRole("status", { name: "Loading categories" })).toBeVisible()
  fireEvent.change(input, { target: { value: "new" } })
  await screen.findByText("Newest")
  expect(api.mock.calls[1][0].signal?.aborted).toBe(true)
  await act(async () => { finish(response("Stale", 10)); await delayed })
  expect(screen.queryByText("Stale")).toBeNull()
  expect(screen.getByText("3 of 31 categories match")).toBeVisible()
})

test("coupon cards use global counts and hide during debounce, empty search can reset", async () => {
  mockApi((method, url, { params }) => {
    if (url !== "/admin/coupon") return unexpectedRequest(method, url)
    const coupon = { _id: "promo", code: "SUMMER", discountType: "percentage", discountValue: 10,
      expiryDate: "2099-01-01", isActive: true, usedCount: 0 }
    return { data: { coupons: params.search ? [] : [coupon], totalCoupons: params.search ? 0 : 14,
      totalPages: params.search ? 0 : 3, summary: { total: 14, active: 11 } } }
  })
  renderApp(<Coupon />)
  await screen.findByText("SUMMER")
  expect(screen.getByText("Active Coupons").parentElement).toHaveTextContent("11")
  fireEvent.change(screen.getByPlaceholderText("Search coupon code..."), { target: { value: "none" } })
  expect(screen.queryByText("SUMMER")).toBeNull()
  expect(screen.queryByText("14")).toBeNull()
  expect(screen.queryByText("No matching results.")).toBeNull()
  await screen.findByText("No matching results.")
  expect(screen.getByText("Total Coupons").parentElement).toHaveTextContent("14")
  expect(screen.getByText("Inactive Coupons").parentElement).toHaveTextContent("3")
  expect(screen.getByText("0 coupons")).toBeVisible()
  fireEvent.click(screen.getByText("Reset filters"))
  expect(await screen.findByText("SUMMER")).toBeVisible()
})

test("a failed return request shows retry without zero counts or an empty queue", async () => {
  let attempts = 0
  mockApi(() => ++attempts === 1 ? new Error("Offline") : { data: [] })
  renderApp(<OrderReturns />)
  expect(await screen.findByRole("alert")).toHaveTextContent("Unable to load records.")
  expect(screen.queryByText("No records available.")).toBeNull()
  expect(screen.queryByText("0")).toBeNull()
  fireEvent.click(screen.getByText("Try again"))
  expect(await screen.findByText("No records available.")).toBeVisible()
})

test("pending payment details use the API's explicit pending scope without setting a list query", async () => {
  mockApi((method, url, { params }) => {
    if (url !== "/admin/orders") return unexpectedRequest(method, url)
    const pending = { ...row, orderStatus: "payment_pending", paymentStatus: "pending" }
    return { data: { orders: params.payment === "pending" ? [pending] : [], stats } }
  })
  const { store } = renderApp(<History />, {
    initialEntries: [`/admin/orders/${row._id}?payment=pending`],
  })
  expect(await screen.findByText("All orders")).toHaveAttribute("href", "/admin/orders?payment=pending")
  expect(store.getState().orderData.lastQuery).toBeNull()
})
