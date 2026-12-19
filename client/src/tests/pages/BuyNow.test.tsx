import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { Route, Routes } from "react-router-dom"
import Product from "../../pages/Products/Product"
import { validateCart } from "../../redux/features/orderSlice"
import { mockApi, unexpectedRequest } from "../mocks/api"
import { renderApp } from "../render"

const productId = "111111111111111111111111"
const variantId = "222222222222222222222222"
const stockUrl = "/users/order/stockvalidation"

function setup({ variant = false, reject = false } = {}) {
  const api = mockApi((method, url) => {
    if (url === "/auth/user") return { data: { user: { _id: "shopper" } } }
    if (url === `/users/wishlist/status/${productId}`) return { data: { isWishlisted: false } }
    if (url === "/users/products/review") return { data: { reviews: [] } }
    if (url === `/users/products/reviews/eligibility/${productId}`) return { data: { canReview: false } }
    if (url === "/users/product") return { data: {
      _id: productId, name: "Runner", brand: "Test", description: "Running shoe",
      price: 400, stock: 5, images: ["/shoe.jpg"], rating: 0, numReviews: 0,
      variants: variant ? [{ _id: variantId, color: "blue", price: 549, stock: 3,
        size: ["M"], images: ["/blue.jpg"] }] : [],
    } }
    if (method === "post" && url === stockUrl) return reject ? new Error("Stock unavailable") : { data: null }
    return unexpectedRequest(method, url)
  })
  const { store } = renderApp(<Routes>
    <Route path="/product/:id" element={<Product />} />
    <Route path="/users/checkout" element={<h1>Checkout</h1>} />
  </Routes>, { initialEntries: [`/product/${productId}`] })
  const bodies = () => api.mock.calls.filter(([req]) => req.url === stockUrl).map(([req]) => JSON.parse(req.data))
  return { store, bodies, user: userEvent.setup() }
}

test("signed-in Buy Now sends only the base selection", async () => {
  const { user, bodies } = setup()
  await user.click(await screen.findByRole("button", { name: "Buy Now" }))
  expect(await screen.findByRole("heading", { name: "Checkout" })).toBeVisible()
  expect(bodies()).toStrictEqual([{ buyNowItem: { productId, variantId: null, size: null, quantity: 1 } }])
})

test("Buy Now requires a size and sends the selected variant and quantity", async () => {
  const { user, bodies, store } = setup({ variant: true })
  await user.click(await screen.findByRole("button", { name: /blue.*549/i }))
  const buy = screen.getByRole("button", { name: "Buy Now" })
  expect(buy).toBeDisabled()
  await user.click(screen.getByRole("button", { name: "M" }))
  await user.click(screen.getByRole("button", { name: "+" }))
  await user.click(buy)
  expect(await screen.findByRole("heading", { name: "Checkout" })).toBeVisible()
  expect(bodies()).toStrictEqual([{ buyNowItem: { productId, variantId, size: "M", quantity: 2 } }])
  expect(store.getState().orderData.buyNowItem).toMatchObject({ name: "Runner", image: "/blue.jpg", price: 549 })
})

test("rejected stock validation keeps the shopper on the product page", async () => {
  const { user, store } = setup({ reject: true })
  await user.click(await screen.findByRole("button", { name: "Buy Now" }))
  await waitFor(() => expect(store.getState().orderData.ordererrors).toBe("Stock unavailable"))
  expect(screen.getByRole("button", { name: "Buy Now" })).toBeVisible()
  expect(store.getState().orderData.buyNowItem).toBeNull()
})

test("normal cart validation posts an empty object", async () => {
  const api = mockApi((method, url) => method === "post" && url === stockUrl
    ? { data: null } : unexpectedRequest(method, url))
  const { store } = renderApp(<></>)
  await store.dispatch(validateCart()).unwrap()
  expect(JSON.parse(api.mock.calls[0][0].data)).toStrictEqual({})
})
