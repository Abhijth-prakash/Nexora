import { screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import Banners from "../../pages/banners/Banners"
import { mockApi, unexpectedRequest } from "../mocks/api"
import { renderApp } from "../render"

test("hiding a homepage banner requires confirmation and updates the visibility control", async () => {
  let banner = {
    _id: "banner", title: "Summer sale", isVisible: true,
    image: { url: "/summer.png", public_id: "summer" },
    createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z",
  }
  const api = mockApi((method, url, config) => {
    if (method === "get" && url === "/admin/banners") {
      return { data: { banners: [banner], totalBanners: 1, limit: 10, page: 1, totalPages: 1 } }
    }
    if (method === "patch" && url === "/admin/banners/banner/visible") {
      expect(JSON.parse(config.data)).toEqual({ isVisible: false })
      banner = { ...banner, isVisible: false }
      return { data: { ...banner } }
    }
    return unexpectedRequest(method, url)
  })
  const user = userEvent.setup()
  renderApp(<Banners />)
  const toggle = await screen.findByRole("button", { name: "Turn visibility off" })
  expect(toggle).toHaveAttribute("aria-pressed", "true")
  await user.click(toggle)
  expect(api.mock.calls.filter(([request]) => request.method === "patch")).toHaveLength(0)
  await user.click(within(screen.getByRole("dialog", { name: "Hide banner?" })).getByRole("button", { name: "Hide banner" }))
  expect(await screen.findByRole("button", { name: "Turn visibility on" })).toHaveAttribute("aria-pressed", "false")
  expect(api.mock.calls.filter(([request]) => request.method === "patch")).toHaveLength(1)
})

test("shows a banner load error and lets the admin retry", async () => {
  let attempts = 0
  mockApi((method, url) => {
    if (method !== "get" || url !== "/admin/banners") return unexpectedRequest(method, url)
    attempts += 1
    return attempts === 1
      ? new Error("Banners unavailable")
      : { data: { banners: [], totalBanners: 0, limit: 10, page: 1, totalPages: 1 } }
  })
  renderApp(<Banners />)
  expect(await screen.findByText("Banners unavailable")).toBeVisible()
  await userEvent.setup().click(screen.getByRole("button", { name: /try again|retry/i }))
  expect(await screen.findByText("No records available.")).toBeVisible()
  expect(attempts).toBe(2)
})

test("cancel preserves a banner and confirmed deletion reloads the list", async () => {
  let deleted = false
  mockApi((method, url) => {
    if (method === "get" && url === "/admin/banners") {
      const banners = deleted ? [] : [{ _id: "banner", title: "Summer", image: { url: "/summer.png" }, isVisible: true }]
      return { data: { banners, totalBanners: banners.length, page: 1, totalPages: 1, limit: 10 } }
    }
    if (method === "delete" && url === "/admin/banners/banner") {
      deleted = true
      return { data: { cleanupPending: false } }
    }
    return unexpectedRequest(method, url)
  })
  const user = userEvent.setup()
  renderApp(<Banners />)
  await user.click(await screen.findByRole("button", { name: "Delete" }))
  await user.click(screen.getByRole("button", { name: "Cancel" }))
  expect(deleted).toBe(false)
  await user.click(screen.getByRole("button", { name: "Delete" }))
  await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete banner" }))
  expect(await screen.findByText("No records available.")).toBeVisible()
  expect(deleted).toBe(true)
})
