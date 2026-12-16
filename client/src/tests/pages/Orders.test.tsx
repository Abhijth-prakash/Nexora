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
