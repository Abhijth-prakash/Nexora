import { screen } from "@testing-library/react"
import Dashboard from "../../pages/Dashboard"
import { mockApi, unexpectedRequest } from "../mocks/api"
import { renderApp } from "../render"

test("shows the loaded account count and an empty recent-orders view from API data", async () => {
  const api = mockApi((method, url) => {
    if (method !== "get") return unexpectedRequest(method, url)
    switch (url) {
      case "/admin/users/view":
        return { data: { data: { users: [{ _id: "user", name: "Test Shopper", verified: true }], totalUsers: 1, currentPage: 1, totalPages: 5 } } }
      case "/admin/orders":
        return { data: { orders: [], totalOrders: 0, currentPage: 1, totalPages: 1, stats: {} } }
      case "/admin/products":
        return { data: { products: [], totalPages: 1 } }
      default: return unexpectedRequest(method, url)
    }
  })
  renderApp(<Dashboard />)

  expect(screen.getByRole("heading", { name: "Dashboard" })).toBeVisible()
  expect(await screen.findByText("1 verified · 0 banned")).toBeVisible()
  expect(await screen.findByText("No orders yet.")).toBeVisible()
  expect(api).toHaveBeenCalledTimes(3)
})
