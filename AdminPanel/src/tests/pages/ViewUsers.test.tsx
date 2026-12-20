import { act, screen } from "@testing-library/react"
import ViewUsers from "../../pages/users/ViewUsers"
import { mockApi, unexpectedRequest } from "../mocks/api"
import { renderApp } from "../render"

test("shows loading until an empty user list arrives", async () => {
  let finish!: (response: unknown) => void
  const request = new Promise(resolve => { finish = resolve })
  mockApi((method, url) => url === "/admin/users/view" ? request : unexpectedRequest(method, url))
  renderApp(<ViewUsers />)

  expect(screen.getByRole("status", { name: "Loading users" })).toBeVisible()
  await act(async () => { finish({ data: { data: { users: [], totalUsers: 0, currentPage: 1, totalPages: 1 } } }) })
  expect(await screen.findByText("No records available.")).toBeVisible()
})
