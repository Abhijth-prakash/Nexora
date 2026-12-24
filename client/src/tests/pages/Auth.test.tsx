import * as viewport from "../../utils/useMobile"
import { AxiosError } from "axios"
import { CustomerRoutes } from "../../components/ProtectedRoutes"
import { UserProfile } from "../../redux/features/userSlice"
import { act, screen } from "@testing-library/react"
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

test("a failed sign-in message stays on the login form and does not appear during registration", async () => {
  mockApi((method, url) => url === "/auth/login" ? new Error("Incorrect sign-in details") : unexpectedRequest(method, url))
  renderApp(<Routes>
    <Route path="/auth/login" element={<Login />} />
    <Route path="/auth/register" element={<Register />} />
  </Routes>, { initialEntries: ["/auth/login"] })
  const user = userEvent.setup()
  await user.type(screen.getByPlaceholderText("Enter your email address"), email)
  await user.type(screen.getByPlaceholderText("Enter your password"), password)
  await user.click(screen.getByRole("button", { name: "Sign In" }))
  expect(await screen.findByRole("alert")).toHaveTextContent("Incorrect sign-in details")
  const register = screen.getAllByRole("link").find(link => link.getAttribute("href") === "/auth/register")
  expect(register).toBeDefined()
  await user.click(register!)
  expect(screen.queryByText("Incorrect sign-in details")).not.toBeInTheDocument()
})

test("Track Order requires authentication and returns to My Orders after sign-in", async () => {
  mockApi((method, url) => {
    if (url === "/auth/user") return new Error("Guest")
    if (url === "/auth/login") return { data: { user: customer } }
    return unexpectedRequest(method, url)
  })
  const { store } = renderApp(<Routes>
    <Route path="/auth/login" element={<Login />} />
    <Route element={<CustomerRoutes />}>
      <Route path="/users/orders" element={<h1>My Orders</h1>} />
    </Route>
  </Routes>, { initialEntries: ["/users/orders"] })
  await act(async () => { await store.dispatch(UserProfile()) })
  const user = userEvent.setup()
  await user.type(await screen.findByPlaceholderText("Enter your email address"), email)
  await user.type(screen.getByPlaceholderText("Enter your password"), password)
  await user.click(screen.getByRole("button", { name: "Sign In" }))
  expect(await screen.findByRole("heading", { name: "My Orders" })).toBeVisible()
})

test("an unverified login can resume verification without signing in", async () => {
  const api = mockApi(unexpectedRequest)
  api.mockImplementationOnce(async config => {
    throw new AxiosError("Verification required", "ERR_BAD_REQUEST", config, undefined, {
      config, status: 403, statusText: "Forbidden", headers: {},
      data: { error: { code: "EMAIL_VERIFICATION_REQUIRED" } },
    })
  })
  const { store } = renderApp(<Routes>
    <Route path="/auth/login" element={<Login />} />
    <Route path="/auth/verify" element={<OtpVerify />} />
  </Routes>, { initialEntries: ["/auth/login"] })
  const user = userEvent.setup()
  await user.type(screen.getByPlaceholderText("Enter your email address"), email)
  await user.type(screen.getByPlaceholderText("Enter your password"), password)
  await user.click(screen.getByRole("button", { name: "Sign In" }))
  expect(await screen.findByText("Resend OTP")).toBeVisible()
  expect(store.getState().userData.logged).toBe(false)
})

test("mobile login keeps one form, accessible errors, password visibility and authentication links", async () => {
  jest.spyOn(viewport, "useMobile").mockReturnValue(true)
  renderApp(<Login />, { initialEntries: ["/auth/login"] })
  const user = userEvent.setup()
  expect(screen.queryByAltText("Nexora model")).toBeNull()
  expect(screen.getByRole("heading", { name: "Welcome back" })).toBeVisible()
  const emailField = screen.getByLabelText("Email Address")
  const passwordField = screen.getByLabelText("Password")
  await user.click(screen.getByRole("button", { name: "Sign In" }))
  expect(emailField).toHaveAccessibleDescription("Please provide a valid email address")
  expect(passwordField).toHaveAccessibleDescription("Password is required")
  await user.type(passwordField, password)
  await user.click(screen.getByRole("button", { name: "Show password" }))
  expect(passwordField).toHaveAttribute("type", "text")
  expect(passwordField).toHaveValue(password)
  await user.click(screen.getByRole("button", { name: "Hide password" }))
  expect(passwordField).toHaveAttribute("type", "password")
  expect(screen.getByRole("link", { name: "Continue with Google" })).toHaveAttribute("href", "https://api.nexora.test/auth/google")
  expect(screen.getByRole("link", { name: "Forgot password?" })).toHaveAttribute("href", "/auth/forgetpass")
  expect(screen.getByRole("link", { name: /Create an account/ })).toHaveAttribute("href", "/auth/register")
})
