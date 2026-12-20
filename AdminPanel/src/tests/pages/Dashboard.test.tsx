import { fireEvent, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import Dashboard from "../../pages/Dashboard"
import Sales from "../../pages/sales/sales"
import { mockApi, unexpectedRequest } from "../mocks/api"
import { renderApp } from "../render"

const returnRequests = { total: 3, completed: 2 }
const cur = { net: 374.75, gross: 620, discounts: 25, delivery: 5, collected: 600,
  refunds: 225.25, netSales: 369.75, excluded: 0, orders: 4, units: 8, aov: 93.69 }

test("dashboard requests global totals independently of the recent list", async () => {
  const api = mockApi((method, url, config) => {
    if (method !== "get" || url !== "/admin/orders/report" || config.params.view !== "dashboard")
      return unexpectedRequest(method, url)
    return { data: { cur, returnRequests, accounts: { total: 12, verified: 9, banned: 2 },
      products: { total: 14, visible: 13, low: 10, out: 1 }, totalOrders: 11,
      statuses: { confirmed: 11 }, recent: [], alerts: [], issues: [] } }
  })
  renderApp(<Dashboard />)
  expect(await screen.findByText("9 verified · 2 banned")).toBeVisible()
  expect(screen.getByText("13 visible · 10 low stock · 1 out of stock")).toBeVisible()
  expect(screen.getByText("11 to ship · 3 return requests · 2 completed")).toBeVisible()
  expect(screen.getByText("₹374.75")).toBeVisible()
  expect(screen.getByText("No orders yet.")).toBeVisible()
  expect(api).toHaveBeenCalledTimes(1)
})

test("sales uses IST dates, drops filters for all time and clears stale figures on error", async () => {
  const user = userEvent.setup()
  const api = mockApi((method, url, { params }) => {
    if (url !== "/admin/orders/report" || params.view !== "sales") return unexpectedRequest(method, url)
    if (params.start > params.end) return new Error("Invalid date range")
    return { data: { cur, returnRequests, statuses: {}, trend: { unit: "day", buckets: [] }, issues: [] } }
  })
  renderApp(<Sales />)
  expect(await screen.findByText("₹374.75")).toBeVisible()
  expect(screen.getByText("3 return requests filed in this period · 2 completed")).toBeVisible()
  expect(screen.getByText("₹369.75")).toBeVisible()
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date())
  for (const [label, days] of [["30 days", 30], ["7 days", 7], ["Today", 1], ["All time", 0]] as const) {
    await user.click(screen.getByRole("button", { name: label }))
    await screen.findByText("₹374.75")
    const params = api.mock.calls.at(-1)?.[0].params
    expect(params.end).toBe(days ? today : undefined)
    expect(params.start).toBe(days ? new Date(Date.parse(today) - (days - 1) * 86400000).toISOString().slice(0,10) : undefined)
  }
  fireEvent.change(screen.getByLabelText("Start date"), { target: { value: "2025-03-01" } })
  fireEvent.change(screen.getByLabelText("End date"), { target: { value: "2025-02-01" } })
  expect(await screen.findByText("Invalid date range")).toBeVisible()
  expect(screen.queryByText("₹374.75")).toBeNull()
  expect(screen.getByRole("button", { name: "Export" })).toBeDisabled()
})

test("sales exports backend periods with paise intact", async () => {
  const user = userEvent.setup()
  mockApi(() => ({ data: { cur, returnRequests, issues: [], trend: { unit: "day",
    buckets: [{ key: "2025-03-01", revenue: 374.75, orders: 4 }] } } }))
  const click = jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {})
  const create = jest.fn((_blob: Blob) => "blob:test")
  const { createObjectURL, revokeObjectURL } = URL
  try {
    URL.createObjectURL = create
    URL.revokeObjectURL = jest.fn()
    renderApp(<Sales />)
    await screen.findByText("₹369.75")
    await user.click(screen.getByRole("button", { name: "Export" }))
    const reader = new FileReader()
    const contents = new Promise(resolve => { reader.onload = () => resolve(reader.result) })
    reader.readAsText(create.mock.calls[0][0])
    expect(await contents).toContain("2025-03-01,374.75,4")
  } finally {
    click.mockRestore()
    Object.assign(URL, { createObjectURL, revokeObjectURL })
  }
})
