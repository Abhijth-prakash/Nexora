import { fireEvent, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { Route, Routes } from "react-router-dom"
import ProductList from "../../pages/Products/ProductList"
import { mockApi, unexpectedRequest } from "../mocks/api"
import { renderApp } from "../render"

test("loads the URL filters, displays a request error, and retries into an empty state", async () => {
  const category = "111111111111111111111111"
  const subCategory = "222222222222222222222222"
  let attempts = 0
  mockApi((method, url, config) => {
    if (url === "/users/category-tree") return { data: [] }
    if (url === "/users/catalog/facets") return { data: { minPrice: null, maxPrice: null, brands: [] } }
    if (url !== "/users/products") return unexpectedRequest(method, url)
    expect(config.params).toMatchObject({ slug: category, subCategory, page: 2, sort: "high" })
    attempts += 1
    return attempts === 1 ? new Error("Catalog unavailable") : { data: [] }
  })
  renderApp(<Routes>
    <Route path="/category/products/:slug" element={<ProductList />} />
  </Routes>, { initialEntries: [`/category/products/${category}?subCategory=${subCategory}&page=2&sort=high`] })

  expect(screen.getByRole("status", { name: "Loading products" })).toBeVisible()
  expect(await screen.findByRole("alert")).toHaveTextContent("Catalog unavailable")
  await userEvent.setup().click(screen.getByRole("button", { name: "Try again" }))
  expect(await screen.findByRole("heading", { name: "No products found" })).toBeVisible()
  expect(attempts).toBe(2)
})

test("keeps all brand options, supports multiple selections and uses the catalog ceiling without refetching while dragging", async () => {
  const api = mockApi((method, url) => {
    if (url === "/users/category-tree") return { data: [] }
    if (url === "/users/catalog/facets") return { data: { minPrice: 5000, maxPrice: 86999, brands: ["Alpha", "Beta"] } }
    if (url === "/users/products") return { data: [] }
    return unexpectedRequest(method, url)
  })
  renderApp(<Routes><Route path="/products" element={<ProductList />} /></Routes>, { initialEntries: ["/products"] })
  const user = userEvent.setup()
  const alpha = await screen.findByRole("checkbox", { name: "Alpha" })
  const beta = screen.getByRole("checkbox", { name: "Beta" })
  const maximum = screen.getByRole("slider", { name: "Maximum price" })
  expect(maximum).toHaveAttribute("max", "86999")
  const count = api.mock.calls.length
  fireEvent.change(maximum, { target: { value: "60000" } })
  expect(api).toHaveBeenCalledTimes(count)
  await user.click(screen.getByRole("button", { name: "Apply" }))
  await user.click(alpha)
  expect(beta).toBeVisible()
  await user.click(beta)
  expect(alpha).toBeChecked()
  expect(beta).toBeChecked()
  await waitFor(() => expect(api).toHaveBeenCalledWith(expect.objectContaining({
    url: "/users/products", params: expect.objectContaining({ brand: "Alpha,Beta", maxprice: 60000, page: 1 }),
  })))
  expect(api.mock.calls.filter(([request]) => request.url === "/users/catalog/facets")).toHaveLength(1)
  await user.click(screen.getByRole("link", { name: "Clear all" }))
  expect(alpha).not.toBeChecked()
  expect(beta).not.toBeChecked()
  expect(maximum).toHaveValue("86999")
})
