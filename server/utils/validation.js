const { normalizePhone, phoneMessage } = require("./phone");
const Joi = require("joi");

const commonPatterns = {
  name: Joi.string()
    .trim()
    .min(2)
    .max(100)
    .required()
    .messages({
      "string.empty": "Name is required",
      "string.min": "Name must be at least {#limit} characters",
      "string.max": "Name cannot exceed {#limit} characters",
      "any.required": "Name is required",
    }),

  email: Joi.string()
    .trim()
    .lowercase()
    .max(254)
    .email()
    .required()
    .messages({
      "string.empty": "Email is required",
      "string.email": "Please provide a valid email address",
      "any.required": "Email is required",
    }),

  password: Joi.string()
    .min(8)
    .max(128)
    .pattern(
      /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]+$/
    )
    .required()
    .messages({
      "string.empty": "Password is required",
      "string.min": "Password must be at least {#limit} characters",
      "string.max": "Password cannot exceed {#limit} characters",
      "string.pattern.base":
        "Password must contain uppercase, lowercase, number and special character",
      "any.required": "Password is required",
    }),

  objectId: Joi.string()
    .length(24)
    .pattern(/^[0-9a-fA-F]{24}$/)
    .messages({
      "string.pattern.base": "Invalid ID",
    }),

  status: Joi.string()
    .valid("active", "banned", "inactive")
    .messages({
      "any.only": "Status must be active, banned, or inactive",
    }),

  otp: Joi.string()
    .length(6)
    .pattern(/^\d{6}$/)
    .required()
    .messages({
      "string.empty": "OTP is required",
      "string.pattern.base": "OTP must be exactly 6 digits",
      "any.required": "OTP is required",
    }),
};

const customMessages = {
  "string.min": "{#label} must be at least {#limit} characters long",
  "string.max": "{#label} cannot exceed {#limit} characters",
  "string.email": "Please provide a valid email address",
  "any.required": "{#label} is required",
  "any.only": "{#label} must be one of: {#valids}",
  "string.pattern.base": "{#label} format is invalid",
};

const registerValidate = Joi.object({
  name: commonPatterns.name,
  email: commonPatterns.email,
  password: commonPatterns.password,
}).required();

const loginValidate = Joi.object({
  email: commonPatterns.email,
 password: Joi.string()
  .min(1)
  .max(128)
  .required()
  .messages({
    "string.empty": "Password is required",
    "any.required": "Password is required",
  })  
}).required();

const OTPValidation = Joi.object({
  email: commonPatterns.email,
  otp: commonPatterns.otp,
}).messages({
  ...customMessages,
  "string.length": "OTP must be exactly 6 digits",
  "string.pattern.base": "OTP must contain only numbers",
  "any.required": "OTP is required",
}).required();

const EmailValidation = Joi.object({
  email:commonPatterns.email
}).required();

const resetPassValidation = Joi.object({
  password:commonPatterns.password,
  token: Joi.string().length(64).pattern(/^[0-9a-f]+$/i).required().messages({
    "any.required": "Reset token is required",
  })
}).required();

const changepasswordValidation = Joi.object({
  currentpassword: Joi.string()
  .min(1)
  .max(128)
  .required()
  .messages({
    "string.empty": "Password is required",
    "any.required": "Password is required",
  }),  
  newpassword:commonPatterns.password
}).required();

const AddressValidation = Joi.object({
  fullName: Joi.string()
    .trim()
    .min(2)
    .max(100)
    .required()
    .messages({
      "string.empty": "Full name is required",
      "string.min": "Full name must be at least 2 characters",
    }),

  phone: Joi.string().trim().required(),

  address: Joi.string()
    .trim()
    .min(5)
    .max(250)
    .required()
    .messages({
      "string.empty": "Address is required",
      "string.min": "Address must be at least 5 characters",
    }),

  city: Joi.string()
    .trim()
    .min(2)
    .max(100)
    .required()
    .messages({
      "string.empty": "City is required",
    }),

  state: Joi.string()
    .trim()
    .min(2)
    .max(100)
    .required()
    .messages({
      "string.empty": "State is required",
    }),

  country: Joi.string()
    .trim()
    .min(2)
    .max(100)
    .required()
    .messages({
      "string.empty": "Country is required",
    }),

  zipCode: Joi.string()
    .trim()
    .min(4)
    .max(12)
    .pattern(/^[a-z0-9]+(?:[ -][a-z0-9]+)*$/i)
    .required()
    .messages({
      "string.empty": "ZIP code is required",
    }),

  type: Joi.string()
    .valid("Home", "Work", "Other")
    .required()
    .messages({
      "any.only": "Type must be Home, Work, or Other",
      "string.empty": "Address type is required",
    }),
}).custom((address, helpers) => {
  const phone = normalizePhone(address.phone, address.country);
  return phone ? { ...address, phone } : helpers.message({ custom: phoneMessage });
}).required();


const ProfileValidation = Joi.object({
  name:commonPatterns.name,
}).required();


const CategoryValidation = Joi.object({
    name: commonPatterns.name,

    description: Joi.string()
        .max(500)
        .trim()
        .allow("")
        .messages({
            "string.max": "Description cannot exceed 500 characters",
        }),

    subCategory: commonPatterns.name
        .optional()
        .allow("")
}).required();


const Idvalidation = commonPatterns.objectId.required();





// Joi precision() rounds during multipart coercion. Reject excess precision instead.
const money = Joi.number().min(0).max(100000000)
  .custom((value, helpers) => /^\d+(?:\.\d{1,2})?$/.test(String(value))
    ? value : helpers.error("money.precision"))
  .messages({ "money.precision": "{{#label}} can have up to two decimal places" });
const productPrice = money.required();
const productStock = Joi.number().integer().min(0).max(1000000).default(0);
const productSizes = Joi.array().items(Joi.string().trim().max(40)).max(50).default([]);
const productRating = Joi.number().min(0).max(5).default(0);
const productColor = Joi.string().trim().max(100);
const productBrand = Joi.string().trim().max(100);

const catalogSku = Joi.string().trim().max(64).allow("");

const productFields = {
  sku: catalogSku,
  name: Joi.string().trim().max(150).required(),
  description: Joi.string().trim().max(10000).required(),
  price: productPrice,
  size: productSizes,
  stock: productStock,
  rating: productRating,
};

const ProductValidation = Joi.object({
  ...productFields,
  brand: productBrand.required(),
  color: productColor.allow(""),
  category: Idvalidation,
  subCategory: Idvalidation,
  visible: Joi.boolean().default(true),
}).required();

const UpdateProductValidation = Joi.object({
  ...productFields,
  brand: productBrand.allow("").default(""),
  color: productColor.allow("").default(""),
  category: commonPatterns.objectId,
  subCategory: commonPatterns.objectId,
}).and("category", "subCategory").required();

const VariantValidation = Joi.object({
  sku: catalogSku,
  color: productColor.required(),
  size: productSizes,
  price: productPrice,
  stock: productStock,
  rating: productRating,
}).required();

const couponFields = {
  code: Joi.string()
    .trim()
    .uppercase()
    .max(50)
    .required(),

  description: Joi.string()
    .trim()
    .max(300)
    .allow("")
    .optional(),

  discountType: Joi.string()
    .valid("percentage", "fixed")
    .required(),

  discountValue: money.positive().required(),
  maxDiscount: money.allow(null).optional(),
  minOrderAmount: money.default(0),

  expiryDate: Joi.date().iso()
    .required(),

  usageLimit: Joi.number()
    .integer()
    .min(1)
    .max(1000000)
    .allow(null)
    .optional(),

  perUserLimit: Joi.number()
    .integer()
    .min(1)
    .max(1000000)
    .default(1),

  applicableCategories: Joi.array()
    .items(commonPatterns.objectId).max(100).unique()
    .default([]),

  isActive: Joi.boolean()
    .default(true),

  isPromoted: Joi.boolean().default(false),
};

const couponValidation = Joi.object({
  ...couponFields,
  discountValue: couponFields.discountValue.when("discountType", {
    is: "percentage",
    then: Joi.number().max(100),
  }),
  maxDiscount: couponFields.maxDiscount.when("discountType", {
    is: "fixed",
    then: Joi.valid(null),
  }),
  expiryDate: couponFields.expiryDate.greater("now"),
}).required();

const updateCouponValidation = Joi.object(couponFields)
  .fork(Object.keys(couponFields), field => field.optional())
  .prefs({ noDefaults: true }).min(1).required();

const RETURN_REASONS = [
  "damaged",
  "wrong_item",
  "defective",
  "not_as_described",
  "size_issue",
  "changed_mind",
  "other",
];

const ReturnValidation = Joi.object({
  orderId: commonPatterns.objectId.trim()
    .required()
    .messages({
      "string.pattern.base": "orderId must be a valid ID",
    }),

  reasonForreturning: Joi.string()
    .valid(...RETURN_REASONS)
    .required(),

  description: Joi.string()
    .trim()
    .max(1000)
    .allow("", null)
    .optional()
    .default(null),
}).required();


const ReviewEligibilityValidation = Joi.object({
  productId: commonPatterns.objectId.trim()
    .required()
    .messages({
      "string.pattern.base": "productId must be a valid ID",
    }),

  variantId: commonPatterns.objectId.trim()
    .allow(null, "")
    .optional()
    .default(null)
    .messages({
      "string.pattern.base": "variantId must be a valid ID",
    }),
}).required();

const ReviewValidation = ReviewEligibilityValidation.keys({
  rating: Joi.number().integer().min(1).max(5).required().messages({
    "number.base": "rating must be a number",
    "number.integer": "rating must be a whole number",
    "number.min": "rating must be at least 1",
    "number.max": "rating cannot be more than 5",
  }),

  review: Joi.string()
    .trim()
    .max(2000)
    .allow("", null)
    .optional()
    .default(null)
    .messages({
      "string.max": "review cannot be more than 2000 characters",
    }),
}).required();



const GetReviewsValidation = ReviewEligibilityValidation.keys({
  page: Joi.number().integer().min(1).max(10000).default(1),

  limit: Joi.number().integer().min(1).max(50).default(10),
}).required();



const UpdateReviewValidation = Joi.object({
    rating: Joi.number().integer().min(1).max(5).required().messages({
    "number.base": "rating must be a number",
    "number.integer": "rating must be a whole number",
    "number.min": "rating must be at least 1",
    "number.max": "rating cannot be more than 5",
  }),

  review: Joi.string()
    .trim()
    .max(2000)
    .allow("", null)
    .optional()
    .default(null)
    .messages({
      "string.max": "review cannot be more than 2000 characters",
    }),

}).required();

const bannerTitle = Joi.string().trim().min(2).max(100);

const BannerValidation = Joi.object({
  title: bannerTitle.required(),
  isVisible: Joi.boolean().default(true),
}).required();

const UpdateBannerValidation = Joi.object({
  title: bannerTitle.optional(),
}).required();

const BannerVisibilityValidation = Joi.object({
  isVisible: Joi.boolean().required(),
}).required();

module.exports = {
  BannerValidation,
  UpdateBannerValidation,
  BannerVisibilityValidation,
  registerValidate,
  OTPValidation,
  loginValidate,
  EmailValidation,
  resetPassValidation,
  AddressValidation,
  changepasswordValidation,
  ProfileValidation,
  EmailChangeValidation: Joi.object({ email: commonPatterns.email, currentpassword: Joi.string().max(256) }).required(),
  CategoryValidation,
  Idvalidation,
  ProductValidation,
  UpdateProductValidation,
  VariantValidation,
  couponValidation,
  ReturnValidation,
  ReviewValidation,
  ReviewEligibilityValidation,
  GetReviewsValidation,
  UpdateReviewValidation,
  updateCouponValidation,
  commonPatterns,
};
