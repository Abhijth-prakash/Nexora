import { StrictMode } from "react"
import { act, fireEvent, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { Route, Routes } from "react-router-dom"
import HomeCoupons from "../../components/HomeCoupons"
import { UserProfile, logout } from "../../redux/features/userSlice"
import { mockApi, unexpectedRequest } from "../mocks/api"
import { renderApp } from "../render"

const endpoint = "/users/coupons/promotions"
const offer = {
  code: "SEASON20", discountType: "percentage", discountValue: 20, minOrderAmount: 999,
  maxDiscount: 200, categoryRestricted: true, description: "Seasonal savings",
}
const mockOffers = (data: unknown) => mockApi((method, url) =>
  method === "get" && url === endpoint ? data : unexpectedRequest(method, url))

test("loads promotions once in Strict Mode and renders real discount terms and the Shop link", async () => {
  let finish!: (value: unknown) => void
  const deferred = new Promise(resolve => { finish = resolve })
  const api = mockOffers(deferred)
  const user = userEvent.setup()
  renderApp(<StrictMode><Routes>
    <Route path="/" element={<HomeCoupons />} />
    <Route path="/products" element={<h1>Store catalog</h1>} />
  </Routes></StrictMode>)

  expect(screen.getByRole("status", { name: "Loading promotional offers" })).toBeVisible()
  await act(async () => {
    finish({ data: [offer, { ...offer, code: "FIXED", discountType: "fixed", discountValue: 150 }] })
  })
  expect(await screen.findByRole("heading", { name: "20% off" })).toBeVisible()
  expect(screen.getByRole("heading", { name: "₹150.00 off" })).toBeVisible()
  expect(screen.getByText("SEASON20")).toBeVisible()
  expect(screen.getByText(/Minimum order ₹999.00.*Save up to ₹200.00.*Selected categories/)).toBeVisible()
  expect(screen.queryByRole("timer")).not.toBeInTheDocument()
  await user.click(screen.getAllByRole("link", { name: "Shop Now" })[0])
  expect(await screen.findByRole("heading", { name: "Store catalog" })).toBeVisible()
  expect(api).toHaveBeenCalledTimes(1)
})

test("copies the code and resets the button after two seconds", async () => {
  jest.useFakeTimers()
  try {
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime })
    const write = jest.spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined)
    mockOffers({ data: [offer] })
    renderApp(<HomeCoupons />)
    const copy = await screen.findByRole("button", { name: "Copy Code" })
    await act(async () => { await user.click(copy) })
    expect(write).toHaveBeenCalledWith(offer.code)
    expect(screen.getByRole("button", { name: "Copied!" })).toBeDisabled()
    act(() => { jest.advanceTimersByTime(1999) })
    expect(screen.getByRole("button", { name: "Copied!" })).toBeInTheDocument()
    act(() => { jest.advanceTimersByTime(1) })
    expect(screen.getByRole("button", { name: "Copy Code" })).toBeEnabled()
  } finally {
    jest.useRealTimers()
  }
})

test("keeps the code visible when clipboard permissions are denied", async () => {
  const user = userEvent.setup()
  const write = jest.spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("Permission denied"))
  mockOffers({ data: [offer] })
  renderApp(<HomeCoupons />)
  await user.click(await screen.findByRole("button", { name: "Copy Code" }))
  expect(write).toHaveBeenCalledWith(offer.code)
  expect(screen.getByRole("button", { name: "Copy Code" })).toBeEnabled()
  expect(screen.getByText(offer.code)).toBeVisible()
})

test("excludes expired offers, counts down each second, and removes the last card without refetching", async () => {
  jest.useFakeTimers()
  try {
    const now = Date.now()
    const api = mockOffers({ data: [
      { ...offer, code: "EXPIRED", expiryDate: new Date(now - 1000).toISOString() },
      { ...offer, expiryDate: new Date(now + 2000).toISOString() },
    ] })
    renderApp(<HomeCoupons />)
    await act(async () => {})
    expect(screen.queryByText("EXPIRED")).not.toBeInTheDocument()
    expect(screen.getByRole("timer")).toHaveTextContent("00 : 00 : 00 : 02")
    act(() => { jest.advanceTimersByTime(1000) })
    expect(screen.getByRole("timer")).toHaveTextContent("00 : 00 : 00 : 01")
    act(() => { jest.advanceTimersByTime(1000) })
    expect(screen.queryByRole("region", { name: "Exclusive Offers" })).not.toBeInTheDocument()
    expect(api).toHaveBeenCalledTimes(1)
  } finally {
    jest.useRealTimers()
  }
})

test.each([{ data: [] }, new Error("Fixture unavailable")])(
  "hides the entire promotion section when empty or unavailable", async response => {
    mockOffers(response)
    renderApp(<><h1>Storefront</h1><HomeCoupons /></>)
    await waitFor(() => expect(screen.queryByRole("region", { name: "Exclusive Offers" })).not.toBeInTheDocument())
    expect(screen.getByRole("heading", { name: "Storefront" })).toBeVisible()
  },
)

test("keeps redeemed offers visible and clears personal status on logout", async () => {
  mockApi((method, url) => {
    if (url === "/auth/user") return { data: { user: { _id: "customer" } } }
    if (url === endpoint) return { data: [{ ...offer, alreadyRedeemed: true }] }
    return unexpectedRequest(method, url)
  })
  const { store } = renderApp(<HomeCoupons />)
  await act(async () => { await store.dispatch(UserProfile()) })
  expect(await screen.findByText("Already redeemed")).toBeVisible()
  expect(screen.getByText(offer.code)).toBeVisible()
  await act(async () => { store.dispatch(logout.fulfilled(null, "logout")) })
  expect(await screen.findByText(offer.code)).toBeVisible()
  expect(screen.queryByText("Already redeemed")).not.toBeInTheDocument()
})

test("refreshes admin promotion changes on return even after an empty response", async () => {
  let promoted = true
  mockApi(() => ({ data: promoted ? [offer] : [] }))
  renderApp(<HomeCoupons />)
  expect(await screen.findByText(offer.code)).toBeVisible()
  promoted = false
  fireEvent.focus(window)
  await waitFor(() => expect(screen.queryByText(offer.code)).not.toBeInTheDocument())
  promoted = true
  fireEvent.focus(window)
  expect(await screen.findByText(offer.code)).toBeVisible()
})
