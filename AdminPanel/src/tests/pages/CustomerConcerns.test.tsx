import { fireEvent, screen, waitFor, within } from "@testing-library/react"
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
  expect(within(modal).getByRole("button", { name: "Reply" })).toBeEnabled()
  await user.selectOptions(within(modal).getByLabelText("Current status"), "resolved")
  await user.click(within(modal).getByRole("button", { name: "Save status" }))
  await waitFor(() => expect(within(modal).getByRole("button", { name: "Save status" })).toBeDisabled())
  expect(api.mock.calls.filter(([request]) => request.url?.endsWith("/read"))).toHaveLength(1)
  expect(api.mock.calls.filter(([request]) => request.url?.endsWith("/status"))).toHaveLength(1)
  await user.click(within(modal).getByRole("button", { name: /^Close$/ }))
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
  expect(await screen.findByText("No matching results.")).toBeVisible()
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
  expect(await screen.findByText("No records available.")).toBeVisible()
})

test("validates a reply, disables duplicate sends, and returns to details after acceptance", async () => {
  let finish!: (value: unknown) => void
  const response = new Promise(resolve => { finish = resolve })
  const record = { ...original, isRead: true }
  const message = "We located your order."
  const api = mockApi((method, url, config) => {
    if (url === "/admin/concerns") return { data: { concerns: [record], page: 1, totalPages: 1, summary } }
    if (method === "get" && url.endsWith("/test-id")) return { data: record }
    if (method === "post" && url.endsWith("/test-id/reply")) {
      expect(JSON.parse(config.data)).toEqual({
        email: record.email, subject: "Order update", message,
      })
      return response
    }
    return unexpectedRequest(method, url)
  })
  const user = userEvent.setup()
  renderApp(<CustomerConcerns />)
  await user.click(await screen.findByRole("button", { name: "View concern from Test Customer" }))
  await user.click(await screen.findByRole("button", { name: "Reply" }))
  const modal = screen.getByRole("dialog", { name: "Reply to concern" })
  expect(screen.getAllByRole("dialog")).toHaveLength(1)
  expect(within(modal).getByLabelText("To")).toHaveValue(record.email)
  expect(within(modal).getByLabelText("To")).toHaveAttribute("readonly")
  const subject = within(modal).getByLabelText("Subject")
  expect(subject).toHaveValue("Nexora Support – Order Related")
  expect(within(modal).getByText(record.message)).toBeVisible()

  await user.click(within(modal).getByRole("button", { name: "Send Reply" }))
  expect(await within(modal).findByText("Enter at least 10 characters")).toBeVisible()
  await user.clear(subject)
  await user.type(subject, "Order update")
  await user.type(within(modal).getByLabelText("Reply message"), message)
  expect(within(modal).getByText(`${message.length} / 3000 characters`)).toBeVisible()
  await user.click(within(modal).getByRole("button", { name: "Send Reply" }))
  const busy = await within(modal).findByRole("button", { name: "Sending…" })
  expect(busy).toBeDisabled()
  expect(within(modal).getByRole("button", { name: "Cancel" })).toBeDisabled()
  fireEvent(modal, new Event("cancel", { cancelable: true }))
  expect(modal).toHaveAttribute("open")
  await user.click(busy)
  expect(api.mock.calls.filter(([request]) => request.method === "post")).toHaveLength(1)
  finish({ data: null })
  expect(await screen.findByRole("dialog", { name: "Concern details" })).toBe(modal)
  expect(within(modal).getByLabelText("Current status")).toHaveValue("pending")
  await user.click(within(modal).getByRole("button", { name: "Reply" }))
  expect(within(modal).getByLabelText("Reply message")).toHaveValue("")
})

test("preserves a rejected reply for retry and cancels back to the same dialog", async () => {
  const record = { ...original, isRead: true }
  const api = mockApi((method, url) => {
    if (url === "/admin/concerns") return { data: { concerns: [record], page: 1, totalPages: 1, summary } }
    if (method === "get" && url.endsWith("/test-id")) return { data: record }
    if (method === "post" && url.endsWith("/test-id/reply")) return new Error("Reply rejected")
    return unexpectedRequest(method, url)
  })
  const user = userEvent.setup()
  renderApp(<CustomerConcerns />)
  await user.click(await screen.findByRole("button", { name: "View concern from Test Customer" }))
  await user.click(await screen.findByRole("button", { name: "Reply" }))
  const modal = screen.getByRole("dialog", { name: "Reply to concern" })
  const message = within(modal).getByLabelText("Reply message")
  await user.type(message, "We can help with this order.")
  await user.click(within(modal).getByRole("button", { name: "Send Reply" }))
  expect(await within(modal).findByRole("alert")).toHaveTextContent("Reply rejected")
  expect(message).toHaveValue("We can help with this order.")
  expect(within(modal).getByRole("button", { name: "Send Reply" })).toBeEnabled()
  await user.click(within(modal).getByRole("button", { name: "Cancel" }))
  expect(screen.getByRole("dialog", { name: "Concern details" })).toBe(modal)
  expect(api.mock.calls.filter(([request]) => request.method === "post")).toHaveLength(1)
})
