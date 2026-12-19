import { createStore } from "../redux/store"
import type { ReactElement } from "react"
import { render } from "@testing-library/react"
import { Provider } from "react-redux"
import { MemoryRouter } from "react-router-dom"
import type { ComponentProps } from "react"

export function renderApp(ui: ReactElement, options: {
  initialEntries?: ComponentProps<typeof MemoryRouter>["initialEntries"]
} = {}) {
  const store = createStore()
  return {
    store,
    ...render(<Provider store={store}>
      <MemoryRouter initialEntries={options.initialEntries}>{ui}</MemoryRouter>
    </Provider>),
  }
}
