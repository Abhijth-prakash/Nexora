import { fireEvent, screen, waitFor } from "@testing-library/react"
import { Route, Routes } from "react-router-dom"
import CategoryDetails from "../../pages/category/CategoryDetails"
import Products from "../../pages/products/Product"
import Category from "../../pages/category/Category"
import { mockApi, unexpectedRequest } from "../mocks/api"
import { renderApp } from "../render"
import { productSchema, updateproductSchema, variantValidation, couponSchema } from "../../utils/validation"

const category = { _id: "a", name: "Footwear", description: "Outdoor shoes", isVisible: true }
const child = { _id: "b", name: "Boots", isVisible: true }
const product = { _id: "p", name: "Runner", description: "Test shoe", brand: "Brand", stock: 5,
  price: 10.25, category, subCategory: child, images: [], size: [] }

test("details can edit a category outside the first list page", async () => {
  let current = category
  mockApi((method, url, config) => {
    if (url === "/admin/category/a") {
      if (method === "patch") {
        current = { ...current, name: config.data.get("name") }
        return { data: null }
      }
      return { data: { category: current, subCategories: [] } }
    }
    if (url === "/admin/category") return { data: { categories: [], totalPages: 0 } }
    return unexpectedRequest(method, url)
  })
  renderApp(<Routes><Route path="/category/:id" element={<CategoryDetails />} /></Routes>,
    { initialEntries: ["/category/a"] })
  fireEvent.click(await screen.findByText("Edit Category"))
  expect(await screen.findByDisplayValue(category.name)).toBeVisible()
  expect(screen.getByDisplayValue(category.description)).toBeVisible()
  fireEvent.change(screen.getByDisplayValue(category.name), { target: { value: "Walking" } })
  fireEvent.click(screen.getByRole("button", { name: "Update Category" }))
  await waitFor(() => expect(screen.getAllByText("walking").length).toBeGreaterThan(0))
})

test.each([productSchema, updateproductSchema])("prices have cent precision and readable errors", schema => {
  for (const price of [0, 1, 1.2, 10.01, 19.99]) expect(schema.parse({ ...product, price }).price).toBe(price)
  for (const price of [NaN, Infinity, "", -1, 10.001]) {
    const result = schema.safeParse({ ...product, price })
    expect(result.success).toBe(false)
    expect(result.error?.issues[0].message).toMatch(/price/i)
  }
})

test("the listing edits its selected row and refreshes after saving", async () => {
  let row = category
  mockApi((method, url, config) => {
    if (method === "patch" && url === "/admin/category/a") {
      row = { ...row, name: config.data.get("name") }
      return { data: null }
    }
    if (url === "/admin/category") return { data: { categories: [row], totalPages: 1, totalCategries: 1 } }
    return unexpectedRequest(method, url)
  })
  renderApp(<Category />)
  fireEvent.click(await screen.findByText("Edit"))
  fireEvent.change(await screen.findByDisplayValue(category.name), { target: { value: "Sports" } })
  fireEvent.click(screen.getByRole("button", { name: "Update Category" }))
  expect(await screen.findByText("sports")).toBeVisible()
})

test.each([true, false])("product edits preserve or replace a hidden assignment (replace=%s)", async replace => {
  const target = { ...category, _id: "c", name: "Accessories" }
  const hidden = { ...category, isVisible: false }
  const next = { ...child, _id: "d", name: "Bags" }
  let body: FormData | undefined
  mockApi((method, url, config) => {
    if (url === "/admin/category/all") return { data: [hidden, target] }
    if (url === "/admin/category/a") return { data: { category: hidden, subCategories: [child] } }
    if (url === "/admin/category/c") return { data: { category: target, subCategories: [next] } }
    if (url === "/admin/products") return { data: { products: [product], totalPages: 1 } }
    if (url === "admin/products/p") return { data: product }
    if (method === "patch" && url === "/admin/products/p") {
      body = config.data
      return { data: null }
    }
    return unexpectedRequest(method, url)
  })
  renderApp(<Products />)
  fireEvent.click(await screen.findByText("Edit"))
  const price = await screen.findByDisplayValue("10.25")
  expect(price).toBeValid()
  expect(screen.getByLabelText("Category")).toHaveValue("a")
  expect(screen.getByLabelText("Subcategory")).toHaveValue("b")
  expect(screen.getByLabelText("Subcategory")).toBeDisabled()
  fireEvent.change(price, { target: { value: "" } })
  fireEvent.click(screen.getByDisplayValue("Update Product"))
  expect(await screen.findByText("Enter a valid price")).toBeVisible()
  fireEvent.change(price, { target: { value: "11.99" } })
  if (replace) {
    fireEvent.change(screen.getByLabelText("Category"), { target: { value: "c" } })
    expect(screen.getByLabelText("Subcategory")).toHaveValue("")
    await screen.findByRole("option", { name: "Bags" })
    fireEvent.change(screen.getByLabelText("Subcategory"), { target: { value: "d" } })
  }
  fireEvent.click(screen.getByDisplayValue("Update Product"))
  await waitFor(() => expect(body?.get("price")).toBe("11.99"))
  expect(body?.get("category")).toBe(replace ? "c" : null)
  expect(body?.get("subCategory")).toBe(replace ? "d" : null)
  expect(body?.has("images")).toBe(false)
})

test("variant and discount amounts reject invalid values before submission", () => {
  const variant = { color: "Blue", stock: "2", price: "10.25" }
  expect(variantValidation.parse(variant).price).toBe(10.25)
  expect(variantValidation.safeParse({ ...variant, price: "0.001" }).success).toBe(false)
  const coupon = { code: "SALE", discountType: "percentage", expiryDate: new Date(),
    usageLimit: null, perUserLimit: 1 }
  expect(couponSchema.parse({ ...coupon, discountValue: 12.5 }).discountValue).toBe(12.5)
  for (const discountValue of [0, -1, 101, NaN, 1.234]) {
    const result = couponSchema.safeParse({ ...coupon, discountValue })
    expect(result.success).toBe(false)
    expect(result.error?.issues[0].message).toMatch(/discount/i)
  }
})
