import { addToGuestCart, getGuestCart, removeFromGuestCart, updateGuestQuantity } from "../../utils/guestCart"

test("merges matching lines within stock, keeps variants separate, and persists quantity changes", () => {
  const shoe = { productId: "runner", variantId: "blue", size: "M", quantity: 2, name: "Runner", image: "", price: 100, stock: 3 }
  const clock = jest.spyOn(Date, "now").mockReturnValueOnce(10).mockReturnValueOnce(20)
  addToGuestCart(shoe)
  addToGuestCart(shoe)
  addToGuestCart({ ...shoe, variantId: "black" })
  const [blue, black] = getGuestCart()
  expect(blue.quantity).toBe(3)
  expect(black.quantity).toBe(2)
  updateGuestQuantity(blue.itemId, 0)
  removeFromGuestCart(black.itemId)
  expect(getGuestCart()).toEqual([{ ...shoe, itemId: "10", quantity: 1 }])
  clock.mockRestore()
})
