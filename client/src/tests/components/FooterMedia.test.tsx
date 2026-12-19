import { fireEvent, screen } from "@testing-library/react"
import Footer from "../../components/Footer"
import ProductImage from "../../components/ProductImage"
import { mockApi, unexpectedRequest } from "../mocks/api"
import { renderApp } from "../render"

test("footer links only to existing pages, including the current catalog categories", async () => {
  mockApi((method, url) => url === "/users/category-tree"
    ? { data: [{ _id: "111111111111111111111111", name: "Electronics", subCategories: [] }] }
    : unexpectedRequest(method, url))
  renderApp(<Footer />)
  expect(await screen.findByRole("link", { name: "Electronics" })).toHaveAttribute("href", "/category/products/111111111111111111111111")
  expect(screen.getByRole("link", { name: "All Products" })).toHaveAttribute("href", "/products")
  expect(screen.getByRole("link", { name: "Track Order" })).toHaveAttribute("href", "/users/orders")
  expect(screen.queryByText("Newsletter")).not.toBeInTheDocument()
  expect(screen.queryByRole("link", { name: "Privacy Policy" })).not.toBeInTheDocument()
  expect(screen.getByText(new RegExp(String(new Date().getFullYear())))).toBeVisible()
})

test("image fallback handles missing and failed sources and recovers for another variant", () => {
  const view = renderApp(<ProductImage alt="Runner" />)
  expect(screen.getByRole("img", { name: "Image unavailable for Runner" })).toBeVisible()
  view.rerender(<ProductImage src="/broken.jpg" alt="Runner" />)
  fireEvent.error(screen.getByRole("img", { name: "Runner" }))
  expect(screen.getByRole("img", { name: "Image unavailable for Runner" })).toBeVisible()
  view.rerender(<ProductImage src="/variant.jpg" alt="Runner" />)
  expect(screen.getByRole("img", { name: "Runner" })).toHaveAttribute("src", "/variant.jpg")
})
