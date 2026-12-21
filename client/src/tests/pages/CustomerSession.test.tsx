import EditProfile from "../../pages/Profile/EditProfile"
import { act, fireEvent, render, screen } from "@testing-library/react"
import { AxiosError } from "axios"
import { Provider } from "react-redux"
import { MemoryRouter, Route, Routes, useNavigate } from "react-router-dom"
import { CustomerRoutes } from "../../components/ProtectedRoutes"
import { store, endCustomerSession } from "../../redux/store"
import { useAppSelector } from "../../redux/hooks"
import { Loginuser, logout, UserProfile } from "../../redux/features/userSlice"
import { getWallet } from "../../redux/features/walletSlice"
import { getAddress } from "../../redux/features/addressSlice"
import { getCart, setGuestItems } from "../../redux/features/cartSlice"
import { GenerateOrder } from "../../redux/features/orderSlice"
import { checkReviewEligibility } from "../../redux/features/productSlice"
import { checkoutHistoryState, readCheckoutHistoryState, readAddressDraft, saveAddressDraft } from "../../utils/checkoutAddressDraft"
import { isLogoutPending, readPendingVerification, savePendingVerification, setLogoutPending } from "../../utils/customerSession"
import socket from "../../utils/socket"
import { mockApi, unexpectedRequest } from "../mocks/api"

const customerA = { _id: "customer-a", email: "customer-a@example.test" }
const customerB = { _id: "customer-b", email: "customer-b@example.test" }
const credentials = (email: string) => ({ email, password: "Strong123!" })
const guest = {
  itemId: "guest-line", productId: "guest-product", variantId: "guest-variant", size: "M",
  quantity: 1, name: "Guest item", image: "", price: 10, stock: 5,
}

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(done => { resolve = done })
  return { promise, resolve }
}

function PrivatePage() {
  const email = useAppSelector(state => state.userData.user?.email)
  const wallet = useAppSelector(state => state.walletData.wallet)
  return <div>{email} {JSON.stringify(wallet)}</div>
}

function HistoryControls() {
  const navigate = useNavigate()
  return <>
    <button onClick={() => navigate(-1)}>Back</button>
    <button onClick={() => navigate(1)}>Forward</button>
    <button onClick={() => navigate("/users/wallet")}>Wallet</button>
    <button onClick={() => navigate("/users/orders/previous-order")}>Previous order</button>
  </>
}

function renderRoutes(entries: string[]) {
  return render(<Provider store={store}>
    <MemoryRouter initialEntries={entries}>
      <HistoryControls />
      <Routes>
        <Route path="/" element={<p>Public storefront</p>} />
        <Route path="/auth/login" element={<p>Authentication required</p>} />
        <Route element={<CustomerRoutes />}>
          <Route path="/users/wallet" element={<PrivatePage />} />
          <Route path="/users/orders/:orderId" element={<p>Private order</p>} />
        </Route>
      </Routes>
    </MemoryRouter>
  </Provider>)
}

beforeEach(() => {
  setLogoutPending(false)
  store.dispatch(endCustomerSession(false))
  store.dispatch(setGuestItems([]))
})

test("logout drops private state immediately and Back, Forward and direct navigation cannot render it", async () => {
  const closing = deferred<{ data: null }>()
  mockApi((method, url) => {
    switch (url) {
      case "/auth/login": return { data: { user: customerA } }
      case "/auth/logout": return closing.promise
      case "/users/wallet": return { data: { balance: 431, transactions: [{ reference: "private-transaction" }] } }
      case "/profile/address": return { data: { address: [{ _id: "private-address" }] } }
      case "/users/cart": return { data: { cartItems: [], cartId: "private-cart" } }
      case "/users/order/GenerateOrder": return { data: { summary: {}, orderId: "private-order" } }
      case "/users/products/reviews/eligibility/product": return { data: { canReview: true } }
      default: return unexpectedRequest(method, url)
    }
  })
  await store.dispatch(Loginuser(credentials(customerA.email))).unwrap()
  const disconnect = jest.spyOn(socket, "disconnect")
  store.dispatch(setGuestItems([guest]))
  savePendingVerification(customerA.email)
  const history = checkoutHistoryState({ couponId: "private-coupon" })
  saveAddressDraft("checkout", customerA._id, { addressId: "private-address" })
  await Promise.all([
    store.dispatch(getWallet({})).unwrap(), store.dispatch(getAddress()).unwrap(), store.dispatch(getCart()).unwrap(),
    store.dispatch(GenerateOrder({ addressId: "private-address" })).unwrap(),
    store.dispatch(checkReviewEligibility({ productId: "product", variantId: null })).unwrap(),
  ])
  renderRoutes(["/users/wallet", "/"])
  fireEvent.click(screen.getByRole("button", { name: "Back" }))
  expect(screen.getByText(/private-transaction/)).toBeVisible()
  expect(screen.getByText(/customer-a@example.test/)).toBeVisible()
  let ending!: ReturnType<ReturnType<typeof logout>>
  act(() => { ending = store.dispatch(logout()) })
  expect(screen.queryByText(/private-transaction/)).not.toBeInTheDocument()
  expect(store.getState()).toMatchObject({
    userData: { logged: false, user: null }, walletData: { wallet: null },
    addressData: { address: [] }, cartData: { guestItems: [guest], cartId: null },
    orderData: { orderId: null }, productData: { canReview: false },
  })
  expect(disconnect).toHaveBeenCalled()
  expect(readAddressDraft("checkout", customerA._id)).toBeNull()
  expect(readCheckoutHistoryState(history)).toBeUndefined()
  expect(readPendingVerification()).toBeNull()
  await act(async () => { closing.resolve({ data: null }); await ending })
  expect(await screen.findByText("Authentication required")).toBeVisible()
  for (const name of ["Forward", "Back", "Wallet", "Previous order"]) {
    fireEvent.click(screen.getByRole("button", { name }))
    expect(screen.queryByText(/customer-a@example.test|private-transaction|Private order/)).not.toBeInTheDocument()
  }
  expect(screen.getByText("Authentication required")).toBeVisible()
})

test("late successes and 401s from account A cannot repopulate or log out account B", async () => {
  const oldWallet = deferred<unknown>()
  const oldProfile = deferred<unknown>()
  let rejectOldAddress!: () => void
  let logins = 0
  mockApi((method, url, config) => {
    switch (url) {
      case "/auth/login": return { data: { user: logins++ ? customerB : customerA } }
      case "/auth/logout": return { data: null }
      case "/auth/user": return oldProfile.promise
      case "/users/wallet":
        return logins > 1 ? { data: { balance: 22, transactions: [] } } : oldWallet.promise
      case "/profile/address":
        return new Promise((_resolve, reject) => {
          rejectOldAddress = () => reject(new AxiosError("Expired", "ERR_BAD_REQUEST", config, undefined, {
            config, status: 401, statusText: "Unauthorized", headers: {}, data: {},
          }))
        })
      default: return unexpectedRequest(method, url)
    }
  })
  await store.dispatch(Loginuser(credentials(customerA.email))).unwrap()
  const pending = [store.dispatch(getWallet({})), store.dispatch(UserProfile()), store.dispatch(getAddress())]
  await store.dispatch(logout()).unwrap()
  await store.dispatch(Loginuser(credentials(customerB.email))).unwrap()
  await store.dispatch(getWallet({})).unwrap()
  oldWallet.resolve({ data: { balance: 431 } })
  oldProfile.resolve({ data: { user: customerA } })
  rejectOldAddress()
  await Promise.all(pending)
  expect(store.getState()).toMatchObject({
    userData: { logged: true, user: customerB }, walletData: { wallet: { balance: 22 } },
  })
  renderRoutes(["/users/wallet"])
  expect(screen.getByText(/customer-b@example.test.*22/)).toBeVisible()
  expect(screen.queryByText(/customer-a@example.test|431/)).not.toBeInTheDocument()
})

test("a current-session 401 clears customer state and a failed logout stays signed out", async () => {
  mockApi((method, url, config) => {
    if (url === "/auth/login") return { data: { user: customerA } }
    if (url === "/auth/logout") return new Error("Network unavailable")
    if (url === "/users/wallet") throw new AxiosError("Expired", "ERR_BAD_REQUEST", config, undefined, {
      config, status: 401, statusText: "Unauthorized", headers: {}, data: {},
    })
    return unexpectedRequest(method, url)
  })
  await store.dispatch(Loginuser(credentials(customerA.email))).unwrap()
  await store.dispatch(getWallet({}))
  expect(store.getState().userData).toMatchObject({ logged: false, user: null })
  await store.dispatch(Loginuser(credentials(customerA.email))).unwrap()
  await store.dispatch(logout())
  expect(isLogoutPending()).toBe(true)
  expect((await store.dispatch(UserProfile())).meta).toMatchObject({ condition: true })
  renderRoutes(["/users/wallet"])
  expect(await screen.findByText("Authentication required")).toBeVisible()
})


test.each([{ googleId: "oauth-fixture" }, { googleLinked: true }])(
  "the profile bootstrap accepts a verified cookie session after a full document load %#", async google => {
  const oauthCustomer = { ...customerB, ...google }
  mockApi((method, url) => url === "/auth/user"
    ? { data: { user: oauthCustomer } }
    : unexpectedRequest(method, url))
  store.dispatch(endCustomerSession(true))
  renderRoutes(["/users/wallet"])
  expect(screen.getByRole("status")).toHaveTextContent("Checking your session")
  expect(screen.queryByText(/customer-b@example.test/)).not.toBeInTheDocument()
  await act(async () => { await store.dispatch(UserProfile()).unwrap() })
  expect(screen.getByText(/customer-b@example.test/)).toBeVisible()
  expect(store.getState().userData.google).toBe(true)
})

test("email changes keep the verified address until confirmation and clear the customer session", async () => {
  mockApi((method, url) => {
    if (url === "/auth/login") return { data: { user: { ...customerA, name: "Buyer", hasPassword: true } } }
    if (url === "/auth/email/request") return { data: null }
    if (url === "/auth/email/verify") return { data: { notificationSent: true } }
    return unexpectedRequest(method, url)
  })
  await store.dispatch(Loginuser(credentials(customerA.email)))
  render(<Provider store={store}>
    <MemoryRouter initialEntries={["/profile/editProfile"]}>
      <Routes>
        <Route path="/profile/editProfile" element={<EditProfile />} />
        <Route path="/auth/login" element={<p>Sign in again</p>} />
      </Routes>
    </MemoryRouter>
  </Provider>)
  fireEvent.change(screen.getByLabelText("New email"), { target: { value: customerB.email } })
  fireEvent.change(screen.getByLabelText("Current password"), { target: { value: credentials(customerA.email).password } })
  fireEvent.click(screen.getByText("Send code"))
  const input = await screen.findByLabelText("Verification code")
  expect(screen.getByLabelText("Email address")).toHaveValue(customerA.email)
  expect(screen.getByLabelText("Email address")).toHaveAttribute("readonly")
  fireEvent.change(input, { target: { value: "123456" } })
  fireEvent.click(screen.getByText("Verify email"))
  expect(await screen.findByText("Sign in again")).toBeVisible()
  expect(store.getState().userData.logged).toBe(false)
  expect(store.getState().userData.user).toBeFalsy()
})
