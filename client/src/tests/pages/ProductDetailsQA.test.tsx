import { fireEvent, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { Route, Routes } from "react-router-dom"
import Product from "../../pages/Products/Product"
import { mockApi, unexpectedRequest } from "../mocks/api"
import { renderApp } from "../render"

const id = "111111111111111111111111"
const variant = "222222222222222222222222"

function fixture(withVariant: boolean) {
  mockApi((method, url) => {
    if (url === "/auth/user") return new Error("Guest")
    if (url === "/users/products/review") return { data: { reviews: [] } }
    if (url === "/users/product") return { data: {
      _id: id, name: "Fixture Runner", description: "Fixture description", images: [],
      price: 400, stock: 5, rating: 0, numReviews: 0,
      brand: withVariant ? "Fixture brand" : "", size: withVariant ? ["S"] : [],
      variants: withVariant ? [{ _id: variant, color: "blue", sku: "RUN-BLUE",
        price: 549, stock: 0, size: ["M"], images: ["/blue.jpg"] }] : [],
    } }
    return unexpectedRequest(method, url)
  })
  renderApp(<Routes><Route path="/product/:id" element={<Product />} /></Routes>, { initialEntries: [`/product/${id}`] })
}

test("selecting a colour changes the gallery, sizes, price, specifications and available purchase actions", async () => {
  fixture(true)
  expect(await screen.findByRole("img", { name: "Image unavailable for Fixture Runner" })).toBeVisible()
  await userEvent.setup().click(screen.getByRole("button", { name: /blue.*549/i }))
  expect(screen.getByRole("button", { name: /blue.*549/i })).toHaveAttribute("aria-pressed", "true")
  const gallery = screen.getByRole("img", { name: "Fixture Runner" })
  expect(gallery).toHaveAttribute("src", "/blue.jpg")
  expect(screen.getByRole("button", { name: "M" })).toBeVisible()
  expect(screen.getByText("Out of stock")).toBeVisible()
  expect(screen.getByRole("button", { name: "Add to Bag" })).toBeDisabled()
  const specs = screen.getByRole("heading", { name: "Specifications" }).parentElement!
  expect(within(specs).getByText("RUN-BLUE")).toBeVisible()
  fireEvent.error(gallery)
  expect(screen.getByRole("img", { name: "Image unavailable for Fixture Runner" })).toBeVisible()
})

test("products without options show no variant selector and an empty specifications message when fields are absent", async () => {
  fixture(false)
  expect(await screen.findByText("No specifications added yet.")).toBeVisible()
  expect(screen.queryByRole("button", { name: /default.*400/i })).not.toBeInTheDocument()
})
