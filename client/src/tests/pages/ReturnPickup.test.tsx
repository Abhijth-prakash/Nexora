import { screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { Route, Routes } from "react-router-dom"
import Returns from "../../pages/orders/Returns"
import ReturnDetails from "../../pages/orders/ReturnDetails"
import { mockApi, unexpectedRequest } from "../mocks/api"
import { renderApp } from "../render"

beforeEach(() => {
  mockApi((method, url) => {
    if (url === "/auth/user") return { data: { user: { _id: "customer" } } }
    if (url === "/users/order/return") return { data: [
      { _id: "scheduled", status: "pickup_scheduled", reason: "other", createdAt: "2026-01-01" },
    ] }
    return unexpectedRequest(method, url)
  })
})

test("scheduled pickup remains in the in-progress list", async () => {
  renderApp(<Returns />)
  await userEvent.setup().click(await screen.findByRole("button", { name: /In progress/i }))
  expect(await screen.findByText("Pickup scheduled")).toBeVisible()
})

test("return details distinguish scheduled pickup from completed pickup", async () => {
  renderApp(<Routes><Route path="/returns/:id" element={<ReturnDetails />} /></Routes>,
    { initialEntries: ["/returns/scheduled"] })
  expect(await screen.findByText("Your return pickup has been scheduled.")).toBeVisible()
})
