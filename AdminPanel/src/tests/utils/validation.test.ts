import { BannerFormSchema, CategorySchema, subCategorySchema, variantValidation } from "../../utils/validation"

test("trims a valid banner title and rejects a non-image upload", () => {
  expect(BannerFormSchema.parse({ title: "  Summer sale  " })).toEqual({ title: "Summer sale" })
  const image = new File(["sample"], "banner.txt", { type: "text/plain" })
  expect(BannerFormSchema.safeParse({ title: "Summer sale", image }).success).toBe(false)
})

test("requires a category name and rejects a blank subcategory name", () => {
  expect(CategorySchema.safeParse({ name: "", description: "Catalog" }).success).toBe(false)
  expect(subCategorySchema.safeParse({ name: "", description: "Catalog" }).success).toBe(false)
})

test("coerces variant form numbers and rejects negative stock", () => {
  const form = { color: "Blue", price: "125", stock: "3", rating: "4" }
  expect(variantValidation.parse(form)).toMatchObject({ price: 125, stock: 3, rating: 4 })
  expect(variantValidation.safeParse({ ...form, stock: "-1" }).success).toBe(false)
})
