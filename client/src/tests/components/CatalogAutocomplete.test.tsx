import { act, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { Route, Routes, useLocation } from "react-router-dom"
import CatalogAutocomplete from "../../components/CatalogAutocomplete"
import { mockApi, unexpectedRequest } from "../mocks/api"
import { renderApp } from "../render"

function Destination() {
  const { pathname, search } = useLocation()
  return <h1>{pathname + search}</h1>
}

beforeEach(() => jest.useFakeTimers())
afterEach(() => jest.useRealTimers())

test("debounces suggestions and opens the selected product variant from the keyboard", async () => {
  const api = mockApi((method, url, config) => {
    if (url !== "/users/catalog/suggestions") return unexpectedRequest(method, url)
    expect(config.params).toEqual({ q: "run" })
    return { data: [{ kind: "product", productId: "runner", variantId: "blue", name: "Runner", price: 100 }] }
  })
  const onSelect = jest.fn()
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime })
  renderApp(<Routes>
    <Route path="/" element={<CatalogAutocomplete onSelect={onSelect} />} />
    <Route path="/product/:id" element={<Destination />} />
  </Routes>)

  await user.type(screen.getByRole("combobox"), "run")
  expect(api).not.toHaveBeenCalled()
  await act(async () => { jest.advanceTimersByTime(249) })
  expect(api).not.toHaveBeenCalled()
  await act(async () => { jest.advanceTimersByTime(1) })
  expect(screen.getByRole("option", { name: /Runner/ })).toBeVisible()
  await user.keyboard("{ArrowDown}{Enter}")
  expect(screen.getByRole("heading", { name: "/product/runner?variant=blue" })).toBeVisible()
  expect(onSelect).toHaveBeenCalledTimes(1)
})

test("ignores a superseded request and shows the current search error", async () => {
  let finishOld!: (response: unknown) => void
  const previous = new Promise(resolve => { finishOld = resolve })
  mockApi((method, url, config) => {
    if (url !== "/users/catalog/suggestions") return unexpectedRequest(method, url)
    return config.params.q === "old" ? previous : new Error("Fixture outage")
  })
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime })
  renderApp(<CatalogAutocomplete onSelect={jest.fn()} />)

  const input = screen.getByRole("combobox")
  await user.type(input, "old")
  await act(async () => { jest.advanceTimersByTime(250) })
  await user.clear(input)
  await user.type(input, "new")
  await act(async () => { jest.advanceTimersByTime(250) })
  await act(async () => { finishOld({ data: [{ kind: "category", categoryId: "old", name: "Old result" }] }) })
  expect(screen.getByRole("status")).toHaveTextContent("Search is temporarily unavailable")
  expect(screen.queryByRole("option")).not.toBeInTheDocument()
})

test("same-named subcategories show their parent and retain distinct destinations", async () => {
  mockApi(() => ({ data: ["Clothing", "Fitness"].map(detail => ({
    kind: "subcategory", categoryId: detail, subCategoryId: detail + "-child", name: "General", detail,
  })) }))
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime })
  renderApp(<Routes>
    <Route path="/" element={<CatalogAutocomplete onSelect={jest.fn()} />} />
    <Route path="/category/products/:id" element={<Destination />} />
  </Routes>)
  await user.type(screen.getByRole("combobox"), "General")
  await act(async () => { jest.advanceTimersByTime(250) })
  expect(screen.getByText("Clothing / General")).toBeVisible()
  await user.click(screen.getByText("Fitness / General"))
  expect(screen.getByRole("heading")).toHaveTextContent("/category/products/Fitness?subCategory=Fitness-child")
})

test.each(["Enter", "button", "suggestion"])("%s distinguishes full search from product selection", async action => {
  mockApi(() => ({ data: [{ kind: "product", productId: "runner", name: "Runner", price: 100 }] }))
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime })
  const close = jest.fn()
  renderApp(<><CatalogAutocomplete onSelect={close} /><Destination /></>)
  await user.type(screen.getByRole("combobox"), "  run & walk+  ")
  await act(async () => { jest.advanceTimersByTime(250) })
  const option = screen.getByRole("option")
  if (action === "suggestion") await user.click(option)
  else if (action === "Enter") await user.keyboard("{Enter}")
  else await user.click(screen.getByRole("button", { name: "Search catalog" }))
  expect(screen.getByRole("heading").textContent).toBe(action === "suggestion"
    ? "/product/runner" : "/products?q=run+%26+walk%2B")
  expect(close).toHaveBeenCalledTimes(1)
})
