import "@testing-library/jest-dom"
import { TextDecoder, TextEncoder } from "node:util"
import { resetApi, expectNoUnexpectedRequests } from "./mocks/api"

Object.assign(globalThis, { TextDecoder, TextEncoder })

beforeEach(() => {
  resetApi()
  localStorage.clear()
  sessionStorage.clear()
})

Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
  configurable: true,
  value() {},
})

afterEach(expectNoUnexpectedRequests)
