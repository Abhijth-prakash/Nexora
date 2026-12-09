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
});

const loginValidate = Joi.object({
  email: commonPatterns.email,
 password: Joi.string()
  .min(1)
  .required()
  .messages({
    "string.empty": "Password is required",
    "any.required": "Password is required",
  })  
})

const OTPValidation = Joi.object({
  email: commonPatterns.email,
  otp: commonPatterns.otp,
}).messages({
  ...customMessages,
  "string.length": "OTP must be exactly 6 digits",
  "string.pattern.base": "OTP must contain only numbers",
  "any.required": "OTP is required",
});

const EmailValidation = Joi.object({
  email:commonPatterns.email
})

const resetPassValidation = Joi.object({
  password:commonPatterns.password,
  token: Joi.string().required().messages({
    "any.required": "Reset token is required",
  })
})

const changepasswordValidation = Joi.object({
  currentpassword: Joi.string()
  .min(1)
  .required()
  .messages({
    "string.empty": "Password is required",
    "any.required": "Password is required",
  }),  
  newpassword:commonPatterns.password
})

const AddressValidation = Joi.object({
  fullName: Joi.string()
    .min(2)
    .required()
    .messages({
      "string.empty": "Full name is required",
      "string.min": "Full name must be at least 2 characters",
    }),

  phone: Joi.string()
    .min(10)
    .max(15)
    .required()
    .messages({
      "string.empty": "Phone number is required",
      "string.min": "Phone number must be at least 10 digits",
      "string.max": "Phone number cannot exceed 15 digits",
    }),

  address: Joi.string()
    .min(5)
    .required()
    .messages({
      "string.empty": "Address is required",
      "string.min": "Address must be at least 5 characters",
    }),

  city: Joi.string()
    .min(2)
    .required()
    .messages({
      "string.empty": "City is required",
    }),

  state: Joi.string()
    .min(2)
    .required()
    .messages({
      "string.empty": "State is required",
    }),

  country: Joi.string()
    .min(2)
    .required()
    .messages({
      "string.empty": "Country is required",
    }),

  zipCode: Joi.string()
    .min(4)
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
})


const ProfileValidation = Joi.object({
  name:commonPatterns.name,
  email:commonPatterns.email,
})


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
});


const Idvalidation = Joi.string().required();





const ProductValidation = Joi.object({
    name: Joi.string().trim().required().messages({
        "string.empty": "Product name is required",
        "any.required": "Product name is required",
    }),

    description: Joi.string().trim().required().messages({
        "string.empty": "Product description is required",
        "any.required": "Product description is required",
    }),
   brand: Joi.string().trim().required().messages({
    "string.empty": "Brand name is required",
    "any.required": "Brand name is required",
}),
    color: Joi.string().trim().allow(""),

   category: Joi.string().hex().length(24).required().messages({
    "string.empty": "Category ID is required",
    "string.hex": "Invalid category ID",
    "string.length": "Category ID must be a valid MongoDB ObjectId",
    "any.required": "Category ID is required",
}),

subCategory: Joi.string().hex().length(24).required().messages({
    "string.empty": "Subcategory ID is required",
    "string.hex": "Invalid subcategory ID",
    "string.length": "Subcategory ID must be a valid MongoDB ObjectId",
    "any.required": "Subcategory ID is required",
}),

    visible: Joi.boolean().default(true),

    price: Joi.number().min(0).required().messages({
        "number.base": "Price must be a number",
        "number.min": "Price cannot be negative",
        "any.required": "Price is required",
    }),

   size: Joi.array()
  .items(Joi.string().trim())
  .optional()
  .default([]),

    stock: Joi.number().min(0).default(0),
    rating: Joi.number().min(0).max(5).default(0),

});



const UpdateProductValidation = Joi.object({
  name: Joi.string().trim().required().messages({
    "string.empty": "Product name is required",
    "any.required": "Product name is required",
  }),

  description: Joi.string().trim().required().messages({
    "string.empty": "Product description is required",
    "any.required": "Product description is required",
  }),

  price: Joi.number().min(0).required().messages({
    "number.base": "Price must be a number",
    "number.min": "Price cannot be negative",
    "any.required": "Price is required",
  }),

  size: Joi.array()
    .items(Joi.string().trim())
    .default([]),

  stock: Joi.number().min(0).default(0),

  color: Joi.string().trim().allow("").default(""),

  brand: Joi.string().trim().allow("").default(""),

  rating: Joi.number().min(0).max(5).default(0),
});



const VariantValidation = Joi.object({
  color: Joi.string().trim().required(),

  size: Joi.array().items(Joi.string()).optional().default([]),

  price: Joi.number().min(0).required(),

  stock: Joi.number().min(0).optional().default(0),

  rating: Joi.number().min(0).max(5).required().default(0),
});




const couponValidation = Joi.object({
  code: Joi.string()
    .trim()
    .uppercase()
    .required(),

  description: Joi.string()
    .trim()
    .max(300)
    .optional(),

  discountType: Joi.string()
    .valid("percentage", "fixed")
    .required(),

  discountValue: Joi.number()
    .positive()
    .required(),

  maxDiscount: Joi.number()
    .min(0)
    .allow(null)
    .optional(),

  minOrderAmount: Joi.number()
    .min(0)
    .default(0),

  expiryDate: Joi.date()
    .required(),

  usageLimit: Joi.number()
    .integer()
    .min(1)
    .allow(null)
    .optional(),

  perUserLimit: Joi.number()
    .integer()
    .min(1)
    .default(1),

  applicableCategories: Joi.array()
    .items(Joi.string().hex().length(24))
    .default([]),

  isActive: Joi.boolean()
    .default(true),
}).custom((value, helpers) => {
  if (
    value.discountType === "percentage" &&
    value.discountValue > 100
  ) {
    return helpers.error("any.invalid", {
      message: "Percentage discount cannot exceed 100",
    });
  }

  if (
    value.discountType === "fixed" &&
    value.maxDiscount != null
  ) {
    return helpers.error("any.invalid", {
      message: "maxDiscount is only applicable to percentage coupons",
    });
  }

  return value;
});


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
  orderId: Joi.string()
    .trim()
    .pattern(/^[0-9a-fA-F]{24}$/)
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
});


const ReviewEligibilityValidation = Joi.object({
  productId: Joi.string()
    .trim()
    .pattern(/^[0-9a-fA-F]{24}$/)
    .required()
    .messages({
      "string.pattern.base": "productId must be a valid ID",
    }),

  variantId: Joi.string()
    .trim()
    .pattern(/^[0-9a-fA-F]{24}$/)
    .allow(null, "")
    .optional()
    .default(null)
    .messages({
      "string.pattern.base": "variantId must be a valid ID",
    }),

});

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
});



const GetReviewsValidation = Joi.object({
  productId: Joi.string()
    .trim()
    .pattern(/^[0-9a-fA-F]{24}$/)
    .required()
    .messages({
      "string.pattern.base": "productId must be a valid ID",
    }),

  variantId: Joi.string()
    .trim()
    .pattern(/^[0-9a-fA-F]{24}$/)
    .allow(null, "")
    .optional()
    .default(null)
    .messages({
      "string.pattern.base": "variantId must be a valid ID",
    }),

  page: Joi.number().integer().min(1).default(1),

  limit: Joi.number().integer().min(1).max(50).default(10),
});



UpdateReviewValidation= Joi.object({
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

})

module.exports = {
  registerValidate,
  OTPValidation,
  loginValidate,
  EmailValidation,
  resetPassValidation,
  AddressValidation,
  changepasswordValidation,
  ProfileValidation,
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
  UpdateReviewValidation
};