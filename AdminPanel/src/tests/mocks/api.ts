import axios, { AxiosError } from "axios"
import type { AxiosAdapter, AxiosResponse } from "axios"

const adapter = jest.fn<ReturnType<AxiosAdapter>, Parameters<AxiosAdapter>>()
axios.defaults.adapter = adapter
const unmatched: string[] = []

export function resetApi() {
  unmatched.length = 0
  adapter.mockReset()
  adapter.mockImplementation(async config => {
    return unexpectedRequest(config.method ?? "", config.url ?? "")
  })
}

export function mockApi(handler: (method: string, url: string, config: Parameters<AxiosAdapter>[0]) => unknown | Promise<unknown>) {
  adapter.mockImplementation(async config => {
    const data = await handler(config.method ?? "get", config.url ?? "", config)
    const response: AxiosResponse = { data, status: 200, statusText: "OK", headers: {}, config }
    if (data instanceof Error) {
      throw new AxiosError(data.message, "ERR_BAD_REQUEST", config, undefined, {
        ...response, status: 400, data: { error: { message: data.message } },
      })
    }
    return response
  })
  return adapter
}

export function unexpectedRequest(method: string, url: string): never {
  const request = `${method} ${url}`
  unmatched.push(request)
  throw new Error(`Unexpected API request: ${request}`)
}

export function expectNoUnexpectedRequests() {
  expect(unmatched).toEqual([])
}
