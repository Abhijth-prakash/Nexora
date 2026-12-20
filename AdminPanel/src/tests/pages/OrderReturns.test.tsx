import { screen } from "@testing-library/react"
import OrderReturns from "../../pages/order/OrderReturns"
import { mockApi, unexpectedRequest } from "../mocks/api"
import { renderApp } from "../render"

test("shows an empty return queue when the API has no requests", async () => {
  const api = mockApi((method, url) => {
    if (method !== "get" || url !== "/admin/returns") return unexpectedRequest(method, url)
    return { data: [] }
  })
  renderApp(<OrderReturns />)
  expect(await screen.findByText("No records available.")).toBeVisible()
  expect(api).toHaveBeenCalledTimes(1)
})

test("shows populated and raw order references and separates completed returns from all requests", async () => {
  const rows = [
    { order: { _id: "001234abcd" }, status: "received" },
    { order: "001234efab", status: "refunded" },
    { order: null, status: "rejected" },
  ]
  mockApi(() => ({ data: rows.map((row, i) => ({ ...row, _id: "return" + i, reason: "other", createdAt: "2025-03-01" })) }))
  renderApp(<OrderReturns />)
  expect(await screen.findByText("#1234ABCD")).toBeVisible()
  expect(screen.getByText("#1234EFAB")).toBeVisible()
  expect(screen.getByText("Order reference unavailable")).toBeVisible()
  expect(screen.getByText("Total return requests").parentElement).toHaveTextContent("3")
  expect(screen.getByText("Completed Returns").parentElement).toHaveTextContent("2")
})
