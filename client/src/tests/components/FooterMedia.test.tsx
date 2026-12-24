import { fireEvent, screen } from "@testing-library/react"
import Footer from "../../components/Footer"
import ProductImage from "../../components/ProductImage"
import { mockApi, unexpectedRequest } from "../mocks/api"
import { renderApp } from "../render"

test("footer links only to existing pages, including the current catalog categories", async () => {
  mockApi((method, url) => url === "/users/category-tree"
    ? { data: [{ _id: "111111111111111111111111", name: "Electronics", subCategories: [
      { _id: "222222222222222222222222", name: "Accessories" },
    ] }] }
    : unexpectedRequest(method, url))
  renderApp(<Footer />)
  expect(await screen.findByRole("link", { name: "Electronics" })).toHaveAttribute("href", "/category/products/111111111111111111111111")
  expect(screen.getByRole("link", { name: "All Products" })).toHaveAttribute("href", "/products")
  expect(screen.getByRole("link", { name: "Track Order" })).toHaveAttribute("href", "/users/orders")
  expect(screen.getByRole("link", { name: "New Arrivals" })).toHaveAttribute("href", "/products?sort=new")
  expect(screen.getByRole("link", { name: "Accessories" })).toHaveAttribute("href", "/category/products/111111111111111111111111?subCategory=222222222222222222222222")
  expect(screen.getByText("Fashion")).toBeVisible()
  expect(screen.queryByRole("link", { name: "Fashion" })).not.toBeInTheDocument()
  expect(screen.getByRole("textbox", { name: "Email address" })).toBeDisabled()
  expect(screen.getByRole("button", { name: "Subscribe" })).toBeDisabled()
  expect(screen.getByText("Privacy Policy")).toBeVisible()
  expect(screen.queryByRole("link", { name: "Privacy Policy" })).not.toBeInTheDocument()
  expect(screen.getByText(new RegExp(String(new Date().getFullYear())))).toBeVisible()
})

test("footer disclosures toggle independently and retain the links they control", () => {
  mockApi((method, url) => url === "/users/category-tree" ? { data: [] } : unexpectedRequest(method, url))
  renderApp(<Footer />)
  const shop = screen.getByRole("button", { name: "Shop" })
  const help = screen.getByRole("button", { name: "Help & Support" })
  expect(shop).toHaveAttribute("aria-expanded", "false")
  fireEvent.click(shop)
  fireEvent.click(help)
  expect(shop).toHaveAttribute("aria-expanded", "true")
  expect(document.getElementById(shop.getAttribute("aria-controls")!)).toContainElement(
    screen.getByRole("link", { name: "All Products" })
  )
  fireEvent.click(shop)
  expect(shop).toHaveAttribute("aria-expanded", "false")
  expect(help).toHaveAttribute("aria-expanded", "true")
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
