import { act, fireEvent, screen } from "@testing-library/react"
import Ai from "../../pages/ai/ai"
import socket from "../../utils/socket"
import { UserProfile } from "../../redux/features/userSlice"
import { setCheckoutCoupon } from "../../utils/checkoutAddressDraft"
import { mockApi, unexpectedRequest } from "../mocks/api"
import { renderApp } from "../render"

jest.mock("../../components/ai/MarkdownMessage", () => ({
  __esModule: true,
  default: ({ content }: { content: string }) => <p>{content}</p>,
}))
jest.mock("../../utils/socket", () => {
  const listeners = new Map<string, (...args: unknown[]) => void>()
  return { __esModule: true, default: {
    connected: false,
    active: false,
    connect: jest.fn(),
    disconnect: jest.fn(),
    emit: jest.fn(),
    on: (event: string, callback: (...args: unknown[]) => void) => listeners.set(event, callback),
    off: (event: string) => listeners.delete(event),
    receive: (event: string, ...args: unknown[]) => listeners.get(event)?.(...args),
  } }
})

const fake = socket as unknown as {
  connected: boolean
  active: boolean
  connect: jest.Mock
  auth: { guest: boolean }
  emit: jest.Mock
  receive: (event: string, ...args: unknown[]) => void
}
const customer = { _id: "111111111111111111111111", name: "Test Customer" }
const conversationId = "222222222222222222222222"
const couponId = "333333333333333333333333"

beforeEach(() => {
  fake.connected = false
  fake.active = false
  HTMLDialogElement.prototype.show = function () { this.open = true }
  HTMLDialogElement.prototype.close = function () { this.open = false }
})

async function openChat(authenticated: boolean) {
  mockApi((method, url) => {
    if (url === "/auth/user") return authenticated ? { data: { user: customer } } : new Error("Sign in required")
    if (url === "/users/conversations") return { data: [] }
    return unexpectedRequest(method, url)
  })
  const { store } = renderApp(<Ai />)
  await act(async () => { await store.dispatch(UserProfile()) })
  await screen.findByRole("button", { name: "Find products" })
}

test("a guest chip displays immediately and sends once when the socket connects", async () => {
  await openChat(false)
  expect(fake.auth).toEqual({ guest: true })
  fake.active = true
  const connectionAttempts = fake.connect.mock.calls.length
  const chip = screen.getByRole("button", { name: "Find products" })
  fireEvent.click(chip)
  fireEvent.click(chip)
  expect(screen.getByText("What products are available in Nexora?")).toBeVisible()
  expect(fake.emit).not.toHaveBeenCalled()
  expect(fake.connect).toHaveBeenCalledTimes(connectionAttempts)
  act(() => {
    fake.connected = true
    fake.receive("connect")
    fake.receive("connect")
  })
  expect(fake.emit).toHaveBeenCalledTimes(1)
  expect(fake.emit).toHaveBeenCalledWith("send-message", {
    message: "What products are available in Nexora?", conversationId: null,
  })
  act(() => {
    fake.receive("receive-message", { content: "Here are some products.", conversationId: null })
    fake.receive("ai-typing", false)
  })
  expect(screen.getByText("Here are some products.")).toBeVisible()
})

test("authenticated chip forwards only coupon ID and typed follow-up uses the assigned conversation", async () => {
  await openChat(true)
  setCheckoutCoupon("cart", couponId)
  act(() => { fake.connected = true; fake.receive("connect") })
  expect(fake.auth).toEqual({ guest: false })
  fireEvent.click(screen.getByRole("button", { name: "My cart" }))
  expect(fake.emit).toHaveBeenLastCalledWith("send-message", {
    message: "What is in my cart?", conversationId: null, cartCouponId: couponId,
  })
  act(() => {
    fake.receive("conversation-created", { _id: conversationId, userId: customer._id, title: "My cart" })
    fake.receive("receive-message", { conversationId, content: "Payable before delivery: ₹549" })
    fake.receive("ai-typing", false)
  })
  expect(screen.getByText("Payable before delivery: ₹549")).toBeVisible()
  fireEvent.change(screen.getByRole("textbox", { name: "Message Nexus AI" }), { target: { value: "What is in my cart?" } })
  fireEvent.click(screen.getByRole("button", { name: "Send message" }))
  expect(fake.emit).toHaveBeenLastCalledWith("send-message", {
    message: "What is in my cart?", conversationId, cartCouponId: couponId,
  })
})

test("connection and rate-limit errors leave the composer usable without replay", async () => {
  await openChat(false)
  fireEvent.click(screen.getByRole("button", { name: "Find products" }))
  act(() => fake.receive("connect_error"))
  expect(screen.getByRole("alert")).toHaveTextContent("Could not connect")
  expect(screen.getByRole("textbox", { name: "Message Nexus AI" })).toHaveValue("What products are available in Nexora?")
  act(() => { fake.connected = true; fake.receive("connect") })
  expect(fake.emit).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole("button", { name: "Send message" }))
  act(() => fake.receive("chat-error", "Too many messages. Please try again shortly."))
  expect(screen.getByRole("alert")).toHaveTextContent("Too many messages")
  expect(screen.getByRole("textbox", { name: "Message Nexus AI" })).toBeEnabled()
})
