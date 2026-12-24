import { fireEvent, screen, within } from "@testing-library/react"
import { Route, Routes, useLocation } from "react-router-dom"
import ProductList from "../../pages/Products/ProductList"
import { mockApi, unexpectedRequest } from "../mocks/api"
import { renderApp } from "../render"

jest.mock("../../utils/useMobile", () => ({
  ...jest.requireActual("../../utils/useMobile"),
  useMobile: () => true,
}))

const category = "111111111111111111111111"
const sub = "222222222222222222222222"

function Location() {
  const location = useLocation()
  return <output>{location.pathname}{location.search}</output>
}

test("mobile filters keep drafts on dismissal and apply or clear without dropping search and sort", async () => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  HTMLDialogElement.prototype.close = function () { this.open = false }
  mockApi((method, url) => {
    if (url === "/users/products") return { data: [] }
    if (url === "/users/catalog/facets") return { data: { minPrice: 0, maxPrice: 5000, brands: ["Nexora"] } }
    if (url === "/users/category-tree") return { data: [
      { _id: category, name: "Clothing", subCategories: [{ _id: sub, name: "Jackets" }] },
    ] }
    return unexpectedRequest(method, url)
  })
  const start = "/products?q=blue&sort=new&page=2"
  renderApp(<><Location /><Routes>
    <Route path="/products" element={<ProductList />} />
    <Route path="/category/products/:slug" element={<ProductList />} />
  </Routes></>, { initialEntries: [start] })

  const open = () => fireEvent.click(screen.getByRole("button", { name: /^Filter/ }))
  const apply = () => fireEvent.click(screen.getByRole("button", { name: "Apply Filters" }))
  expect(screen.queryByRole("complementary")).toBeNull()
  open()
  expect(document.documentElement.style.overflow).toBe("hidden")
  fireEvent.click(await screen.findByText("Clothing"))
  fireEvent.click(await screen.findByText("Jackets"))
  fireEvent.click(await screen.findByRole("checkbox", { name: "Nexora" }))
  fireEvent.change(screen.getByLabelText("Minimum price"), { target: { value: "100" } })
  fireEvent.click(screen.getByLabelText("Close filters"))
  expect(document.documentElement.style.overflow).toBe("")
  expect(screen.getByText(start)).toBeVisible()
  open()
  expect(screen.getByRole("checkbox")).toBeChecked()
  expect(screen.getByLabelText("Minimum price")).toHaveValue("100")
  apply()
  expect(screen.queryByRole("dialog")).toBeNull()
  expect(screen.getByText(`/category/products/${category}?q=blue&sort=new&subCategory=${sub}&brand=Nexora&minprice=100`)).toBeVisible()
  open()
  fireEvent.click(within(screen.getByRole("dialog")).getByText("Clear All"))
  apply()
  expect(screen.getByText("/products?q=blue&sort=new")).toBeVisible()
  await screen.findByText("No products found")
})
