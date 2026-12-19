import { screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { Route, Routes } from "react-router-dom"
import ProtectedRoute from "../../components/ProtectedRoute"
import Login from "../../pages/Login"
import { mockApi, unexpectedRequest } from "../mocks/api"
import { renderApp } from "../render"

test("redirects a guest to sign-in, shows server rejection, and allows a successful retry", async () => {
  let attempt = 0
  const api = mockApi((method, url, config) => {
    if (url === "/admin/session") return attempt === 2
      ? { data: { admin: { _id: "admin" }, expiresAt: Date.now() + 60000 } }
      : new Error("Authentication required")
    if (method !== "post" || url !== "/admin/login") return unexpectedRequest(method, url)
    expect(config.baseURL).toBe("https://api.nexora.test")
    expect(JSON.parse(config.data)).toEqual({ email: "admin@example.test", password: "Strong123!" })
    attempt += 1
    return attempt === 1
      ? new Error("Invalid credentials")
      : { data: { admin: { _id: "admin", name: "Test Admin", email: "admin@example.test" } } }
  })
  renderApp(<Routes>
    <Route path="/" element={<Login />} />
    <Route element={<ProtectedRoute />}>
      <Route path="/dashboard" element={<h1>Private dashboard</h1>} />
    </Route>
  </Routes>, { initialEntries: ["/dashboard"] })

  expect(screen.queryByRole("heading", { name: "Private dashboard" })).not.toBeInTheDocument()
  const user = userEvent.setup()
  await user.type(await screen.findByPlaceholderText("Enter your email address"), "admin@example.test")
  await user.type(screen.getByPlaceholderText("Enter your password"), "Strong123!")
  await user.click(screen.getByRole("button", { name: /sign in/i }))
  expect(await screen.findByText("Invalid credentials")).toBeVisible()
  await user.click(screen.getByRole("button", { name: /sign in/i }))
  expect(await screen.findByRole("heading", { name: "Private dashboard" })).toBeVisible()
  expect(api.mock.calls.map(([r]) => r.url)).toEqual(["/admin/session", "/admin/login", "/admin/login", "/admin/session"])
})
