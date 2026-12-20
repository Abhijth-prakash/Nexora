import { Route, Routes } from "react-router-dom"
import Order from "../../pages/order/Order"
import ReturnDetails from "../../pages/order/RetunDetails"
import { act, fireEvent, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import ViewUsers from "../../pages/users/ViewUsers"
import Products from "../../pages/products/Product"
import Coupons from "../../pages/coupon/Coupon"
import { mockApi, unexpectedRequest } from "../mocks/api"
import { renderApp } from "../render"
import { getProducts, addpage } from "../../redux/features/ProductSlice"
import { addPage } from "../../redux/features/userSlice"

const shopper = { _id: "one", name: "Sample Buyer", email: "mail@example.org", verified: true, banned: false }
test("name or email search resets pagination and shows the selected user", async () => {
  const user = userEvent.setup()
  const api = mockApi((method, url, { params }) => {
    if (url !== "/admin/users/view") return unexpectedRequest(method, url)
    return { data: { data: { users: [shopper], totalUsers: 9, currentPage: params.page, totalPages: 2 } } }
  })
  const { store } = renderApp(<ViewUsers />)
  await screen.findByText(shopper.name)
  act(() => { store.dispatch(addPage()) })
  await waitFor(() => expect(api.mock.calls.at(-1)?.[0].params.page).toBe(2))
  fireEvent.change(screen.getByPlaceholderText(/Search by name/), { target: { value: "  MAIL@  " } })
  await waitFor(() => expect(api.mock.calls.at(-1)?.[0].params).toMatchObject({ page: 1, search: "MAIL@" }))
  await user.click(await screen.findByText("View details"))
  expect(screen.getByRole("dialog")).toHaveTextContent(shopper.email)
  await user.click(screen.getByRole("button", { name: "Close" }))
  expect(screen.queryByRole("dialog")).toBeNull()
})

test("product search resets page and ignores earlier results", async () => {
  const api = mockApi((method, url) => {
    if (url === "/admin/category/all") return { data: [] }
    if (url === "/admin/products") return { data: { products: [], totalPages: 3 } }
    return unexpectedRequest(method, url)
  })
  const { store } = renderApp(<Products />)
  act(() => { store.dispatch(addpage()) })
  fireEvent.change(screen.getByPlaceholderText(/Search by product/), { target: { value: "  shoe " } })
  await waitFor(() => expect(api.mock.calls.filter(([c]) => c.url === "/admin/products").at(-1)?.[0].params).toMatchObject({ page: 1, search: "shoe" }))
  const query = { page: 1, search: "old", filter: "", sort: "" }
  act(() => {
    store.dispatch(getProducts.pending("first", query))
    store.dispatch(getProducts.pending("second", { ...query, search: "new" }))
    store.dispatch(getProducts.fulfilled({ products: [], totalPages: "4" }, "first", query))
  })
  expect(store.getState().productData.totalPages).toBe(3)
})

test("coupon editing restores both limits and explicitly clears only the global limit", async () => {
  const user = userEvent.setup()
  const coupon = { _id: "promo", code: "SUMMER", description: "Summer savings", discountType: "percentage",
    discountValue: 10, minOrderAmount: 100, maxDiscount: 50, expiryDate: "2099-01-01",
    usageLimit: 12, perUserLimit: 2, applicableCategories: [], isActive: true, usedCount: 1 }
  let patch: unknown
  mockApi((method, url, config) => {
    if (url === "/admin/category/all") return { data: [] }
    if (url === "/admin/coupon") return { data: { coupons: [coupon], totalCoupons: 1, totalPages: 1 } }
    if (method === "patch" && url === "/admin/coupon/promo") {
      patch = JSON.parse(config.data)
      return { data: true }
    }
    return unexpectedRequest(method, url)
  })
  renderApp(<Coupons />)
  await user.click(await screen.findByText("Edit"))
  const global = screen.getByLabelText(/Total Usage Limit/)
  expect(global).toHaveValue(12)
  expect(screen.getByLabelText("Usage Limit Per User")).toHaveValue(2)
  await user.clear(global)
  await user.click(screen.getByRole("button", { name: "Update Coupon" }))
  await waitFor(() => expect(patch).toMatchObject({ usageLimit: null, perUserLimit: 2 }))
})

test.each(["order", "return"])("a refreshed %s detail loads its record without visiting the list", async kind => {
  const id = "0123456789abcdef01234567"
  const isOrder = kind === "order"
  const path = isOrder ? "/admin/orders" : "/admin/orders/returns"
  mockApi((method, url, { params }) => {
    if (url === "/admin/returns") return { data: [{ _id: id, status: "requested", reason: "other", createdAt: "2025-03-01" }] }
    if (url === "/admin/orders") return { data: { currentPage: 1, totalPages: 1, totalOrders: 1, stats: {},
      orders: params.search === id ? [{ _id: id, items: [], orderStatus: "confirmed", paymentStatus: "paid",
        paymentMethod: "wallet", orderDate: "2025-03-01", totalAmount: 100 }] : [] } }
    return unexpectedRequest(method, url)
  })
  renderApp(<Routes><Route path={path + "/:id"} element={isOrder ? <Order /> : <ReturnDetails />} /></Routes>,
    { initialEntries: [path + "/" + id] })
  expect(await screen.findByText(/#01234567/)).toBeVisible()
})

test("product creation only offers visible categories and children", async () => {
  const user = userEvent.setup()
  const categories = [{ _id: "one", name: "Visible parent", isVisible: true }, { _id: "two", name: "Hidden parent", isVisible: false }]
  mockApi((method, url) => {
    if (url === "/admin/category/all") return { data: categories }
    if (url === "/admin/products") return { data: { products: [], totalPages: 0 } }
    if (url === "/admin/category/one") return { data: { category: categories[0], subCategories: [
      { _id: "s1", name: "Visible child", isVisible: true }, { _id: "s2", name: "Hidden child", isVisible: false }] } }
    return unexpectedRequest(method, url)
  })
  renderApp(<Products />)
  await user.click(await screen.findByRole("button", { name: /Add product/i }))
  const parent = screen.getByText("Select category").closest("select")!
  expect(parent).not.toHaveTextContent("Hidden parent")
  await user.selectOptions(parent, "one")
  expect(await screen.findByText("Visible child")).toBeVisible()
  expect(screen.queryByText("Hidden child")).toBeNull()
})

test("new coupon sends independent numeric limits and a promotion flag", async () => {
  const user = userEvent.setup()
  let posted: unknown
  mockApi((method, url, config) => {
    if (url === "/admin/category/all") return { data: [] }
    if (url !== "/admin/coupon") return unexpectedRequest(method, url)
    if (method === "post") posted = JSON.parse(config.data)
    return { data: { coupons: [], totalCoupons: 0, totalPages: 0 } }
  })
  renderApp(<Coupons />)
  await user.click(screen.getByRole("button", { name: /Add Coupon/i }))
  for (const [id, value] of Object.entries({ code: "SUMMER", description: "Summer savings",
    discountValue: "20", expiryDate: "2099-01-01", usageLimit: "15", perUserLimit: "2" })) {
    fireEvent.change(document.getElementById(id)!, { target: { value } })
  }
  await user.click(screen.getByLabelText("Promote on the homepage"))
  await user.click(await screen.findByRole("button", { name: "Create Coupon" }))
  await waitFor(() => expect(posted).toMatchObject({ usageLimit: 15, perUserLimit: 2, isPromoted: true }))
})

test.each(["orders", "orders/returns"])("missing admin %s detail shows a way back", async resource => {
  const isOrder = resource === "orders"
  const path = "/admin/" + resource
  mockApi(() => ({ data: isOrder ? { orders: [], currentPage: 1, totalPages: 0, totalOrders: 0, stats: {} } : [] }))
  renderApp(<Routes><Route path={path + "/:id"} element={isOrder ? <Order /> : <ReturnDetails />} /></Routes>,
    { initialEntries: [path + "/0123456789abcdef01234567"] })
  expect(await screen.findByText(isOrder ? "Order not found" : "Return not found")).toBeVisible()
  expect(screen.getByRole("link", { name: /back/i })).toHaveAttribute("href", path)
})

test("coupon deletion refreshes the current filtered five-row page", async () => {
  const user = userEvent.setup()
  const api = mockApi((method, url) => {
    if (method === "delete" && url === "/admin/coupon/promo") return { data: true }
    if (url === "/admin/coupon") return { data: { totalCoupons: 8, totalPages: 2, coupons: [
      { _id: "promo", code: "SALE", discountType: "percentage", discountValue: 20, expiryDate: "2099-01-01", isActive: true },
    ] } }
    return unexpectedRequest(method, url)
  })
  renderApp(<Coupons />)
  fireEvent.change(screen.getByPlaceholderText("Search coupon code..."), { target: { value: "sale" } })
  await screen.findByText("SALE")
  await user.click(screen.getByRole("button", { name: "Next" }))
  await waitFor(() => expect(api.mock.calls.at(-1)?.[0].params.page).toBe(2))
  await user.click(screen.getByRole("button", { name: "Delete" }))
  await user.click(screen.getByRole("button", { name: "Yes, Delete" }))
  await waitFor(() => expect(api.mock.calls.at(-1)?.[0].params).toMatchObject({ page: 2, limit: 5, search: "sale" }))
})
