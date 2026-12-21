const Joi = require("joi");
const { MAX_CANDIDATES, MAX_SUGGESTIONS } = require("./catalogSearchLimits");
const { commonPatterns, Idvalidation } = require("./validation");

const { objectId, otp } = commonPatterns;
const optionalId = objectId.allow("", null);
const selectionId = objectId.allow("");
const page = Joi.number().integer().min(1).max(10000).default(1);
const pageSize = Joi.number().integer().min(1).max(50);
const search = Joi.string().trim().max(120).allow("").default("");
const money = Joi.number().min(0).max(100000000);
const quantity = Joi.number().integer().min(1).max(1000000);
const size = Joi.string().max(40).allow("", null);
const productSelection = { productId: Idvalidation, variantId: objectId.allow(null).empty(""), size };
const cartItem = Joi.object({ ...productSelection, quantity: quantity.default(1) }).required();
const orderSelection = {
  couponId: optionalId,
  isBuyNow: Joi.boolean(),
  buyNowItem: cartItem.optional().allow(null),
};
const orderStatuses = ["confirmed", "shipped", "out_for_delivery", "delivered", "cancelled",
  "return_requested", "returned"];
const payments = ["pending", "paid", "failed", "partially_refunded", "refunded", "cod"];
const paymentOrder = Joi.string().pattern(/^order_[a-z0-9]+$/i).max(80);
const paymentId = Joi.string().pattern(/^pay_[a-z0-9]+$/i).max(80);
const optionalNote = Joi.string().trim().max(1000).allow("", null);
const chatMessage = Joi.string().trim().max(2000);
const maximumPrice = minimum => money.when(minimum, {
  is: Joi.number().positive().required(),
  then: money.min(Joi.ref(minimum)).allow(0),
});

module.exports = {
  idQuery: Joi.object({ id: Idvalidation }),
  idBody: Joi.object({ id: Idvalidation }).required(),
  userIdBody: Joi.object({ userId: Idvalidation }).required(),
  createSubcategoryBody: Joi.object({ name: commonPatterns.name.required() }).required(),
  updateSubcategoryBody: Joi.object({
    name: commonPatterns.name.optional(),
    isVisible: Joi.boolean().strict(),
  }).min(1).required(),
  couponUsageQuery: Joi.object({ page, limit: pageSize.default(10) }),
  subcategoryParams: Joi.object({ id: Idvalidation, subId: Idvalidation }).required(),
  variantParams: Joi.object({ id: Idvalidation, variantId: Idvalidation }).required(),
  orderItemParams: Joi.object({ orderId: Idvalidation, itemId: Idvalidation }).required(),
  wishlistBody: Joi.object({ productId: Idvalidation, variantId: objectId.allow(null) }).required(),
  wishlistItemParams: Joi.object({ itemId: Idvalidation }).required(),
  wishlistProductParams: Joi.object({ productId: Idvalidation }).required(),
  wishlistStatusQuery: Joi.object({ variantId: objectId.allow(null) }),
  wishlistQuery: Joi.object({ page: Joi.number().integer().min(1).max(10000), limit: pageSize }).with("page", "limit"),
  walletQuery: Joi.object({ page, limit: pageSize.default(10) }),
  couponQuery: Joi.object({ page, limit: pageSize.default(10), search,
    filter: Joi.string().valid("", "active", "inactive").default("") }),
  adminUsersQuery: Joi.object({ page, search, filter: Joi.string().valid("", "verified", "active", "banned") }),
  adminBannersQuery: Joi.object({ page, limit: pageSize.default(8), search,
    filter: Joi.string().valid("", "visible", "notvisible").default("") }),
  adminCategoriesQuery: Joi.object({ page, search, filter: Joi.string().valid("", "visible", "notvisible") }),
  adminProductsQuery: Joi.object({ page, search, sort: Joi.string().valid("", "low", "high"), filter: selectionId }),
  categoriesQuery: Joi.object({ limit: pageSize.default(6) }),
  catalogSuggestionsQuery: Joi.object({
    q: Joi.string().trim().min(2).max(80).pattern(/^[^\x00-\x1f\x7f]*$/).required(),
    limit: Joi.number().integer().min(1).max(MAX_SUGGESTIONS).default(8),
    page: Joi.number().integer().min(1).max(MAX_CANDIDATES / MAX_SUGGESTIONS).default(1),
    category: selectionId,
    subCategory: selectionId,
    sort: Joi.string().valid("", "low", "high", "new"),
  }),
  catalogFacetsQuery: Joi.object({ slug: selectionId, subCategory: selectionId, category: selectionId }),
  productsQuery: Joi.object({
    q: Joi.string().trim().max(80).pattern(/^[^\x00-\x1f\x7f]*$/).allow(""),
    limit: pageSize.default(12), page, slug: selectionId, subCategory: selectionId, category: selectionId,
    brand: Joi.string().max(2000).allow("").custom((value, helpers) => {
      const brands = value.split(",");
      if (brands.length > 20 || brands.some(brand => !brand.trim() || brand.length > 100)) {
        return helpers.error("any.invalid");
      }
      return value;
    }),
    minprice: money,
    maxprice: maximumPrice("minprice"),
    freeOnly: Joi.boolean().valid(true).when("minprice", {
      is: Joi.number().positive().required(), then: Joi.forbidden(),
    }).when("maxprice", {
      is: Joi.number().positive().required(), then: Joi.forbidden(),
    }),
    sort: Joi.string().valid("", "low", "high", "new"),
  }),
  cartItem,
  cartMerge: Joi.object({ items: Joi.array().items(cartItem.optional()).max(100).required() }).required(),
  cartQuantity: Joi.object({ quantity: quantity.min(0).required() }).required(),
  stockValidation: Joi.object({ buyNowItem: orderSelection.buyNowItem }).default({}),
  checkoutSummaryBody: Joi.object(orderSelection).default({}),
  checkoutSummaryQuery: Joi.object({
    couponId: optionalId, isBuyNow: Joi.boolean(), productId: objectId, variantId: optionalId,
    quantity, size,
  }),
  generateOrder: Joi.object({
    ...orderSelection, addressId: Idvalidation,
    buyNowItem: orderSelection.buyNowItem.when("isBuyNow", {
      is: true, then: cartItem.invalid(null),
    }),
  }).required(),
  orderIdBody: Joi.object({ orderId: Idvalidation }).required(),
  orderSearch: Joi.object({ page, search }),
  adminReport: Joi.object({
    view: Joi.string().valid("dashboard", "sales").required(),
    start: Joi.string().length(10), end: Joi.string().length(10),
  }).and("start", "end"),
  adminOrdersQuery: Joi.object({ page, limit: pageSize.default(5), search,
    status: Joi.string().valid("", "payment_pending", ...orderStatuses).default(""),
    payment: Joi.string().valid("", ...payments).default("") }),
  codCollection: Joi.object({ collected: Joi.boolean().strict().valid(true).required() }).required(),
  orderStatus: Joi.object({ status: Joi.string().valid(...orderStatuses).required() }).required(),
  cancellation: Joi.object({ cancelReason: Joi.string().trim().max(1000).required() }).required(),
  razorpayVerification: Joi.object({
    razorpay_order_id: paymentOrder.required(),
    razorpay_payment_id: paymentId.required(),
    razorpay_signature: Joi.string().pattern(/^[0-9a-f]{64}$/).required(),
    paymentMethod: Joi.string().valid("razorpay"),
    orderId: objectId,
  }).required(),
  paymentFailure: Joi.object({
    orderId: objectId, razorpayOrderId: paymentOrder, razorpayPaymentId: paymentId,
    error: Joi.object({ code: optionalNote, description: optionalNote, reason: optionalNote }),
  }).or("orderId", "razorpayOrderId").required(),
  codOtp: Joi.object({ orderId: Idvalidation, otp }).required(),
  couponPreview: Joi.object({
    couponID: objectId,
    code: Joi.string().trim().uppercase().max(50),
    buyNowItem: cartItem.optional(),
    subtotal: Joi.number().min(0),
    category: Joi.array().items(objectId).max(1000),
  }).xor("couponID", "code").required(),
  returnStatus: Joi.object({
    status: Joi.string().valid("approved", "rejected", "pickup_scheduled", "picked_up", "received").required(),
    adminNote: optionalNote.max(500),
    rejectionReason: optionalNote.max(500).when("status", { is: "rejected", then: Joi.string().invalid("", null).required() }),
  }).required(),
  createConversation: Joi.object({ firstMessage: chatMessage.allow("").default("") }).default({ firstMessage: "" }),
  renameConversation: Joi.object({ title: Joi.string().trim().max(100).required() }).required(),
  chatPayload: Joi.object({ message: chatMessage.required(), conversationId: objectId.allow(null).default(null), cartCouponId: objectId }).required(),
  aiToolArguments: {
    get_products: Joi.object({
      category: selectionId, subCategory: selectionId, brands: Joi.array().items(Joi.string().max(100)).max(10),
      minPrice: money, maxPrice: maximumPrice("minPrice"), sort: Joi.string().valid("low", "high", "new"),
    }).required(),
    get_product_details: Joi.object({ productId: Idvalidation }).required(),
    get_product_reviews: Joi.object({ productId: Idvalidation }).required(),
    get_categories: Joi.object({}).required(),
    get_customer_orders: Joi.object({
      page: Joi.number().integer().min(1).max(100),
      reference: Joi.string().pattern(/^#?(?:[a-f0-9]{8}|[a-f0-9]{24})$/i),
      productName: Joi.string().trim().min(2).max(100),
      status: Joi.string().valid(...orderStatuses),
      from: Joi.string().isoDate(), to: Joi.string().isoDate(),
    }).required(),
    check_order_cancellation_eligibility: Joi.object({
      orderId: Idvalidation, requestConfirmation: Joi.boolean(), reason: Joi.string().trim().min(1).max(500),
    }).required(),
    cancel_order: Joi.object({ orderId: Idvalidation }).required(),
    get_my_orders: Joi.object({ page: page.max(1000) }).required(),
    get_my_cart: Joi.object({}).required(),
    get_wallet_balance: Joi.object({}).required(),
    get_wallet_transactions: Joi.object({ page: page.max(1000), limit: pageSize.max(10) }).required(),
  },
};
