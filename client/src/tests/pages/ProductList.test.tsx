import { screen } from "@testing-library/react"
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
