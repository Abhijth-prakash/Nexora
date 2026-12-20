import { act, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { Link, Navigate, Route, Routes, useNavigate } from "react-router-dom"
import Order from "../../pages/orders/Order"
import OrderSuccess from "../../components/OrderSuccess"
import { PaymentRoutes } from "../../components/ProtectedRoutes"
import { setConfirmedOrder } from "../../redux/features/orderSlice"
import type { Baseorder } from "../../utils/baseTypes"
import { mockApi, unexpectedRequest } from "../mocks/api"
import { renderApp } from "../render"

const mockSave = jest.fn()
const mockTable = jest.fn()
const mockText = jest.fn()
jest.mock("jspdf", () => ({ jsPDF: jest.fn(() => ({
  internal: { pageSize: { getWidth: () => 210, getHeight: () => 297 } },
  setFillColor: jest.fn(), rect: jest.fn(), setFont: jest.fn(), setFontSize: jest.fn(),
  setTextColor: jest.fn(), text: mockText, splitTextToSize: (value: string) => value.split("\n"),
  getNumberOfPages: () => 1, setPage: jest.fn(), save: mockSave,
})) }))
jest.mock("jspdf-autotable", () => ({ __esModule: true, default: (...args: unknown[]) => mockTable(...args) }))

const order = {
  _id: "000000000000000000ABCDEF",
  subtotal: 600, discountAmount: 51, totalAmount: 549, paymentStatus: "paid", paymentMethod: "razorpay",
  orderDate: "2026-12-01T06:30:00Z", createdAt: "2026-12-01T06:30:00Z",
  trackingDates: {}, user: "customer",
  address: { fullName: "Changed Recipient", address: "Changed address" },
  deliveryAddress: { fullName: "Original Recipient", address: "12 Original Road", city: "Delhi", state: "Delhi", country: "India", zipCode: "110001" },
  items: [{ _id: "item", name: "Original Runner", product: { name: "Renamed Runner", images: [] },
    color: "Blue", size: "M", quantity: 2, price: 300, finalAmount: 549, discountShare: 51, status: "active" }],
}

function fixture(status: string, paymentMethod = "razorpay") {
  const api = mockApi((method, url) => {
    if (url === "/auth/user") return { data: { user: { _id: "customer" } } }
    if (url === "/users/order") return { data: { orders: [{ ...order, orderStatus: status, paymentMethod,
      paymentStatus: paymentMethod === "cod" && status !== "delivered" ? "cod" : "paid",
      trackingDates: status === "delivered" ? { delivered: "2026-12-02T06:30:00Z" } : {},
    }], currentPage: 1, totalPages: 1, totalOrders: 1, limit: 10 } }
    return unexpectedRequest(method, url)
  })
  renderApp(<Routes><Route path="/users/orders/:orderId" element={<Order />} /></Routes>,
    { initialEntries: [`/users/orders/${order._id}`] })
  return api
}

test.each(["confirmed", "shipped", "out_for_delivery"])("withholds the invoice for a paid %s order", async status => {
  fixture(status)
  await screen.findByText("Renamed Runner", { exact: false })
  expect(screen.queryByRole("button", { name: "Download invoice" })).not.toBeInTheDocument()
})

test("delivered invoice uses order snapshots and discounted totals without a new request", async () => {
  const api = fixture("delivered")
  const button = await screen.findByRole("button", { name: "Download invoice" })
  const requestCount = api.mock.calls.length
  await userEvent.setup().click(button)
  expect(mockSave).toHaveBeenCalledWith(`Nexora-Invoice-${order._id}.pdf`)
  expect(mockTable.mock.calls[0][1].body).toEqual([["Original Runner / Blue / M", "2", "INR 300.00", "INR 51.00", "INR 549.00"]])
  expect(mockTable.mock.calls[1][1].body).toContainEqual(["Delivered items total", "INR 549.00"])
  expect(JSON.stringify(mockText.mock.calls)).toContain("12 Original Road")
  expect(api).toHaveBeenCalledTimes(requestCount)
})

test.each([["cod", "cod", "Amount payable on delivery"], ["razorpay", "paid", "Total paid"], ["wallet", "paid", "Total paid"]])(
  "shows the right %s total and accepts the legacy success URL",
  async (method, status, label) => {
    function LegacyLink() {
      const navigate = useNavigate()
      return <button onClick={() => navigate("/users/payment/sucess")}>Open saved success link</button>
    }
    const { store } = renderApp(<Routes><Route path="/" element={<LegacyLink />} /><Route element={<PaymentRoutes />}>
      <Route path="/users/payment/sucess" element={<Navigate to="/users/payment/success" replace />} />
      <Route path="/users/payment/success" element={<OrderSuccess />} />
    </Route></Routes>, { initialEntries: ["/"] })
    // The success page receives the confirmed order from the corresponding payment flow.
    act(() => { store.dispatch(setConfirmedOrder({ ...order, orderStatus: "confirmed", paymentMethod: method, paymentStatus: status } as unknown as Baseorder)) })
    await userEvent.setup().click(screen.getByRole("button", { name: "Open saved success link" }))
    expect(await screen.findByText(label)).toBeVisible()
  },
)

test.each(["confirmed", "out_for_delivery", "cancelled", "delivered"])(
  "COD invoice eligibility follows delivery for %s", async status => {
    fixture(status, "cod")
    await screen.findByText("Renamed Runner", { exact: false })
    const invoice = screen.queryByRole("button", { name: "Download invoice" })
    if (status === "delivered") expect(invoice).toBeVisible()
    else expect(invoice).not.toBeInTheDocument()
  },
)

test("reopening cached COD details checks for a confirmed collection", async () => {
  const user = userEvent.setup()
  let paid = false
  mockApi((method, url) => {
    if (url === "/auth/user") return { data: { user: { _id: "customer" } } }
    if (url !== "/users/order") return unexpectedRequest(method, url)
    return { data: { orders: [{ ...order, paymentMethod: "cod", paymentStatus: paid ? "paid" : "cod",
      orderStatus: paid ? "delivered" : "out_for_delivery" }], totalPages: 1, currentPage: 1, totalOrders: 1 } }
  })
  const path = "/users/orders/" + order._id
  renderApp(<Routes>
    <Route path="/users/orders/:orderId" element={<><Order /><Link to="/away">Leave</Link></>} />
    <Route path="/away" element={<Link to={path}>Reopen</Link>} />
  </Routes>, { initialEntries: [path] })
  await screen.findAllByText("Collection unconfirmed")
  await user.click(screen.getByText("Leave"))
  paid = true
  await user.click(screen.getByText("Reopen"))
  expect((await screen.findAllByText("Paid")).length).toBeGreaterThan(0)
  expect(screen.queryByText("Collection unconfirmed")).toBeNull()
})

test("the delivered download generates a PDF containing the saved invoice details", async () => {
  const { jsPDF } = jest.requireActual<typeof import("jspdf")>("jspdf")
  const { default: autoTable } = jest.requireActual<typeof import("jspdf-autotable")>("jspdf-autotable")
  const doc = new jsPDF()
  const save = jest.spyOn(doc, "save").mockReturnValue(doc)
  jest.requireMock("jspdf").jsPDF.mockReturnValueOnce(doc)
  mockTable.mockImplementationOnce(autoTable).mockImplementationOnce(autoTable)
  fixture("delivered")
  await userEvent.setup().click(await screen.findByRole("button", { name: "Download invoice" }))
  expect(save).toHaveBeenCalledWith(`Nexora-Invoice-${order._id}.pdf`)
  const pdf = doc.output()
  expect(pdf.startsWith("%PDF-")).toBe(true)
  for (const text of ["Original Runner", "12 Original Road", "INR 549.00"]) expect(pdf).toContain(text)
})
