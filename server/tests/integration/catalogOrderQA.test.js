const { Types } = require("mongoose");
const Product = require("../../models/Product");
const Review = require("../../models/Review");
const Order = require("../../models/Order");
const { Category, Subcategory } = require("../../models/Category");
const UserproductService = require("../../services/UserproductService");
const OrderService = require("../../services/Orderservice");
const CartService = require("../../services/cartService");
const { mongoFixture } = require("../setup/mongo");
require("../../models/Return");

mongoFixture();

async function makeProduct(data) {
  return Product.create({
    name: "Fixture", description: "Fixture", brand: "Alpha", price: 100, stock: 10,
    category: new Types.ObjectId(), subCategory: new Types.ObjectId(), ...data,
  });
}

test("facets respect visibility and scope and match prices above ₹10,000 with OR brands and stable paging", async () => {
  const category = await Category.create({ name: "QA catalog" });
  const sub = await Subcategory.findOne({ category: category._id });
  const hiddenSub = await Subcategory.create({ name: "Hidden QA", category: category._id, isVisible: false });
  const scope = { category: category._id, subCategory: sub._id };
  const alpha = await makeProduct({ ...scope, name: "Alpha variant", price: 5000, variants: [{ price: 86999, stock: 5 }] });
  await makeProduct({ ...scope, name: "Beta standard", brand: "Beta", price: 45999 });
  await makeProduct({ ...scope, brand: "Gamma", price: 1000 });
  await makeProduct({ ...scope, brand: "Hidden Product", visible: false, price: 999999 });
  await makeProduct({ ...scope, subCategory: hiddenSub._id, brand: "Hidden Category", price: 999999 });
  await makeProduct({ brand: "Outside", price: 999999 });
  expect(await UserproductService.getCatalogFacets(category.id, sub.id)).toEqual({
    minPrice: 1000, maxPrice: 86999, brands: ["Alpha", "Beta", "Gamma"],
  });
  const query = (page, min, max) => UserproductService.getProducts(1, category.id, page, sub.id, "", ["Alpha", "Beta"], min, max, "high");
  expect(await query(1, 40000, 86999)).toMatchObject([{ name: "Alpha variant", catalogPrice: 86999, catalogVariantId: alpha.variants[0]._id }]);
  expect(await query(2, 40000, 86999)).toMatchObject([{ name: "Beta standard", catalogPrice: 45999 }]);
  expect(await query(1, 6000, 10000)).toEqual([]);
  await makeProduct({ ...scope, name: "Free offer", price: 0 });
  const free = await UserproductService.getProducts(12, category.id, 1, sub.id, "", [], 0, 0, "", true);
  expect(free.map(product => product.name)).toEqual(["Free offer"]);
});

test("catalog lists and details ignore legacy ratings and reflect created and edited reviews", async () => {
  const product = await makeProduct({ rating: 4.9, numReviews: 99, variants: [{ price: 200, stock: 2, rating: 4 }] });
  const variant = product.variants[0];
  const detail = () => UserproductService.getProductByid(product.id);
  expect(await detail()).toMatchObject({ rating: 0, numReviews: 0, variants: [{ rating: 0, numReviews: 0 }] });

  const customer = new Types.ObjectId();
  await Order.create({
    user: customer, address: new Types.ObjectId(), subtotal: 200, totalAmount: 200,
    orderStatus: "delivered", paymentStatus: "paid", items: [
      { product: product._id, variantId: variant._id, price: 200, quantity: 1, finalAmount: 200 },
    ],
  });
  const review = await UserproductService.createReview(customer, { productId: product.id, variantId: variant.id, rating: 3 });
  expect(await detail()).toMatchObject({ rating: 3, numReviews: 1, variants: [{ rating: 3, numReviews: 1 }] });
  await UserproductService.updateReview(customer, review.id, { rating: 2 });
  expect(await detail()).toMatchObject({ rating: 2, numReviews: 1 });
  await Review.findOneAndDelete({ _id: review._id });
  expect(await detail()).toMatchObject({ rating: 0, numReviews: 0 });
});

test("matches displayed order references and full IDs within the current customer only", async () => {
  const user = new Types.ObjectId();
  const product = await makeProduct();
  const fields = { address: new Types.ObjectId(), subtotal: 100, totalAmount: 100,
    orderStatus: "confirmed", paymentStatus: "paid", items: [{ product: product._id, price: 100, quantity: 1, finalAmount: 100 }] };
  const own = await Order.create({ ...fields, _id: "1111111111111111a1b2c3d4", user });
  const other = await Order.create({ ...fields, _id: "2222222222222222a1b2c3d4", user: new Types.ObjectId() });
  for (const query of ["#A1B2C3D4", "a1b2c3d4", own.id, "#" + own.id]) {
    const result = await OrderService.getOrders(String(user), 1, query);
    expect(result.orders.map(order => String(order._id))).toEqual([own.id]);
  }
  expect((await OrderService.getOrders(user, 1, other.id)).totalOrders).toBe(0);
});

test("merging two cart lines reports their combined unit quantity and subsequent edits update it", async () => {
  const user = new Types.ObjectId();
  const shirt = await makeProduct({ name: "Shirt" });
  const watch = await makeProduct({ name: "Watch" });
  await CartService.mergeGuestCart(user, [{ productId: shirt.id, quantity: 2 }, { productId: watch.id, quantity: 3 }]);
  const cart = await CartService.getCart(user);
  expect(cart.items).toHaveLength(2);
  expect(cart.totalItems).toBe(5);
  const first = cart.items.find(item => String(item.productId) === shirt.id);
  const updated = await CartService.updateCartItem(user, first._id, 4);
  expect(updated.totalItems).toBe(7);
});
