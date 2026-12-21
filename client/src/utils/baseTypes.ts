export type BaseUser = {
  _id: string
  name: string
  email: string
  verified: boolean
  createdAt: string
  updatedAt: string,
  hasPassword?: boolean
  googleLinked?: boolean
  googleId?: string
}

export type BaseAddress = {
    _id: string,
    user: string,
    type: string,
    fullName: string,
    phone: string,
    address: string,
    country:string,
    city:string,
    state:string,
    zipCode:string,
    isDefault:boolean
}

export type Basecategory={
    _id: string
    name:string
    description:string
    image:{
        url:string
        public_id:string
    }
    isVisible:boolean
    productCount:number
    slug:string
}

export type BaseProduct = {
  sku?: string;
  _id: string;
  name: string;
  description: string;
  color?: string;
  brand: string;
  stock: number;
  category: { _id: string; name: string; };
  subCategory: { _id: string; name: string; };
  visible: boolean;
  price: number;
  size: string[];
  rating: number;
  numReviews: number;
  catalogPrice?: number;
  catalogVariantId?: string | null;
  images: string[];
  variants: BaseVarient[];
  createdAt: string;
  updatedAt: string;
  __v: number;
};

export type BaseVarient = {
  sku?: string;
  _id?: string;
  color?: string;
  size?: string[];
  price: number;
  stock: number;
  images: string[];
  rating: number;
  numReviews?: number;
};

export type BaseCartItem = {
  _id: string;
  productId?: string;
  variantId?: string | null;
  category?: string;
  name?: string;
  brand?: string;
  size?: string | null;
  color?: string | null;
  price?: number;
  image?: string | null;
  quantity: number;
  stock?: number;
  available: boolean;
  reason?: string | null;
  lineTotal?: number;
};

export type BaseCoupon = {
  _id: string;
  code: string;
  description?: string;
  discountType: "percentage" | "fixed";
  discountValue: number;
  maxDiscount?: number | null;
  minOrderAmount: number;
  startDate: string;
  expiryDate: string;
  usageLimit?: number | null;
  usedCount: number;
  perUserLimit: number;
  applicableCategories: string[];
  isActive: boolean;
};

export type OrderItemStatus = "active" | "cancelled" | "return_requested" | "returned";
export type RefundStatus = "none" | "pending" | "completed" | "failed";

export type BaseOrderItem = {
  _id: string;
  product: string | BaseProduct;
  variantId: string | BaseVarient | null;
  size?: string | null;
  name?: string;
  color?: string | null;
  image?: string | null;
  quantity: number;
  price: number;
  discountShare: number;
  finalAmount: number;
  status: OrderItemStatus;
  cancelReason: string | null;
  cancelledBy: "user" | "admin" | "system" | null;
  cancelledAt: string | null;
  refund: {
    amount: number;
    status: RefundStatus;
    refundedAt: string | null;
  };
};

export type Baseorder = {
  _id: string;
  user: string | BaseUser;
  items: BaseOrderItem[];
  address: string | BaseAddress;
  deliveryAddress?: Pick<BaseAddress, "fullName" | "phone" | "address" | "city" | "state" | "zipCode" | "country">;
  subtotal: number;
  discountAmount: number;
  totalAmount: number;
  coupon: string | BaseCoupon | null;
  isBuyNow: boolean;
  orderStatus:
    | "payment_pending"
    | "confirmed"
    | "shipped"
    | "out_for_delivery"
    | "delivered"
    | "cancelled"
    | "return_requested"
    | "returned";
  cancelReason: string | null;
  cancelledBy: "user" | "admin" | "system" | null;
  return: string | BaseReturn | null;
  trackingDates: {
    confirmed: string | null;
    shipped: string | null;
    outForDelivery: string | null;
    delivered: string | null;
    cancelled: string | null;
    returnRequested: string | null;
    returned: string | null;
  };
  paymentStatus:
    | "pending"
    | "paid"
    | "failed"
    | "partially_refunded"
    | "refunded"
    | "cod";
  paymentMethod?: "razorpay" | "cod" | "wallet";
  refundedAmount: number;
  walletRefundedAmount?: number;
  cancelRefund: {
    amount: number;
    status: "pending" | "completed" | "failed";
    method: "wallet";
    refundedAt: string | null;
  };
  razorpayOrderId: string | null;
  razorpay_payment_id: string | null;
  orderDate: string;
  otp: string | null;
  otpExpiry: string | null;
  otpAttempts: number;
  otpVerified: boolean;
  createdAt: string;
  updatedAt: string;
  __v: number;
};

// Wallet user
export type WalletUser = {
  _id: string;
  name: string;
  email: string;
};

export type BaseWallet = {
  _id: string;
  user: WalletUser;
  balance: number;
  createdAt: string;
  updatedAt: string;
};

export type WalletTransaction = {
  _id: string;
  type: "credit" | "debit";
  reason: "refund" | "order_payment";
  amount: number;
  order: string | null;
  createdAt: string;
};

export type WalletPagination = {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasMore: boolean;
};

export type BaseReturn = {
  _id: string;
  order: string | Baseorder;
  user: string | BaseUser;
  reason:
    | "damaged"
    | "wrong_item"
    | "defective"
    | "not_as_described"
    | "size_issue"
    | "changed_mind"
    | "other";
  description: string | null;
  status:
    | "requested"
    | "approved"
    | "rejected"
    | "pickup_scheduled"
    | "picked_up"
    | "received"
    | "refunded"
    | "cancelled";
  adminNote: string | null;
  rejectionReason: string | null;
  refund: {
    amount: number;
    status: "pending" | "processing" | "completed" | "failed";
    method: "wallet";
    refundedAt: string | null;
  };
  trackingDates: {
    requested: string;
    approved: string | null;
    rejected: string | null;
    pickedUp: string | null;
    received: string | null;
    refunded: string | null;
  };
  createdAt: string;
  updatedAt: string;
  __v: number;
};

export type ReviewUser = {
  _id: string;
  name: string;
};

export type BaseReview = {
  _id: string;
  product: string;
  variant: string | null;
  user: ReviewUser | null;
  rating: number;
  review?: string | null;
  createdAt: string;
  updatedAt: string;
};

// AI Conversation
export type BaseConversation = {
  _id: string;
  userId: string;
  title: string;
  createdAt: string;
  updatedAt: string;
};

// Trusted product-card metadata returned by our server, never generated by Groq.
export type AIProductCardData = {
  productId: string;
  name: string;
  brand: string;
  price: number;
  priceFrom: boolean;
  image: string | null;
  rating: number;
  reviewCount: number;
  available: boolean;
  productUrl: string;
};

// AI Message
export type BaseMessage = {
  _id: string;
  conversationId: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
  updatedAt: string;
  products?: AIProductCardData[];
};
