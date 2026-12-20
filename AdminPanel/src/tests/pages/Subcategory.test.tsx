import CategoryDetails from "../../pages/category/CategoryDetails"
import { Route, Routes } from "react-router-dom"
import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import Subcategory from "../../pages/category/Subcategory"
import { mockApi, unexpectedRequest } from "../mocks/api"
import { renderApp } from "../render"

test("requires a name, creates the subcategory under the chosen parent, and refreshes that parent", async () => {
  const category = {
    _id: "footwear", name: "Footwear", slug: "footwear", description: "Shoes",
    image: { url: "/shoes.png", public_id: "shoes" }, isVisible: true, productCount: 2,
  }
  const child = { _id: "running", name: "Running", slug: "running", isVisible: true, productCount: 0 }
  const api = mockApi((method, url, config) => {
    if (method === "post" && url === "/admin/category/footwear/subcategories") {
      expect(JSON.parse(config.data)).toEqual({ name: "Running" })
      return { data: child }
    }
    if (method === "get" && url === "/admin/category/footwear") {
      return { data: { category, subCategories: [child] } }
    }
    return unexpectedRequest(method, url)
  })
  const close = jest.fn()
  const user = userEvent.setup()
  renderApp(<Subcategory category={category} onClose={close} />)

  await user.click(screen.getByRole("button", { name: "Add Subcategory" }))
  expect(await screen.findByText("Enter at least 2 characters")).toBeVisible()
  expect(api).not.toHaveBeenCalled()
  await user.type(screen.getByPlaceholderText("Enter subcategory name"), "  Running  ")
  await user.click(screen.getByRole("button", { name: "Add Subcategory" }))
  await waitFor(() => expect(api).toHaveBeenCalledTimes(2))
  expect(close).toHaveBeenCalledTimes(1)
})

test("renames and toggles only the selected child under its parent", async () => {
  const category = { _id: "footwear", name: "Footwear", isVisible: true, image: { url: "/shoe.png" } }
  let child = { _id: "running", name: "Running", slug: "running", isVisible: true, productCount: 0 }
  const changes: unknown[] = []
  mockApi((method, url, config) => {
    if (method === "get" && url === "/admin/category/footwear") return { data: { category, subCategories: [child] } }
    if (method === "patch" && url === "/admin/category/footwear/subcategories/running") {
      const patch = JSON.parse(config.data)
      changes.push(patch)
      child = { ...child, ...patch }
      return { data: child }
    }
    return unexpectedRequest(method, url)
  })
  const user = userEvent.setup()
  renderApp(<Routes><Route path="/category/:id" element={<CategoryDetails />} /></Routes>,
    { initialEntries: ["/category/footwear"] })
  await user.click(await screen.findByRole("button", { name: "Edit" }))
  const input = screen.getByDisplayValue("Running")
  await user.clear(input)
  await user.type(input, "Walking")
  await user.click(screen.getByRole("button", { name: "Save changes" }))
  await screen.findByText("Walking")
  await user.click(screen.getByRole("button", { name: "Hide" }))
  await user.click(await screen.findByRole("button", { name: "Show" }))
  await screen.findByRole("button", { name: "Hide" })
  expect(changes).toEqual([{ name: "Walking" }, { isVisible: false }, { isVisible: true }])
})
