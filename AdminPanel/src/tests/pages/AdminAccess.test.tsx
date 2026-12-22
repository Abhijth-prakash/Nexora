import { act, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { AxiosError } from "axios"
import App from "../../App"
import { getUser } from "../../redux/features/userSlice"
import { mockApi, unexpectedRequest } from "../mocks/api"
import { renderApp } from "../render"

const paths = [
  "/dashboard", "/admin/users/view", "/admin/concerns", "/admin/banners",
  "/admin/category", "/admin/category/one", "/admin/products", "/admin/products/one",
  "/admin/coupon", "/admin/coupon/one", "/admin/orders", "/admin/orders/one",
  "/admin/orders/returns", "/admin/orders/returns/one", "/admin/sales",
]
const session = () => ({ data: { admin: { _id: "admin" }, expiresAt: Date.now() + 60000 } })
const users = { data: { data: { users: [{ _id: "1", name: "Private Customer", email: "private@example.test" }],
  totalUsers: 1, currentPage: 1, totalPages: 1 } } }
const login = "Enter your email address"

test.each(paths)("denies direct navigation to %s before mounting the page", async path => {
  const api = mockApi((method, url) => url === "/admin/session"
    ? new Error("Authentication required") : unexpectedRequest(method, url))
  renderApp(<App />, { initialEntries: [path] })
  expect(screen.getByRole("status", { name: "Checking admin session" })).toBeVisible()
  expect(await screen.findByPlaceholderText(login)).toBeVisible()
  expect(api).toHaveBeenCalledTimes(1)
  expect(api.mock.calls[0][0].withCredentials).toBe(true)
})

test.each([["/", login], ["/forgetpassword", "you@nexora.com"], ["/resetpassword", "Enter new password"]])(
  "%s is public", (path, placeholder) => {
    renderApp(<App />, { initialEntries: [path] })
    expect(screen.getByPlaceholderText(placeholder)).toBeVisible()
  }
)

test.each([401, 403])("a private API %i discards cached customer data", async status => {
  let denied = false
  mockApi((method, url, config) => {
    if (url === "/admin/session") return session()
    if (url !== "/admin/users/view") return unexpectedRequest(method, url)
    if (!denied) return users
    throw new AxiosError("Denied", "ERR_BAD_REQUEST", config, undefined, {
      status, statusText: "Denied", headers: {}, config, data: {},
    })
  })
  const { store } = renderApp(<App />, { initialEntries: ["/admin/users/view"] })
  await screen.findByText("private@example.test")
  denied = true
  await act(async () => { await store.dispatch(getUser({ page: 1, search: "", filter: "" })) })
  expect(await screen.findByPlaceholderText(login)).toBeVisible()
  expect(store.getState().UsersData.user).toEqual([])
  expect(store.getState().AdminData.admin).toBeNull()
})

test.each([true, false])("logout immediately clears private state and ignores late reads (server success: %s)", async success => {
  let finish!: (data: unknown) => void
  const delayed = new Promise(resolve => { finish = resolve })
  let reads = 0
  mockApi((method, url) => {
    if (url === "/admin/session") return session()
    if (url === "/admin/users/view") return ++reads === 1 ? users : delayed
    if (url === "/admin/logout") return success ? { data: null } : new Error("Logout failed")
    return unexpectedRequest(method, url)
  })
  const { store, unmount } = renderApp(<App />, { initialEntries: ["/admin/users/view"] })
  expect(await screen.findByText("private@example.test")).toBeVisible()
  let pending!: Promise<unknown>
  act(() => { pending = store.dispatch(getUser({ page: 1, search: "", filter: "" })) })
  await userEvent.setup().click(screen.getByRole("button", { name: "Logout" }))
  expect(await screen.findByPlaceholderText(login)).toBeVisible()
  expect(store.getState().UsersData.user).toEqual([])
  await act(async () => { finish(users); await pending })
  expect(store.getState().UsersData.user).toEqual([])
  await waitFor(() => expect(store.getState().AdminData.loading).toBe(false))
  expect(store.getState().AdminData.Authenticated).toBe(false)
  unmount()
  mockApi(unexpectedRequest)
  renderApp(<App />, { initialEntries: ["/admin/users/view"] })
  expect(await screen.findByPlaceholderText(login)).toBeVisible()
})

test("when the verified session expires an open admin page loses its private state", async () => {
  jest.useFakeTimers()
  try {
    mockApi((method, url) => {
      if (url === "/admin/session") return session()
      if (url === "/admin/users/view") return users
      return unexpectedRequest(method, url)
    })
    const { store } = renderApp(<App />, { initialEntries: ["/admin/users/view"] })
    await screen.findByText("private@example.test")
    act(() => { jest.advanceTimersByTime(61000) })
    expect(screen.getByPlaceholderText(login)).toBeVisible()
    expect(store.getState().UsersData.user).toEqual([])
  } finally {
    jest.useRealTimers()
  }
})

test("a session change in another tab removes the private page", async () => {
  mockApi((method, url) => {
    if (url === "/admin/session") return session()
    if (url === "/admin/users/view") return users
    return unexpectedRequest(method, url)
  })
  const { store } = renderApp(<App />, { initialEntries: ["/admin/users/view"] })
  await screen.findByText("private@example.test")
  act(() => { window.dispatchEvent(new StorageEvent("storage", { key: "nexora.admin.sessionChanged" })) })
  expect(screen.getByPlaceholderText(login)).toBeVisible()
  expect(store.getState().UsersData.user).toEqual([])
})

test("private navigation keeps the sidebar mounted while the next page loads", async () => {
  let finish!: (data: unknown) => void
  const delayed = new Promise(resolve => { finish = resolve })
  const api = mockApi((method, url) => {
    if (url === "/admin/session") return session()
    if (url === "/admin/users/view") return users
    if (url === "/admin/orders") return delayed
    return unexpectedRequest(method, url)
  })
  renderApp(<App />, { initialEntries: ["/admin/users/view"] })
  await screen.findByText("private@example.test")
  const sidebar = screen.getByRole("complementary")
  await userEvent.setup().click(screen.getByRole("link", { name: "Orders" }))
  await waitFor(() => expect(api.mock.calls.some(([c]) => c.url === "/admin/orders")).toBe(true))
  expect(screen.getByRole("complementary")).toBe(sidebar)
  expect(screen.queryByRole("status", { name: "Checking admin session" })).toBeNull()
  await act(async () => {
    finish({ data: { orders: [], totalOrders: 0, currentPage: 1, totalPages: 1, stats: {} } })
    await delayed
  })
  expect(screen.getByRole("complementary")).toBe(sidebar)
  expect(api.mock.calls.filter(([c]) => c.url === "/admin/session")).toHaveLength(1)
})

test("a rejected page request after navigation clears the verified session", async () => {
  const api = mockApi((method, url, config) => {
    if (url === "/admin/session") return session()
    if (url === "/admin/users/view") return users
    if (url === "/admin/orders") throw new AxiosError("Expired", "ERR_BAD_REQUEST", config, undefined, {
      status: 401, statusText: "Unauthorized", headers: {}, config, data: {},
    })
    return unexpectedRequest(method, url)
  })
  const { store } = renderApp(<App />, { initialEntries: ["/admin/users/view"] })
  await screen.findByText("private@example.test")
  await userEvent.setup().click(screen.getByRole("link", { name: "Orders" }))
  expect(await screen.findByPlaceholderText(login)).toBeVisible()
  expect(api.mock.calls.filter(([c]) => c.url === "/admin/session")).toHaveLength(1)
  expect(store.getState().UsersData.user).toEqual([])
})
