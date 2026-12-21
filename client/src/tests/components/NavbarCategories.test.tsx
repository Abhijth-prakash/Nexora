import { act, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { Route, Routes, useLocation, useNavigate } from "react-router-dom"
import Navbar from "../../components/Navbar"
import ProductList from "../../pages/Products/ProductList"
import { mockApi, unexpectedRequest } from "../mocks/api"
import { renderApp } from "../render"

const electronics = "111111111111111111111111"
const footwear = "222222222222222222222222"
const categories = [
  { _id: electronics, name: "Electronics", subCategories: [] },
  { _id: footwear, name: "Footwear", subCategories: [] },
  { _id: "333333333333333333333333", name: "Hidden category", isVisible: false, subCategories: [] },
]
const desktop = () => within(screen.getByRole("navigation", { name: "Main navigation" }))
const requestsFor = (api: ReturnType<typeof mockApi>, path = "/users/category-tree") =>
  api.mock.calls.map(([request]) => request).filter(request => request.url === path)

function CatalogLocation() {
  const location = useLocation()
  return <h1>{location.pathname}{location.search}</h1>
}

test("opens on hover, remains open over its links, and reuses cached visible categories", async () => {
  const api = mockApi((method, url) => url === "/users/category-tree" ? { data: categories } : unexpectedRequest(method, url))
  const user = userEvent.setup()
  renderApp(<><Navbar /><main>Outside navigation</main></>)

  const trigger = desktop().getByRole("button", { name: "Categories" })
  expect(trigger).toHaveAttribute("aria-expanded", "false")
  expect(requestsFor(api)).toHaveLength(0)
  await user.hover(trigger)
  const link = await desktop().findByRole("link", { name: "Electronics" })
  expect(desktop().queryByRole("link", { name: "Hidden category" })).not.toBeInTheDocument()
  await user.hover(link)
  expect(trigger).toHaveAttribute("aria-expanded", "true")
  await user.hover(screen.getByText("Outside navigation"))
  expect(trigger).toHaveAttribute("aria-expanded", "false")
  await user.hover(trigger)
  expect(desktop().getByRole("link", { name: "Footwear" })).toBeVisible()
  expect(requestsFor(api)).toHaveLength(1)
})

test("supports Enter, Tab, Escape, and Space on the desktop disclosure", async () => {
  mockApi((method, url) => url === "/users/category-tree" ? { data: categories } : unexpectedRequest(method, url))
  const user = userEvent.setup()
  renderApp(<Navbar />)
  const trigger = desktop().getByRole("button", { name: "Categories" })

  trigger.focus()
  await user.keyboard("{Enter}")
  const first = await desktop().findByRole("link", { name: "Electronics" })
  await user.tab()
  expect(first).toHaveFocus()
  await user.keyboard("{Escape}")
  expect(trigger).toHaveFocus()
  expect(trigger).toHaveAttribute("aria-expanded", "false")
  await user.keyboard(" ")
  expect(trigger).toHaveAttribute("aria-expanded", "true")
})

test("opens categories from the mobile menu and closes navigation after selection", async () => {
  mockApi((method, url) => url === "/users/category-tree" ? { data: categories } : unexpectedRequest(method, url))
  const user = userEvent.setup()
  renderApp(<><Navbar /><Routes><Route path="/category/products/:slug" element={<CatalogLocation />} /></Routes></>)
  const menuButton = screen.getByRole("button", { name: "Open navigation" })
  await user.click(menuButton)
  const mobile = within(screen.getByRole("navigation", { name: "Mobile navigation" }))
  const trigger = mobile.getByRole("button", { name: "Categories" })
  expect(trigger).toHaveAttribute("aria-expanded", "false")
  await user.click(trigger)
  await user.click(await mobile.findByRole("link", { name: "Footwear" }))
  expect(screen.getByRole("heading")).toHaveTextContent(`/category/products/${footwear}`)
  expect(screen.queryByRole("navigation", { name: "Mobile navigation" })).not.toBeInTheDocument()
  expect(menuButton).toHaveFocus()
})

test("resets category and page filters, preserves sorting, and restores the prior category on Back", async () => {
  const api = mockApi((method, url) => {
    if (url === "/users/category-tree") return { data: categories }
    if (url === "/users/products") return { data: [] }
    if (url === "/users/catalog/facets") return { data: { minPrice: null, maxPrice: null, brands: [] } }
    return unexpectedRequest(method, url)
  })
  function History() {
    const navigate = useNavigate()
    return <><button onClick={() => navigate(-1)}>Back</button><button onClick={() => navigate(1)}>Forward</button></>
  }
  const user = userEvent.setup()
  const original = `/category/products/${footwear}?page=3&sort=high&subCategory=444444444444444444444444`
  renderApp(<><Navbar /><History /><CatalogLocation /><Routes>
    <Route path="/category/products/:slug" element={<ProductList />} />
  </Routes></>, { initialEntries: [original] })

  expect(await screen.findByRole("heading", { name: "No products found" })).toBeVisible()
  const trigger = desktop().getByRole("button", { name: "Categories" })
  await user.hover(trigger)
  await user.click(await desktop().findByRole("link", { name: "Electronics" }))
  expect(screen.getByRole("heading", { name: `/category/products/${electronics}?sort=high` })).toBeVisible()
  expect(trigger).toHaveAttribute("aria-expanded", "false")
  expect(requestsFor(api, "/users/products").at(-1)?.params).toMatchObject({
    slug: electronics, page: 1, sort: "high", subCategory: "",
  })
  await user.click(screen.getByRole("button", { name: "Back" }))
  expect(screen.getByRole("heading", { name: original })).toBeVisible()
  expect(requestsFor(api, "/users/products").at(-1)?.params).toMatchObject({
    slug: footwear, page: 3, sort: "high", subCategory: "444444444444444444444444",
  })
  await user.click(screen.getByRole("button", { name: "Forward" }))
  expect(screen.getByRole("heading", { name: `/category/products/${electronics}?sort=high` })).toBeVisible()
  expect(requestsFor(api)).toHaveLength(1)
})

test("shows loading, retries a failure, and caches an empty category list", async () => {
  let finish!: (response: unknown) => void
  const initial = new Promise(resolve => { finish = resolve })
  let attempts = 0
  const api = mockApi((method, url) => {
    if (url !== "/users/category-tree") return unexpectedRequest(method, url)
    return ++attempts === 1 ? initial : { data: [] }
  })
  const user = userEvent.setup()
  renderApp(<><Navbar /><main>Outside navigation</main></>)

  const trigger = desktop().getByRole("button", { name: "Categories" })
  await user.hover(trigger)
  expect(desktop().getByRole("status", { name: "Loading categories" })).toBeVisible()
  const outside = screen.getByText("Outside navigation")
  await user.hover(outside)
  await user.hover(trigger)
  expect(requestsFor(api)).toHaveLength(1)
  await act(async () => { finish(new Error("Unavailable")) })
  expect(await desktop().findByText("Couldn’t load categories.")).toBeVisible()
  await user.click(desktop().getByRole("button", { name: "Try again" }))
  expect(await desktop().findByText("No categories available.")).toBeVisible()
  await user.hover(outside)
  await user.hover(trigger)
  expect(requestsFor(api)).toHaveLength(2)
})

test("subcategory navigation identifies the active selection and closes after outside click", async () => {
  const subId = "444444444444444444444444"
  mockApi((method, url) => url === "/users/category-tree"
    ? { data: [{ ...categories[0], subCategories: [{ _id: subId, name: "Phones" }] }] }
    : unexpectedRequest(method, url))
  const user = userEvent.setup()
  renderApp(<><Navbar /><CatalogLocation /><button>Outside navigation</button></>)
  const trigger = desktop().getByRole("button", { name: "Categories" })
  await user.click(trigger)
  await user.click(await desktop().findByRole("link", { name: "Phones" }))
  expect(screen.getByRole("heading")).toHaveTextContent(`/category/products/${electronics}?subCategory=${subId}`)
  expect(trigger).toHaveAttribute("aria-expanded", "false")
  await user.hover(trigger)
  expect(desktop().getByRole("link", { name: "Phones" })).toHaveAttribute("aria-current", "page")
  await user.click(screen.getByRole("button", { name: "Outside navigation" }))
  expect(trigger).toHaveAttribute("aria-expanded", "false")
})

test.each([390, 1280])("navbar search at %ipx resets paging and restores filters and results on history navigation", async width => {
  const original = window.innerWidth
  Object.defineProperty(window, "innerWidth", { configurable: true, value: width })
  const user = userEvent.setup()
  const api = mockApi((method, url, config) => {
    if (url === "/users/category-tree") return { data: [] }
    if (url === "/users/catalog/facets") return { data: { brands: ["Alpha"], minPrice: 1, maxPrice: 100 } }
    if (url === "/users/catalog/suggestions") return { data: [] }
    if (url === "/users/products") return { data: config.params.q === "new shoes"
      ? ["Red", "Blue"].map(name => ({ _id: name, name, price: 10, images: [] })) : [] }
    return unexpectedRequest(method, url)
  })
  function HistoryControls() {
    const navigate = useNavigate()
    return <><button onClick={() => navigate(-1)}>Back</button><button onClick={() => navigate(1)}>Forward</button></>
  }
  try {
    renderApp(<><Navbar /><CatalogLocation /><HistoryControls /><ProductList /></>,
      { initialEntries: ["/products?brand=Alpha&sort=low&page=3&q=old"] })
    await screen.findByText("No products found")
    const submit = async () => {
      await user.click(screen.getByRole("button", { name: "Search" }))
      await user.type(screen.getByRole("combobox", { name: "Search products and categories" }), "   {Enter}new shoes")
      if (width < 600) await user.click(screen.getByRole("button", { name: "Search catalog" }))
      else await user.keyboard("{Enter}")
    }
    await submit()
    expect(await screen.findByText("Red")).toBeVisible()
    expect(screen.getByText("Blue")).toBeVisible()
    expect(screen.queryByRole("combobox", { name: "Search products and categories" })).toBeNull()
    expect(screen.getByText("/products?brand=Alpha&sort=low&q=new+shoes")).toBeVisible()
    expect(requestsFor(api, "/users/products").at(-1)?.params).toMatchObject({
      q: "new shoes", page: 1, brand: "Alpha", sort: "low",
    })
    await submit()
    expect(requestsFor(api, "/users/products")).toHaveLength(2)
    await user.click(screen.getByText("Back"))
    expect(await screen.findByText("No products found")).toBeVisible()
    expect(requestsFor(api, "/users/products").at(-1)?.params).toMatchObject({ q: "old", page: 3 })
    await user.click(screen.getByText("Forward"))
    expect(await screen.findByText("Blue")).toBeVisible()
  } finally {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: original })
  }
})
