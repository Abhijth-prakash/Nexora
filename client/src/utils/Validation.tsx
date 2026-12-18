import { normalizePhone, phoneMessage } from "./phone"
import { z } from "zod";

type RegisterData = {
  name: string;
  email: string;
  password: string;
  confirmpassword: string;
};

type RegisterRequest = {
  name: string;
  email: string;
  password: string;
};

export const registerSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Name must be at least 2 characters")
      .max(100, "Name cannot exceed 100 characters"),

    email: z
      .string()
      .trim()
      .toLowerCase()
      .email("Please provide a valid email address"),

    password: z
      .string()
      .min(8, "Password must be at least 8 characters")
      .max(128, "Password cannot exceed 128 characters")
      .regex(
        /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]+$/,
        "Password must contain uppercase, lowercase, number and special character"
      ),

    confirmpassword: z
      .string()
      .min(8, "Confirm password must be at least 8 characters")
      .max(128, "Confirm password cannot exceed 128 characters"),
  })
  .refine((data) => data.password === data.confirmpassword, {
    message: "Passwords don't match",
    path: ["confirmpassword"],
  });

  export const OtpValidate = z.object({
  otp: z
    .string()
    .length(6, "OTP must be exactly 6 digits")
    .regex(/^\d{6}$/, "OTP must contain only numbers"),
})

export type OtpForm = z.infer<typeof OtpValidate>

export const LoginSchema = z.object({
      email: z
      .string()
      .trim()
      .toLowerCase()
      .email("Please provide a valid email address"),

  password: z
    .string()
    .min(1, "Password is required"),
})

export type LoginData = z.infer<typeof LoginSchema>

export const forgetpassSchema = z.object({
  email: z
      .string()
      .trim()
      .toLowerCase()
      .email("Please provide a valid email address"),

})

export type forgetpassDAta = z.infer<typeof forgetpassSchema>

export const passwordSchema = z.object({

    password: z
      .string()
      .min(8, "Password must be at least 8 characters")
      .max(128, "Password cannot exceed 128 characters")
      .regex(
        /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]+$/,
        "Password must contain uppercase, lowercase, number and special character"
      ),

    confirmpassword: z
      .string()
      .min(8, "Confirm password must be at least 8 characters")
      .max(128, "Confirm password cannot exceed 128 characters"),
  })
  .refine((data) => data.password === data.confirmpassword, {
    message: "Passwords don't match",
    path: ["confirmpassword"],
  });

  export type passwordData = z.infer<typeof passwordSchema>


export type { RegisterData, RegisterRequest };


export const AddressSchema = z.object({
  fullName: z.string().min(2, "Full name is required"),

  phone: z.string(),

  address: z.string().min(5, "Address is required"),

  city: z.string().min(2, "City is required"),

  state: z.string().min(2, "State is required"),

  country: z.string().min(2, "Country is required"),

  zipCode: z.string().min(4, "ZIP code is required"),

  type: z.string().min(1, "Address type is required"),
}).transform((address, context) => {
  const phone = normalizePhone(address.phone, address.country)
  if (!phone) {
    context.addIssue({ code: "custom", path: ["phone"], message: phoneMessage })
    return z.NEVER
  }
  return { ...address, phone }
})

export type AddressFormData = z.infer<typeof AddressSchema>

export type Addressid = string

export type Email = string


export const ChangepassValidation = z.object({
    currentpassword: z
    .string()
    .min(1, "Password is required"),

      newpassword: z
      .string()
      .min(8, "Password must be at least 8 characters")
      .max(128, "Password cannot exceed 128 characters")
      .regex(
        /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]+$/,
        "Password must contain uppercase, lowercase, number and special character"
      ),

    confirmpassword: z
      .string()
      .min(8, "Confirm password must be at least 8 characters")
      .max(128, "Confirm password cannot exceed 128 characters"),
  })
  .refine((data) => data.newpassword === data.confirmpassword, {
    message: "Passwords don't match",
    path: ["confirmpassword"],
})


export type ChangePassData = z.infer<typeof ChangepassValidation>

export type passData = {
  currentpassword:string,
  newpassword:string
}

export const ProfileSchema = z.object({

    name: z
      .string()
      .trim()
      .min(2, "Name must be at least 2 characters")
      .max(100, "Name cannot exceed 100 characters"),

    email: z
      .string()
      .trim()
      .toLowerCase()
      .email("Please provide a valid email address"),

})


export type ProfileData = z.infer<typeof ProfileSchema>




export const ReviewSchema = z.object({
  review: z
    .string()
    .trim()
    .min(5, "Review must be at least 5 characters")
    .max(500, "Review cannot exceed 500 characters"),

  rating: z.coerce
    .number({ error: "Rating must be a number" })
    .int("Rating must be a whole number")
    .min(1, "Rating must be at least 1")
    .max(5, "Rating cannot exceed 5"),
})
export const concernTypes = [
  "General Inquiry", "Order Related", "Payment Issue", "Delivery Issue",
  "Return and Refund", "Product Inquiry", "Account Issue", "Technical Issue", "Other",
] as const

export const ContactSchema = z.object({
  username: z.string().trim().min(1, "Enter your full name").max(100, "Use 100 characters or fewer"),
  email: z.string().trim().max(254).email("Enter a valid email address"),
  concernType: z.string().refine(value => concernTypes.some(type => type === value), "Choose a concern type"),
  message: z.string().trim().min(10, "Enter at least 10 characters").max(1000, "Use 1000 characters or fewer"),
})

export type ContactFormData = z.infer<typeof ContactSchema>
