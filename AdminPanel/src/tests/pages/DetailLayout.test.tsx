import { fireEvent, screen, within } from "@testing-library/react"
import App from "../../App"
import { mockApi, unexpectedRequest } from "../mocks/api"
import { renderApp } from "../render"

const id = "0123456789abcdefabcd1234"
const reason = "damaged_" + "parcel".repeat(50)
const description = "Details ".repeat(60).trim()
const record = { _id: id, reason, description, status: "requested", createdAt: "2026-10-01" }

function open(path: string) {
  mockApi((method, url) => {
    if (url === "/admin/session") return { data: { admin: { _id: "admin" }, expiresAt: Date.now() + 60000 } }
    if (url === "/admin/returns") return { data: [record] }
    if (url === "/admin/orders") return { data: { orders: [] } }
    if (url === "/admin/coupon/" + id + "/usage") return new Error("Unavailable")
    if (url.endsWith("/" + id)) return new Error("Unavailable")
    return unexpectedRequest(method, url)
  })
  return renderApp(<App />, { initialEntries: [path] })
}

test.each([
  ["products", "Products"], ["category", "Categories"], ["coupon", "Coupon"],
  ["orders", "Orders"], ["orders/returns", "Returns"],
])("only the matching navigation item is current on %s details", async (route, label) => {
  open("/admin/" + route + "/" + id + "?page=2")
  const sidebar = await screen.findByRole("complementary")
  const active = within(sidebar).getByRole("link", { current: "page" })
  expect(active).toHaveAccessibleName(label)
  expect(active).toHaveAttribute("href", "/admin/" + route)
})

test("return list and detail share a readable ID and full reason, preserving the database route", async () => {
  open("/admin/orders/returns")
  const label = "Return ID: #ABCD1234"
  await screen.findByText(label)
  const sidebar = screen.getByRole("complementary")
  const text = reason.replaceAll("_", " ")
  expect(screen.getByText(text)).not.toHaveClass("truncate")
  expect(screen.getByText(description)).not.toHaveClass("truncate")
  fireEvent.change(screen.getByPlaceholderText(/Search return ID/), { target: { value: "#ABCD1234" } })
  fireEvent.click(screen.getByText(label))
  await screen.findByText("Return information")
  expect(screen.getByText(label)).toBeVisible()
  expect(screen.getByText(text)).toBeVisible()
  expect(screen.getByText(description)).toBeVisible()
  expect(screen.getByRole("complementary")).toBe(sidebar)
  expect(within(sidebar).getByRole("link", { current: "page" })).toHaveAccessibleName("Returns")
})
