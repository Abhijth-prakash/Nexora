import { screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { Route, Routes } from "react-router-dom"
import Login from "../../pages/Login"
import Register from "../../pages/Register"
import OtpVerify from "../../pages/OtpVerify"
import { mockApi, unexpectedRequest } from "../mocks/api"
import { renderApp } from "../render"

const email = "shopper@example.test"
const password = "Strong123!"
const customer = { _id: "customer", name: "Test Shopper", email }

test("signs in a customer and opens the storefront", async () => {
  const api = mockApi((method, url, config) => {
    if (method !== "post" || url !== "/auth/login") return unexpectedRequest(method, url)
    expect(JSON.parse(config.data)).toEqual({ email, password })
    expect(config.baseURL).toBe("https://api.nexora.test")
    return { data: { user: customer } }
  })
  renderApp(<Routes>
    <Route path="/auth/login" element={<Login />} />
    <Route path="/" element={<h1>Storefront</h1>} />
  </Routes>, { initialEntries: ["/auth/login"] })

  const user = userEvent.setup()
  await user.type(screen.getByPlaceholderText("Enter your email address"), email)
  await user.type(screen.getByPlaceholderText("Enter your password"), password)
  await user.click(screen.getByRole("button", { name: "Sign In" }))
  expect(await screen.findByRole("heading", { name: "Storefront" })).toBeVisible()
  expect(api).toHaveBeenCalledTimes(1)
})

test("validates matching passwords before registering and verifies the emailed OTP", async () => {
  const api = mockApi((method, url, config) => {
    if (method === "post" && url === "/auth/register") {
      expect(JSON.parse(config.data)).toEqual({ name: "Test Shopper", email, password })
      return { data: { user: customer } }
    }
    if (method === "post" && url === "/auth/verify") {
      expect(JSON.parse(config.data)).toEqual({ email, otp: "012345" })
      return { data: { user: customer } }
    }
    return unexpectedRequest(method, url)
  })
  renderApp(<Routes>
    <Route path="/register" element={<Register />} />
    <Route path="/auth/verify" element={<OtpVerify />} />
    <Route path="/" element={<h1>Storefront</h1>} />
  </Routes>, { initialEntries: ["/register"] })

  const user = userEvent.setup()
  await user.type(screen.getByPlaceholderText("Enter your full name"), customer.name)
  await user.type(screen.getByPlaceholderText("Enter your email address"), email)
  await user.type(screen.getByPlaceholderText("Create a password"), password)
  const confirm = screen.getByPlaceholderText("Confirm your password")
  await user.type(confirm, "Different123!")
  await user.click(screen.getByRole("checkbox"))
  await user.click(screen.getByRole("button", { name: "Create Account" }))
  expect(await screen.findByText("Passwords don't match")).toBeVisible()
  expect(api).not.toHaveBeenCalled()

  await user.clear(confirm)
  await user.type(confirm, password)
  await user.click(screen.getByRole("button", { name: "Create Account" }))
  await screen.findByRole("heading", { name: "Verify OTP" })
  const [first] = await screen.findAllByRole("textbox")
  await user.click(first)
  await user.keyboard("012345")
  await user.click(screen.getByRole("button", { name: "Verify OTP" }))
  expect(await screen.findByRole("heading", { name: "Storefront" })).toBeVisible()
  expect(api).toHaveBeenCalledTimes(2)
})
