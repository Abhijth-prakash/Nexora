import { act, fireEvent, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { Route, Routes } from "react-router-dom"
import ProfileSidebar from "../../components/layouts/Profilesidebar"
import { CustomerRoutes } from "../../components/ProtectedRoutes"
import WishlistButton from "../../components/WishlistButton"
import Wishlist from "../../pages/Wishlist"
import { Loginuser, logout, UserProfile } from "../../redux/features/userSlice"
import { addToWishlist, getWishlist } from "../../redux/features/wishlistSlice"
import { createStore } from "../../redux/store"
import { mockApi, unexpectedRequest } from "../mocks/api"
import { renderApp } from "../render"

const productId = "111111111111111111111111"
const variantId = "222222222222222222222222"
const path = "/users/wishlist"
const customer = { data: { user: { _id: "customer" } } }
const item = {
  _id: "saved", productId, variantId: null, name: "Runner", brand: "Test", available: true,
  stock: 3, price: 499, image: "/runner.jpg", offers: [], sizes: [],
}

test("guest hearts open login without any private request", async () => {
  renderApp(<Routes>
    <Route path="/" element={<WishlistButton productId={productId} name="Runner" />} />
    <Route path="/auth/login" element={<h1>Sign in</h1>} />
  </Routes>)
  await userEvent.setup().click(screen.getByRole("button", { name: "Add to wishlist for Runner" }))
  expect(await screen.findByText("Sign in")).toBeVisible()
})

test("cards share one list request, lock duplicate clicks and update matching hearts together", async () => {
  const api = mockApi((method, url) => {
    if (url === "/auth/user") return customer
    if (url === path && method === "get") return { data: [] }
    if (url === path && method === "post") return { data: item }
    if (url === path + "/saved" && method === "patch") return { data: { itemId: "saved" } }
    return unexpectedRequest(method, url)
  })
  const { store } = renderApp(<>
    <WishlistButton productId={productId} name="Runner" />
    <WishlistButton productId={productId} name="Same runner" />
    <WishlistButton productId={productId} variantId={variantId} name="Blue" />
  </>)
  await act(async () => { await store.dispatch(UserProfile()) })
  const add = await screen.findByRole("button", { name: "Add to wishlist for Runner" })
  fireEvent.click(add)
  expect(add).toBeDisabled()
  fireEvent.click(add)
  const remove = await screen.findByRole("button", { name: "Remove from wishlist for Same runner" })
  expect(add).toHaveAttribute("aria-pressed", "true")
  expect(screen.getByRole("button", { name: "Add to wishlist for Blue" })).toHaveAttribute("aria-pressed", "false")
  expect(store.getState().wishlistData.items).toEqual([item])
  await userEvent.setup().click(remove)
  await waitFor(() => expect(add).toHaveAttribute("aria-pressed", "false"))
  expect(store.getState().wishlistData.items).toEqual([])
  const requests = api.mock.calls.map(([r]) => r).filter(r => r.url?.startsWith(path))
  expect(requests.map(r => r.method)).toEqual(["get", "post", "patch"])
  expect(JSON.parse(requests[1].data)).toStrictEqual({ productId, variantId: null })
})

test("direct details resolve the selected variant and remove only its item", async () => {
  const api = mockApi((method, url) => {
    if (url === "/auth/user") return customer
    if (url === path + "/status/" + productId) return { data: { isWishlisted: true, itemId: "blue" } }
    if (url === path + "/blue" && method === "patch") return { data: { itemId: "blue" } }
    return unexpectedRequest(method, url)
  })
  const { store } = renderApp(<WishlistButton productId={productId} variantId={variantId} name="Blue" detail />)
  await act(async () => { await store.dispatch(UserProfile()) })
  await userEvent.setup().click(await screen.findByRole("button", { name: "Remove from wishlist for Blue" }))
  expect(await screen.findByRole("button", { name: "Add to wishlist for Blue" })).toBeEnabled()
  expect(api.mock.calls[1][0].params).toEqual({ variantId })
})

test("wishlist displays offers, preserves sized variant links and adds only valid selections to cart", async () => {
  const api = mockApi((method, url) => {
    if (url === "/auth/user") return customer
    if (url === path) return { data: [item, {
      ...item, _id: "blue", name: "Blue Runner", color: "Blue", variantId, sizes: ["M"],
      offers: [{ code: "SAVE", discountType: "percentage", discountValue: 10 }],
    }, { _id: "gone", productId: "gone", available: false }] }
    if (url === "/users/cart") return { data: method === "post" ? null : { items: [], totalItems: 1 } }
    return unexpectedRequest(method, url)
  })
  const { store } = renderApp(<Wishlist />)
  expect(screen.getByRole("status", { name: "Loading products" })).toBeVisible()
  await act(async () => { await store.dispatch(UserProfile()) })
  expect(await screen.findByText(/10% off with SAVE/)).toBeVisible()
  expect(screen.getByText("Est. ₹449.10")).toBeVisible()
  expect(screen.getByText(/no longer available/)).toBeVisible()
  expect(screen.getByRole("link", { name: /choose size/i })).toHaveAttribute("href", `/product/${productId}?variant=${variantId}`)
  await userEvent.setup().click(screen.getByRole("button", { name: "Add to cart" }))
  const cart = api.mock.calls.filter(([r]) => r.url === "/users/cart" && r.method === "post")
  expect(cart).toHaveLength(1)
  expect(JSON.parse(cart[0][0].data)).toStrictEqual({ productId, variantId: null, size: null, quantity: 1 })
})

test("wishlist load failure can be retried into the empty state", async () => {
  let fail = true
  mockApi((method, url) => url === path ? fail ? new Error("Wishlist failed") : { data: [] } : unexpectedRequest(method, url))
  renderApp(<Wishlist />)
  expect(await screen.findByRole("alert")).toHaveTextContent("Wishlist failed")
  fail = false
  await userEvent.setup().click(screen.getByRole("button", { name: "Try again" }))
  expect(await screen.findByText("Your wishlist is empty")).toBeVisible()
})

test("logout drops private selections and a delayed response cannot repopulate another account", async () => {
  const store = createStore()
  let finish!: (value: unknown) => void
  const delayed = new Promise(resolve => { finish = resolve })
  let reads = 0
  mockApi((method, url, config) => {
    if (url === "/auth/login") return { data: { user: { _id: JSON.parse(config.data).email } } }
    if (url === "/auth/logout") return { data: null }
    if (url === path) return ++reads === 1 ? { data: [item] } : delayed
    return unexpectedRequest(method, url)
  })
  await store.dispatch(Loginuser({ email: "a@example.test", password: "Dummy123!" })).unwrap()
  await store.dispatch(getWishlist()).unwrap()
  expect(store.getState().wishlistData.items).toHaveLength(1)
  const pending = store.dispatch(getWishlist())
  const ending = store.dispatch(logout())
  expect(store.getState().wishlistData).toMatchObject({ ids: {}, items: [], loaded: false })
  await ending
  await store.dispatch(Loginuser({ email: "b@example.test", password: "Dummy123!" })).unwrap()
  finish({ data: [item] })
  await pending
  expect(store.getState().wishlistData).toMatchObject({ ids: {}, items: [], loaded: false })
})

test("opening the wishlist during an add cannot replace the saved item with an older list", async () => {
  const store = createStore()
  let resolveAdd!: (value: unknown) => void
  let resolveList!: (value: unknown) => void
  const add = new Promise(resolve => { resolveAdd = resolve })
  const list = new Promise(resolve => { resolveList = resolve })
  let reads = 0
  mockApi((method, url) => {
    if (url === path && method === "post") return add
    if (url === path && method === "get") return ++reads === 1 ? list : { data: [item] }
    return unexpectedRequest(method, url)
  })
  const saving = store.dispatch(addToWishlist({ productId }))
  const opening = store.dispatch(getWishlist())
  resolveAdd({ data: item })
  await saving.unwrap()
  resolveList({ data: [] })
  await opening.unwrap()
  expect(store.getState().wishlistData.items).toEqual([item])
})
test("profile navigation opens the protected wishlist and a fresh session restores saved variants", async () => {
  const user = userEvent.setup()
  const saved = { ...item, variantId, color: "Blue", offers: [
    { code: "LIMIT", discountType: "percentage", discountValue: 20, maxDiscount: 50 },
  ] }
  let removed = false
  const api = mockApi((method, url) => {
    if (url === "/auth/user") return customer
    if (url === path && method === "get") return { data: removed ? [] : [saved] }
    if (url === path + "/saved" && method === "patch") {
      removed = true
      return { data: { itemId: "saved" } }
    }
    if (url === "/users/cart") return { data: method === "post" ? null : { items: [], totalItems: 1 } }
    return unexpectedRequest(method, url)
  })
  async function open(initialRoute: string) {
    const view = renderApp(<Routes>
      <Route element={<CustomerRoutes />}>
        <Route path="/myprofile" element={<ProfileSidebar />} />
        <Route path={path} element={<Wishlist />} />
      </Route>
    </Routes>, { initialEntries: [initialRoute] })
    await act(async () => { await view.store.dispatch(UserProfile()) })
    return view
  }

  const profile = await open("/myprofile")
  expect(screen.queryByText("Payment Methods")).not.toBeInTheDocument()
  expect(screen.getByRole("link", { name: "My Profile" })).toHaveAttribute("aria-current", "page")
  await user.click(screen.getByRole("link", { name: "Wishlist" }))
  expect(await screen.findByText("Blue")).toBeVisible()
  expect(screen.getByRole("link", { name: "Wishlist" })).toHaveAttribute("aria-current", "page")
  expect(screen.getByRole("link", { name: "My Profile" })).not.toHaveAttribute("aria-current")
  expect(screen.getByText("Est. ₹449.00")).toBeVisible()
  profile.unmount()

  const refreshed = await open(path)
  await user.click(await screen.findByRole("button", { name: "Add to cart" }))
  const post = api.mock.calls.find(([r]) => r.url === "/users/cart" && r.method === "post")
  expect(JSON.parse(post![0].data)).toStrictEqual({ productId, variantId, size: null, quantity: 1 })
  await user.click(screen.getByRole("button", { name: "Remove from wishlist for Runner" }))
  expect(await screen.findByRole("link", { name: "Continue Shopping" })).toHaveAttribute("href", "/products")
  expect(refreshed.store.getState().wishlistData.items).toEqual([])
  refreshed.unmount()
  await open(path)
  expect(await screen.findByText("Your wishlist is empty")).toBeVisible()
})

test("sold out selections cannot be added to cart", async () => {
  mockApi((method, url) => url === path ? { data: [{ ...item, stock: 0 }] } : unexpectedRequest(method, url))
  renderApp(<Wishlist />)
  expect(await screen.findByText("Out of stock")).toBeVisible()
  expect(screen.getByRole("button", { name: "Add to cart" })).toBeDisabled()
})
