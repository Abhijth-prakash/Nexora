import { screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import Orders from "../../pages/orders/Orders"
import { mockApi, unexpectedRequest } from "../mocks/api"
import { renderApp } from "../render"

test("shows loading and a request error, then displays an empty order history after retry", async () => {
  let attempts = 0
  mockApi((method, url) => {
    if (url === "/auth/user") return { data: { user: { _id: "user", name: "Test Shopper" } } }
    if (url !== "/users/order") return unexpectedRequest(method, url)
    attempts += 1
    return attempts === 1
      ? new Error("Order history unavailable")
      : { data: { orders: [], currentPage: 1, totalPages: 1, totalOrders: 0 } }
  })
  renderApp(<Orders />)
  expect(screen.getByRole("status", { name: "Loading orders" })).toBeVisible()
  expect(await screen.findByText("Order history unavailable")).toBeVisible()
  await userEvent.setup().click(screen.getByRole("button", { name: "Try again" }))
  expect(await screen.findByText("No orders just yet")).toBeVisible()
})

test("debounces searches by displayed reference and restores the unfiltered list when cleared", async () => {
  const api = mockApi((method, url) => {
    if (url === "/auth/user") return { data: { user: { _id: "user", name: "Test Shopper" } } }
    if (url !== "/users/order") return unexpectedRequest(method, url)
    return { data: { orders: [], currentPage: 1, totalPages: 1, totalOrders: 0, limit: 10 } }
  })
  renderApp(<Orders />)
  await screen.findByText("No orders just yet")
  const user = userEvent.setup()
  const input = screen.getByRole("searchbox", { name: "Search by order reference" })
  await user.type(input, "#ABC12345")
  expect(await screen.findByText("No orders found")).toBeVisible()
  await user.clear(input)
  expect(await screen.findByText("No orders just yet")).toBeVisible()
  expect(api.mock.calls.filter(([request]) => request.url === "/users/order")
    .map(([request]) => request.params)).toEqual([
    { page: 1, search: "" }, { page: 1, search: "#ABC12345" }, { page: 1, search: "" },
  ])
})

test.each([["out_for_delivery", "cod", "Collection unconfirmed"], ["delivered", "cod", "Collection unconfirmed"], ["delivered", "paid", "Paid"]])(
  "My Orders shows server payment status for a %s COD order", async (orderStatus, paymentStatus, label) => {
    mockApi((method, url) => {
      if (url === "/auth/user") return { data: { user: { _id: "user" } } }
      if (url === "/users/order") return { data: { orders: [{
        _id: "abc12345", orderStatus, paymentStatus, paymentMethod: "cod", totalAmount: 500,
        orderDate: "2026-12-01", items: [{ name: "Runner", status: "active", quantity: 1 }],
      }], currentPage: 1, totalPages: 1, totalOrders: 1 } }
      return unexpectedRequest(method, url)
    })
    renderApp(<Orders />)
    expect(await screen.findByText(label)).toBeVisible()
    expect(screen.getByText("Cash on delivery")).toBeVisible()
  },
)
