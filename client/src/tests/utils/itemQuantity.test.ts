import { activeOrderQuantity, itemQuantity } from "../../utils/itemQuantity"

test("counts units in guest and customer carts and excludes cancelled or returned units from active orders", () => {
  const lines = [{ quantity: 2 }, { quantity: 3 }]
  expect(itemQuantity(lines)).toBe(5)
  expect(activeOrderQuantity([...lines, { quantity: 8, status: "cancelled" }, { quantity: 9, status: "returned" }])).toBe(5)
  expect(itemQuantity([{ quantity: 2, status: "cancelled" }])).toBe(2)
})
