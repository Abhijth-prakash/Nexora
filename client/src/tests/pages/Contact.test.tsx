import { act, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { Route, Routes } from "react-router-dom"
import About from "../../pages/About"
import Contact from "../../pages/Contact"
import Footer from "../../components/Footer"
import Navbar from "../../components/Navbar"
import { mockApi, unexpectedRequest } from "../mocks/api"
import { renderApp } from "../render"

const email = "nexorastorekerala@gmail.com"
const note = "Please help me find my order."
const guest = { username: "Test Shopper", email: "shopper@example.test", concernType: "Order Related", message: note }

async function fill(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText("Full name"), guest.username)
  await user.type(screen.getByLabelText("Email address"), guest.email)
  await user.selectOptions(screen.getByLabelText("Concern type"), guest.concernType)
  await user.type(screen.getByLabelText("Concern or message"), guest.message)
}

test("opens About from the navbar, links to Shop, and opens Contact from the footer", async () => {
  const user = userEvent.setup()
  mockApi((method, url) => url === "/users/category-tree" ? { data: [] } : url === "/auth/user" ? new Error("Guest") : unexpectedRequest(method, url))
  renderApp(<><Navbar /><Routes>
    <Route path="/" element={<h1>Storefront</h1>} />
    <Route path="/about" element={<About />} />
    <Route path="/contact" element={<Contact />} />
  </Routes><Footer /></>)
  await user.click(screen.getByRole("link", { name: "About" }))
  expect(await screen.findByRole("heading", { name: "About Nexora" })).toBeVisible()
  expect(screen.getByRole("link", { name: "Start Shopping" })).toHaveAttribute("href", "/products")
  await user.click(screen.getByRole("link", { name: "Contact Us" }))
  expect(await screen.findByRole("heading", { name: "Contact Us" })).toBeVisible()
  expect(screen.getByRole("link", { name: email })).toHaveAttribute("href", `mailto:${email}`)
})

test("checks invalid fields and submits one request while the form is busy", async () => {
  let finish!: (result: unknown) => void
  const pending = new Promise(resolve => { finish = resolve })
  const api = mockApi((method, url, config) => {
    if (url === "/auth/user") return new Error("Guest")
    if (method !== "post" || url !== "/contact") return unexpectedRequest(method, url)
    expect(JSON.parse(config.data)).toEqual(guest)
    return pending
  })
  const user = userEvent.setup()
  renderApp(<Contact />)
  await user.click(screen.getByRole("button", { name: "Submit concern" }))
  expect(await screen.findByText("Enter your full name")).toBeVisible()
  expect(screen.getByText("Enter a valid email address")).toBeVisible()
  expect(screen.getByText("Choose a concern type", { selector: "p" })).toBeVisible()
  expect(screen.getByText("Enter at least 10 characters")).toBeVisible()
  await fill(user)
  await user.click(screen.getByRole("button", { name: "Submit concern" }))
  const button = await screen.findByRole("button", { name: "Submitting…" })
  expect(button).toBeDisabled()
  await user.click(button)
  expect(api.mock.calls.filter(([config]) => config.url === "/contact")).toHaveLength(1)
  await act(async () => { finish({ data: null }) })
  expect(await screen.findByRole("status")).toHaveTextContent("Thank you for contacting Nexora. Our support team will review your concern.")
  expect(screen.getByLabelText("Concern or message")).toHaveValue("")
})

test("prefills the signed-in profile and retains the message when the server rejects submission", async () => {
  mockApi((method, url) => {
    if (url === "/auth/user") return { data: { user: { _id: "user", name: guest.username, email: guest.email } } }
    if (method === "post" && url === "/contact") return new Error("Please try again later.")
    return unexpectedRequest(method, url)
  })
  renderApp(<Contact />)
  expect(await screen.findByDisplayValue(guest.username)).toBeVisible()
  expect(screen.getByLabelText("Email address")).toHaveValue(guest.email)
  const user = userEvent.setup()
  await user.selectOptions(screen.getByLabelText("Concern type"), guest.concernType)
  await user.type(screen.getByLabelText("Concern or message"), note)
  await user.click(screen.getByRole("button", { name: "Submit concern" }))
  expect(await screen.findByRole("alert")).toHaveTextContent("Please try again later.")
  expect(screen.getByLabelText("Concern or message")).toHaveValue(note)
})
