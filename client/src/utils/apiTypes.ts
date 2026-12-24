import type { BaseUser, BaseAddress, Basecategory, BaseProduct, BaseCartItem, BaseCoupon, Baseorder, BaseWallet, WalletTransaction, WalletPagination, BaseReturn, BaseReview, BaseConversation, BaseMessage, AIProductCardData } from "./baseTypes";

export type ApiResponse<T> = {
  success: boolean
  message: string
  data: T
}

export type RegisterRes = { user: BaseUser }
export type VerifyOtpResponse = {
  user: BaseUser
  expiresIn: string
  verification: { emailVerified: boolean; verifiedAt: string }
}
export type VerifyOtpRequest = { otp: string; email: string }
export type LoginResponse = { user: BaseUser }
export type profileResponse = { user: BaseUser }
export type LogoutResponse = null
export type ForgetpassResponse = null
export type Resetpass = { token: string | null; password: string }
export type resetpassResponse = null
export type AddressResponse = { address: BaseAddress[] }
export type addAddressResponse = null
export type deleteAddressResponse = null
export type updateAddressResponse = null
export type resendOtpResponse = null
export type changepasswordresponse = null
export type editProfileResponse = null
export type categoryresponse = Basecategory[]
export type productResponse = BaseProduct[]
export type getProductbyID = BaseProduct

export type CategoryTreeItem = {
  isVisible?: boolean
  _id: string
  name: string
  slug: string
  subCategories: { _id: string; name: string; slug: string }[]
}
export type addtoCartResponse = null

export type AddToCartPayload = {
  productId: string;
  variantId?: string | null;
  size?: string | null;
  quantity?: number;
}
export type CartResponse = {
  items: BaseCartItem[];
  totalItems: number;
  subtotal: number;
};
export type MergeCartResponse = {
  skippedItems: { productId: string; reason: string; }[];
};
export type CouponResponse = BaseCoupon[]
export type CouponPreview = ({ couponID: string; code?: never } | { code: string; couponID?: never }) & {
  buyNowItem?: Pick<BuyNowPayload, "productId" | "variantId" | "size" | "quantity">
}
export type CouponValidationResponse = {
  coupon: {
    _id: string;
    code: string;
    discountType: "percentage" | "fixed";
    discountValue: number;
    maxDiscount: number | null;
  };
  discount: number;
  finalAmount: number;
};
export type BuyNowPayload = {
  productId: string;
  variantId?: string | null;
  size?: string | null;
  quantity?: number;
  name?: string;
  brand?: string;
  image?: string;
  price?: number;
  stock?: number;
};
export type orderSummaryResponse = {
  coupon: {
    _id: string;
    code: string;
    discountType: "percentage" | "fixed";
    discountValue: number;
    maxDiscount: number | null;
  } | null;
  discount: number;
  finalAmount: number;
  subtotal: number;
  items?: BaseCartItem[];
};
export type GenerateOrderResponse = {
  reservationId: string;
  expiresAt: string;
  address: BaseAddress;
  summary: orderSummaryResponse;
  orderId: string;
};
export type RazorpaymentResponse = {
  razorpayOrderId: string;
  amount: number;
  currency: string;
  keyId: string;
  orderId: string;
  expiresAt?: string;
  isPaid?: boolean;
  message?: string;
};
export type PaymentFailureResponse = {
  isPaid: boolean;
  paymentStatus?: string;
  orderId: string;
};
export type PaymentStatusResponse = {
  status: string;
  isPaid: boolean;
  orderStatus: string;
  reservationValid: boolean;
  retrySafe?: boolean;
  canSwitchPayment?: boolean;
  expiresAt: string | null;
  order: Baseorder;
  amount?: number;
  currency?: string;
  keyId?: string;
  razorpayOrderId?: string | null;
  cancelReason?: string;
};
export type verifyPaymentResponse = Baseorder
export type codOtpVeirfyResponse = Baseorder
export type payBywalletRespponse = Baseorder
export type getOrderResponse = {
  orders: Baseorder[];
  currentPage: number;
  totalPages: number;
  totalOrders: number;
  limit: number;
};
export type GetWalletParams = { page?: number; limit?: number; };
export type getWalletResponse = BaseWallet & {
  totalAdded: number;
  totalSpent: number;
  totalRefunded: number;
  totalOrderPayments: number;
  transactions: WalletTransaction[];
  pagination: WalletPagination;
};
export type GenerateReturnResponse = BaseReturn
export type getAllreturnResponse = BaseReturn[]
export type CreateReviewResponse = BaseReview
export type ReviewPagination = {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasMore: boolean;
};
export type GetReviewParams = {
  productId: string;
  variantId?: string | null;
  page?: number;
  limit?: number;
};
export type GetReviewResponse = {
  reviews: BaseReview[];
  pagination: ReviewPagination;
};

// Conversation API
export type CreateConversationPayload = { firstMessage?: string; };
export type CreateConversationResponse = BaseConversation;
export type GetConversationsResponse = BaseConversation[];
export type GetConversationResponse = BaseConversation;
export type GetMessagesResponse = BaseMessage[];
export type RenameConversationPayload = { title: string; };
export type RenameConversationResponse = BaseConversation;
export type DeleteConversationResponse = null;

// Socket payloads
export type SendMessagePayload = {
  message: string;
  conversationId: string | null;
  cartCouponId?: string;
};
export type ReceiveMessagePayload = {
  orderCancelled?: boolean
  content: string;
  conversationId: string | null;
  products?: AIProductCardData[];
};


export type ReviewEligibilityResponse = {
  hasPurchased: boolean;
  hasReviewed: boolean;
  canReview: boolean;
};
export interface PublicBanner {
  _id: string
  title: string
  image: { url: string }
}

export type CatalogSuggestion =
  | { kind: "product"; productId: string; variantId: string | null; name: string;
      detail: string; thumbnail: string | null; price: number; inStock: boolean }
  | { kind: "category"; categoryId: string; name: string; thumbnail: string | null }
  | { kind: "subcategory"; categoryId: string; subCategoryId: string; name: string; detail: string }

export interface PromotionalCoupon {
  alreadyRedeemed?: boolean
  code: string
  description?: string
  discountType: "percentage" | "fixed"
  discountValue: number
  maxDiscount?: number | null
  minOrderAmount: number
  expiryDate?: string | null
  categoryRestricted: boolean
}

export type WishlistSelection = { productId: string; variantId?: string | null }
export type WishlistStatus = { isWishlisted: false } | { isWishlisted: true; itemId: string }
export type WishlistItem = WishlistSelection & { _id: string; addedAt: string } & (
  | { available: false }
  | {
      available: true
      name: string
      brand: string
      color?: string
      price: number
      image: string | null
      stock: number
      sizes: string[]
      offers: { code: string; discountType: "percentage" | "fixed"; discountValue: number; maxDiscount: number | null }[]
    }
)
