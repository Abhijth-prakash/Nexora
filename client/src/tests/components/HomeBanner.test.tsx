import { fireEvent, screen } from "@testing-library/react"
import HomeBanner from "../../components/HomeBanner"
import { mockApi, unexpectedRequest } from "../mocks/api"
import { renderApp } from "../render"

test("horizontal swipes cycle banners while taps, vertical scrolling and cancelled touches leave the slide alone", async () => {
  mockApi((method, url) => url === "/users/banners" ? {
    data: ["First", "Second", "Third"].map(title => ({ _id: title, title, image: { url: `/${title}.webp` } })),
  } : unexpectedRequest(method, url))
  renderApp(<HomeBanner />)
  const hero = await screen.findByRole("region", { name: "Featured promotions" })
  const swipe = (dx: number, dy: number, cancel = false) => {
    const image = screen.getByRole("img")
    fireEvent.touchStart(image, { touches: [{ clientX: 120, clientY: 120 }] })
    if (cancel) fireEvent.touchCancel(image)
    fireEvent.touchEnd(image, { changedTouches: [{ clientX: 120 + dx, clientY: 120 + dy }] })
  }
  fireEvent.click(screen.getByRole("button", { name: "Pause automatic slideshow" }))
  swipe(10, 0)
  swipe(-50, 90)
  swipe(80, 0, true)
  expect(screen.getByRole("img")).toHaveAttribute("alt", "First")
  swipe(90, 10)
  expect(screen.getByRole("img")).toHaveAttribute("alt", "Third")
  swipe(-90, 0)
  expect(screen.getByRole("button", { name: "Go to banner 1" })).toHaveAttribute("aria-current", "true")
  fireEvent.keyDown(hero, { key: "ArrowRight" })
  expect(screen.getByRole("img")).toHaveAttribute("alt", "Second")
})
