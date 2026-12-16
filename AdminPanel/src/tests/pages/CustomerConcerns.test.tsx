import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import CustomerConcerns from "../../pages/concerns/CustomerConcerns"
import { mockApi, unexpectedRequest } from "../mocks/api"
import { renderApp } from "../render"

const original = {
  _id: "test-id", username: "Test Customer", email: "shopper@example.test", concernType: "Order Related",
  message: "Please check my order. <script>alert(1)</script>", preview: "Please check my order.",
  status: "pending", isRead: false, createdAt: "2026-01-01T10:00:00Z",
}
const summary = { total: 15, unread: 4, pending: 8, resolved: 5 }

test("opens concern details, marks the concern read and saves the selected status", async () => {
  let concern = original
  const api = mockApi((method, url, config) => {
    if (method === "get" && url === "/admin/concerns") {
      return { data: { concerns: [concern], page: 1, totalPages: 2, summary: { ...summary, unread: concern.isRead ? 3 : 4 } } }
    }
    if (method === "get" && url.endsWith("/test-id")) return { data: concern }
    if (method === "patch" && url.endsWith("/test-id/read")) {
      concern = { ...concern, isRead: true }
      return { data: concern }
    }
    if (method === "patch" && url.endsWith("/test-id/status")) {
      expect(JSON.parse(config.data)).toEqual({ status: "resolved" })
      concern = { ...concern, status: "resolved" }
      return { data: concern }
    }
    return unexpectedRequest(method, url)
  })
  renderApp(<CustomerConcerns />)
  expect(screen.getByRole("heading", { name: "Customer Concerns" })).toBeVisible()
  expect(screen.getByRole("table").querySelector("tbody")).toHaveAttribute("aria-busy", "true")
  const user = userEvent.setup()
  await user.click(await screen.findByRole("button", { name: "View concern from Test Customer" }))
  const modal = await screen.findByRole("dialog", { name: "Concern details" })
  expect(await within(modal).findByText(original.message)).toBeVisible()
  expect(modal.querySelector("script")).toBeNull()
  expect(within(modal).getByRole("link", { name: "Reply via Email" })).toHaveAttribute("href", expect.stringContaining("mailto:shopper@example.test"))
  await user.selectOptions(within(modal).getByLabelText("Current status"), "resolved")
  await user.click(within(modal).getByRole("button", { name: "Save status" }))
  await waitFor(() => expect(within(modal).getByRole("button", { name: "Save status" })).toBeDisabled())
  expect(api.mock.calls.filter(([request]) => request.url?.endsWith("/read"))).toHaveLength(1)
  expect(api.mock.calls.filter(([request]) => request.url?.endsWith("/status"))).toHaveLength(1)
  await user.click(within(modal).getByRole("button", { name: "Close" }))
  expect(await screen.findByRole("cell", { name: "Resolved" })).toBeVisible()
  expect(screen.queryByText("Unread", { selector: "td span" })).not.toBeInTheDocument()
})

test("requests server pages, debounces search, applies filters and renders an empty state", async () => {
  const api = mockApi((method, url, config) => {
    if (method !== "get" || url !== "/admin/concerns") return unexpectedRequest(method, url)
    const { page, search } = config.params
    return { data: {
      page, summary, totalPages: search ? 1 : 2,
      concerns: search ? [] : [{ ...original, username: page === 1 ? "First customer" : "Second customer" }],
    } }
  })
  const user = userEvent.setup()
  renderApp(<CustomerConcerns />)
  expect(await screen.findByText("First customer")).toBeVisible()
  await user.click(screen.getByRole("button", { name: "Next" }))
  expect(await screen.findByText("Second customer")).toBeVisible()
  await user.selectOptions(screen.getByLabelText("Read state"), "unread")
  expect(await screen.findByText("First customer")).toBeVisible()
  await user.type(screen.getByLabelText("Search concerns"), "order")
  expect(await screen.findByText("No concerns found.")).toBeVisible()
  expect(api.mock.calls.at(-1)?.[0].params).toMatchObject({ page: 1, search: "order", read: "unread" })
  expect(api.mock.calls.filter(([request]) => request.params.search)).toHaveLength(1)
})

test("displays a list failure and recovers on retry", async () => {
  let attempts = 0
  mockApi((method, url) => {
    if (method !== "get" || url !== "/admin/concerns") return unexpectedRequest(method, url)
    return ++attempts === 1 ? new Error("Concerns temporarily unavailable")
      : { data: { page: 1, totalPages: 1, summary, concerns: [] } }
  })
  renderApp(<CustomerConcerns />)
  expect(await screen.findByRole("alert")).toHaveTextContent("Concerns temporarily unavailable")
  await userEvent.setup().click(screen.getByRole("button", { name: "Try again" }))
  expect(await screen.findByText("No concerns found.")).toBeVisible()
})
