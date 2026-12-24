import * as viewport from "../../utils/useMobile"
import Profile from "../../pages/Profile"
import { UserProfile } from "../../redux/features/userSlice"
import { StrictMode } from "react"
import { act, screen } from "@testing-library/react"
import { Route, Routes } from "react-router-dom"
import { CustomerRoutes } from "../../components/ProtectedRoutes"
import Wallet from "../../pages/wallet/Wallet"
import Wishlist from "../../pages/Wishlist"
import { getOrders } from "../../redux/features/orderSlice"
import { getWishlist } from "../../redux/features/wishlistSlice"
import { renderApp } from "../render"
import { mockApi, unexpectedRequest } from "../mocks/api"

test.each(["/myprofile", "/users/orders", "/users/Wallet", "/users/wishlist", "/profile/address"])(
  "%s reserves the profile layout without mounting private content during restoration", path => {
    renderApp(<Routes>
      <Route element={<CustomerRoutes />}>
        <Route path={path} element={<p>Private account</p>} />
      </Route>
    </Routes>, { initialEntries: [path] })
    const shell = screen.getByRole("status")
    expect(shell).toHaveClass("min-h-screen")
    expect(shell).toHaveAttribute("aria-busy", "true")
    expect(screen.getByText(/checking your session/i)).toHaveClass("sr-only")
    expect(screen.queryByText("Private account")).not.toBeInTheDocument()
  }
)

test("wallet loads once without another profile check or a premature zero balance", async () => {
  const api = mockApi((method, url) => url === "/users/wallet"
    ? { data: { balance: 27, transactions: [], pagination: { page: 1, limit: 8, total: 0 } } }
    : unexpectedRequest(method, url))
  renderApp(<StrictMode><Wallet /></StrictMode>)
  expect(screen.getByRole("status", { name: "Loading wallet transactions" })).toBeVisible()
  expect(screen.queryByText("Available Balance")).not.toBeInTheDocument()
  expect(await screen.findByText("No transactions yet.")).toBeVisible()
  expect(api).toHaveBeenCalledTimes(1)
})

test("a verified empty wishlist remains visible during a background refresh", async () => {
  mockApi((method, url) => url === "/users/wishlist" ? { data: [] } : unexpectedRequest(method, url))
  const { store } = renderApp(<Wishlist />)
  const empty = await screen.findByText("Your wishlist is empty")
  let request!: Promise<unknown>
  act(() => { request = store.dispatch(getWishlist()) })
  expect(empty).toBeVisible()
  expect(screen.queryByRole("status", { name: "Loading products" })).not.toBeInTheDocument()
  await act(async () => { await request })
})

test("only the same order page and search can stay visible during a refetch", async () => {
  mockApi((method, url) => url === "/users/order"
    ? { data: { orders: [], currentPage: 1, totalPages: 1, totalOrders: 0 } }
    : unexpectedRequest(method, url))
  const { store } = renderApp(<div />)
  await store.dispatch(getOrders({ page: 1 }))
  const refresh = store.dispatch(getOrders({ page: 1 }))
  expect(store.getState().orderData.ordersListKey).toBe(JSON.stringify([1, ""]))
  await refresh
  const search = store.dispatch(getOrders({ page: 1, search: "other" }))
  expect(store.getState().orderData.ordersListKey).toBeNull()
  await search
})

test("wallet errors offer retry without showing an empty transaction history", async () => {
  mockApi((method, url) => url === "/users/wallet" ? new Error("Wallet unavailable") : unexpectedRequest(method, url))
  renderApp(<Wallet />)
  expect(await screen.findByRole("alert")).toHaveTextContent("Wallet unavailable")
  expect(screen.getByRole("button", { name: "Try again" })).toBeVisible()
  expect(screen.queryByText("No transactions yet.")).not.toBeInTheDocument()
})

test.each([true, false])("mobile profile waits for verification and respects Google-linked password controls (%s)", async googleLinked => {
  jest.spyOn(viewport, "useMobile").mockReturnValue(true)
  mockApi((method, url) => url === "/auth/user"
    ? { data: { user: { _id: "shopper", name: "Shopper", email: "buyer@example.test", verified: true, googleLinked } } }
    : unexpectedRequest(method, url))
  const { store } = renderApp(<Routes>
    <Route element={<CustomerRoutes />}>
      <Route path="/myprofile" element={<Profile />} />
    </Route>
  </Routes>, { initialEntries: ["/myprofile"] })
  expect(screen.getByRole("status")).toHaveAttribute("aria-busy", "true")
  expect(screen.queryByText("buyer@example.test")).toBeNull()
  await act(async () => { await store.dispatch(UserProfile()) })
  expect(screen.getByText("buyer@example.test")).toBeVisible()
  expect(screen.queryByRole("complementary")).toBeNull()
  expect(screen.getByRole("link", { name: "My Wishlist" })).toHaveAttribute("href", "/users/wishlist")
  expect(Boolean(screen.queryByRole("link", { name: "Change Password" }))).toBe(!googleLinked)
})
