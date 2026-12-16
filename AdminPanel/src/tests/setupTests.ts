import "@testing-library/jest-dom"
import { TextDecoder, TextEncoder } from "node:util"
import { resetApi, expectNoUnexpectedRequests } from "./mocks/api"

Object.assign(globalThis, { TextDecoder, TextEncoder })

beforeEach(() => {
  resetApi()
  localStorage.clear()
  sessionStorage.clear()
})

Object.defineProperties(HTMLDialogElement.prototype, {
  showModal: { configurable: true, value(this: HTMLDialogElement) { this.open = true } },
  close: { configurable: true, value(this: HTMLDialogElement) { this.open = false } },
})

afterEach(expectNoUnexpectedRequests)
