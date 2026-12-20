import Order from "../../pages/order/Order"
import { Link, Route, Routes } from "react-router-dom"
import { screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import Orders from "../../pages/order/Orders"
import { mockApi, unexpectedRequest } from "../mocks/api"
import { renderApp } from "../render"

function setup(orderStatus: string, allowedNextStatuses: string[]) {
  let order = {
    _id: "abc12345", paymentMethod: "cod", paymentStatus: "cod", orderStatus, allowedNextStatuses,
    items: [], orderDate: "2026-12-01", totalAmount: 500,
  }
  const api = mockApi((method, url, config) => {
    if (method === "get" && url === "/admin/orders") return { data: {
      orders: [order], currentPage: 1, totalPages: 1, totalOrders: 1, stats: {},
    } }
    if (method === "patch" && url === "/admin/orders/abc12345/status") {
      expect(JSON.parse(config.data)).toEqual({ status: "delivered" })
      order = { ...order, paymentStatus: "paid", orderStatus: "delivered", allowedNextStatuses: [] }
      return { data: null }
    }
    return unexpectedRequest(method, url)
  })
  renderApp(<Orders />)
  return api
}

test.each([
  ["confirmed", ["shipped", "cancelled"]],
  ["shipped", ["out_for_delivery"]],
  ["out_for_delivery", ["delivered"]],
] as const)("shows only server-approved transitions for %s", async (current, next) => {
  setup(current, [...next])
  const select = await screen.findByRole("combobox", { name: "Status for order ABC12345" })
  const options = within(select).getAllByRole("option") as HTMLOptionElement[]
  expect(options.filter(option => !option.disabled).map(option => option.value)).toEqual(next)
})

test.each(["payment_pending", "delivered", "cancelled", "return_requested", "returned"])(
  "%s has no editable status", async status => {
    setup(status, [])
    await screen.findByText("#ABC12345")
    expect(screen.queryByRole("combobox", { name: /Status for order/ })).toBeNull()
  }
)

test("COD delivery requires collection confirmation and reloads the saved payment badge", async () => {
  const confirm = jest.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true)
  const api = setup("out_for_delivery", ["delivered"])
  const user = userEvent.setup()
  const select = await screen.findByRole("combobox", { name: "Status for order ABC12345" })
  await user.selectOptions(select, "delivered")
  expect(confirm).toHaveBeenCalledWith(expect.stringMatching(/receipt of the cash payment/))
  expect(api).toHaveBeenCalledTimes(1)
  await user.selectOptions(select, "delivered")
  expect(await screen.findByText("Paid", { selector: "span" })).toBeVisible()
  expect(api.mock.calls.map(([request]) => request.method)).toEqual(["get", "patch", "get"])
})

test("delivery alone cannot turn historical COD into a paid badge", async () => {
  setup("delivered", [])
  expect(await screen.findByText("Collection unconfirmed")).toBeVisible()
  expect(screen.getByText("Cash on delivery")).toBeVisible()
  expect(screen.queryByText("Paid", { selector: "span" })).toBeNull()
})

test("reopening the same order list refreshes a collection confirmed elsewhere", async () => {
  const user = userEvent.setup()
  let paid = false
  mockApi((method, url) => {
    if (url !== "/admin/orders") return unexpectedRequest(method, url)
    return { data: { orders: [{ _id: "abc12345", items: [], paymentMethod: "cod", orderStatus: "delivered",
      paymentStatus: paid ? "paid" : "cod", orderDate: "2026-12-01", totalAmount: 500 }],
      currentPage: 1, totalPages: 1, totalOrders: 1, stats: {} } }
  })
  renderApp(<Routes>
    <Route path="/" element={<><Orders /><Link to="/away">Leave</Link></>} />
    <Route path="/away" element={<Link to="/">Reopen</Link>} />
  </Routes>)
  await screen.findByText("Collection unconfirmed")
  expect(screen.getByRole("link", { name: "Confirm COD collection" })).toBeVisible()
  await user.click(screen.getByText("Leave"))
  paid = true
  await user.click(screen.getByText("Reopen"))
  expect(await screen.findByText("Paid", { selector: "span" })).toBeVisible()
})

test("historical COD requires confirmation and reloads the persisted payment badge", async () => {
  let paid = false
  const confirm = jest.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true)
  mockApi((method, url, config) => {
    if (method === "get" && url === "/admin/orders") return { data: { orders: [{
      _id: "historic", items: [], orderStatus: "delivered", paymentMethod: "cod",
      paymentStatus: paid ? "paid" : "cod", totalAmount: 500, orderDate: "2026-10-01",
    }] } }
    if (method === "patch" && url === "/admin/orders/historic/cod-collection") {
      expect(JSON.parse(config.data)).toEqual({ collected: true })
      paid = true
      return { data: null }
    }
    return unexpectedRequest(method, url)
  })
  try {
    const user = userEvent.setup()
    renderApp(<Routes><Route path="/orders/:id" element={<Order />} /></Routes>,
      { initialEntries: ["/orders/historic"] })
    const button = await screen.findByRole("button", { name: "Confirm COD collection" })
    await user.click(button)
    expect(paid).toBe(false)
    await user.click(button)
    expect(await screen.findByText("Paid")).toBeVisible()
    expect(screen.queryByRole("button", { name: "Confirm COD collection" })).toBeNull()
  } finally {
    confirm.mockRestore()
  }
})
