import { screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { Route, Routes } from "react-router-dom"
import CouponDetails from "../../pages/coupon/CouponDetails"
import { mockApi, unexpectedRequest } from "../mocks/api"
import { renderApp } from "../render"

test("coupon history retries, links existing orders and retains orphan references", async () => {
  let failed = false
  mockApi((method, url, config) => {
    if (url === "/admin/coupon/id") return { data: {
      _id: "id", code: "SAVE", discountType: "fixed", discountValue: 15, expiryDate: "2099-01-01",
      usedCount: 3, usageLimit: 5, applicableCategories: [], perUserLimit: 1, isActive: true,
    } }
    if (url !== "/admin/coupon/id/usage") return unexpectedRequest(method, url)
    if (!failed) {
      failed = true
      return new Error("Unavailable")
    }
    const page = config.params.page
    return { data: { page, total: 2, totalPages: 2, records: [{
      _id: "usage", customer: "Customer", redeemedAt: "2026-01-01", discountAmount: 15,
      orderId: page === 1 ? "12345678a" : "12345678b", orderStatus: page === 1 ? "delivered" : null,
    }] } }
  })
  const user = userEvent.setup()
  renderApp(<Routes><Route path="/coupon/:id" element={<CouponDetails />} /></Routes>,
    { initialEntries: ["/coupon/id"] })
  await user.click(await screen.findByRole("button", { name: "Try again" }))
  expect(await screen.findByRole("link", { name: "#2345678A" })).toHaveAttribute("href", "/admin/orders/12345678a")
  expect(screen.getByText(/2 recorded redemptions/)).toBeVisible()
  await user.click(screen.getByRole("button", { name: "Next" }))
  expect(await screen.findByText("#2345678B")).toBeVisible()
  expect(screen.queryByRole("link", { name: "#2345678B" })).toBeNull()
})
