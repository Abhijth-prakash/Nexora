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
  expect(await screen.findByText("No return requests found")).toBeVisible()
  expect(api).toHaveBeenCalledTimes(1)
})
