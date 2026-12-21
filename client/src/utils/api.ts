import type { CouponPreview, WishlistItem, WishlistSelection, WishlistStatus } from "./apiTypes"
import type { CatalogSuggestion } from "./apiTypes";
import type { PublicBanner } from "./apiTypes";
import axios from "axios";
import type { InternalAxiosRequestConfig } from "axios";
import { expireSession, isLogoutPending, sessionGeneration } from "./customerSession";
import { BASE_URL } from '../config'
import type {  RegisterRequest,LoginData, forgetpassDAta, AddressFormData, Addressid, Email, passData, ProfileData } from '../utils/Validation'
import type { addAddressResponse, AddressResponse, AddToCartPayload, addtoCartResponse, ApiResponse, BuyNowPayload, CartResponse, categoryresponse, CategoryTreeItem, changepasswordresponse, codOtpVeirfyResponse, CouponResponse, CouponValidationResponse, CreateReviewResponse, deleteAddressResponse, editProfileResponse, ForgetpassResponse, GenerateOrderResponse, GenerateReturnResponse, getAllreturnResponse, getOrderResponse, GetReviewParams, GetReviewResponse, GetWalletParams, getWalletResponse, LoginResponse, LogoutResponse, MergeCartResponse, orderSummaryResponse,  payBywalletRespponse, PaymentFailureResponse, PaymentStatusResponse, productResponse, profileResponse, RazorpaymentResponse, RegisterRes,resendOtpResponse,Resetpass,resetpassResponse,ReviewEligibilityResponse,updateAddressResponse,VerifyOtpRequest,VerifyOtpResponse, verifyPaymentResponse } from '../utils/apiTypes'
import type { BaseProduct } from "./baseTypes";
import type { CreateReviewPayload, UpdateReviewPayload } from "../components/ReviewForm";
import type {
  CreateConversationPayload,
  CreateConversationResponse,
  GetConversationsResponse,
  GetConversationResponse,
  GetMessagesResponse,
  RenameConversationPayload,
  RenameConversationResponse,
  DeleteConversationResponse
} from "./apiTypes";

const ClientApi = axios.create({
  baseURL: BASE_URL,
  headers: {
    "Content-Type": "application/json",
  },
  withCredentials: true,
  timeout: 30000,
});

// Public reads stay independent of the customer session.
const publicReads = new Set([
  "/users/category", "/users/category-tree", "/users/products", "/users/product",
  "/users/products/review", "/users/banners", "/users/catalog/facets", "/users/catalog/suggestions", "/users/coupons/promotions",
])
const publicAuth = new Set([
  "/auth/login", "/auth/verify", "/auth/register", "/auth/logout",
  "/auth/forgetpassword", "/auth/resetpassword", "/auth/resendOtp",
])
const requestSessions = new WeakMap<InternalAxiosRequestConfig, number>()

ClientApi.interceptors.request.use(config => {
  const url = config.url ?? ""
  if (!(config.method === "get" && publicReads.has(url)) && url !== "/auth/logout") {
    requestSessions.set(config, sessionGeneration())
  }
  if (isLogoutPending() && !publicAuth.has(url) && !(config.method === "get" && publicReads.has(url))) {
    throw new axios.CanceledError("Customer session has ended")
  }
  return config
}, error => { throw error }, { synchronous: true })

ClientApi.interceptors.response.use(response => {
  const generation = requestSessions.get(response.config)
  if (generation !== undefined && generation !== sessionGeneration()) {
    throw new axios.CanceledError("Customer session changed")
  }
  return response
}, error => {
  const generation = error.config && requestSessions.get(error.config)
  if (generation !== undefined && generation !== sessionGeneration()) {
    throw new axios.CanceledError("Customer session changed")
  }
  if (generation !== undefined && error.response?.status === 401 && !publicAuth.has(error.config.url)) {
    expireSession()
  }
  return Promise.reject(error)
})

//auth_api

export const AUTH_Api = {
  register: async (userData: RegisterRequest): Promise<ApiResponse<RegisterRes>> => {
    const response = await ClientApi.post<ApiResponse<RegisterRes>>("/auth/register", userData)
    return response.data
  },
  Veirfy: async (verifyData: VerifyOtpRequest): Promise<ApiResponse<VerifyOtpResponse>> => {
  const response = await ClientApi.post<ApiResponse<VerifyOtpResponse>>("/auth/verify",verifyData)
  return response.data
},
  login: async (userData: LoginData): Promise<ApiResponse<LoginResponse>> => {
  const response = await ClientApi.post<ApiResponse<LoginResponse>>("/auth/login",userData)
  return response.data
},
  getProfile: async (): Promise<ApiResponse<profileResponse>> => {
  const response = await ClientApi.get<ApiResponse<profileResponse>>("/auth/user")
  return response.data
},
    logout: async (): Promise<ApiResponse<LogoutResponse>> => {
  const response = await ClientApi.get<ApiResponse<LogoutResponse>>("/auth/logout")
  return response.data
},

 forgetpass: async (userEmail: forgetpassDAta): Promise<ApiResponse<ForgetpassResponse>> => {
  const response = await ClientApi.post<ApiResponse<ForgetpassResponse>>("/auth/forgetpassword",userEmail)
  return response.data
},
  resetpass: async (userData: Resetpass): Promise<ApiResponse<resetpassResponse>> => {
  const response = await ClientApi.post<ApiResponse<ForgetpassResponse>>("/auth/resetpassword",userData)
  return response.data
},
  resendOtp: async (userEmail: Email): Promise<ApiResponse<resendOtpResponse>> => {
   const response = await ClientApi.post<ApiResponse<resendOtpResponse>>( "/auth/resendOtp", { email: userEmail })

  return response.data
},
  changepassword: async (passwords:passData): Promise<ApiResponse<changepasswordresponse>> => {
   const response = await ClientApi.post<ApiResponse<changepasswordresponse>>( "/auth/changePassword", passwords)

  return response.data
},
  requestEmailChange: (email: string, currentpassword?: string) =>
    ClientApi.post("/auth/email/request", { email, currentpassword }),
  verifyEmailChange: (email: string, otp: string) =>
    ClientApi.post<ApiResponse<{ notificationSent: boolean }>>("/auth/email/verify", { email, otp }),
  editProfile: async (profileData:ProfileData): Promise<ApiResponse<editProfileResponse>> => {
   const response = await ClientApi.post<ApiResponse<editProfileResponse>>( "/auth/editProfile", profileData)

  return response.data
},

}

//address api 

export const addressApi = {

  getAddress: async (): Promise<ApiResponse<AddressResponse>> =>{
    const response = await ClientApi.get<ApiResponse <AddressResponse>>('/profile/address')
    return response.data
  },
  addAddress: async (addressData:AddressFormData): Promise<ApiResponse<addAddressResponse>> =>{
    const response = await ClientApi.post<ApiResponse <addAddressResponse>>('/profile/address',addressData)
    return response.data
  },
  updateAddress: async (updateData: AddressFormData,id: string): Promise<ApiResponse<updateAddressResponse>> => {
  const response = await ClientApi.patch<ApiResponse<updateAddressResponse>>(`/profile/address/${id}`,updateData
  )

  return response.data
},
  deleteAddress: async (id: Addressid): Promise<ApiResponse<deleteAddressResponse>> => {
  const response = await ClientApi.delete<ApiResponse<deleteAddressResponse>>("/profile/address", {data: { id }})
  return response.data
},

}


//productApi
export type CatalogFacets = { minPrice: number | null; maxPrice: number | null; brands: string[] };

export const ProductApi = {
  getCatalogFacets: async (slug: string, subCategory: string) => {
    const { data } = await ClientApi.get<ApiResponse<CatalogFacets>>("/users/catalog/facets", {
      params: { slug, subCategory },
    });
    return data.data;
  },
  getCategories: async (limit: number): Promise<ApiResponse<categoryresponse>> => {
    const response = await ClientApi.get<ApiResponse<categoryresponse>>('/users/category', {
      params: { limit },
    })
    return response.data
  },
  getProducts: async (limit: number,slug:string,page:number,subCategory:string,category:string,brand:string[],minprice:number,maxprice:number,sort:string,freeOnly?:boolean,q?:string): Promise<ApiResponse<productResponse>> => {
    const response = await ClientApi.get<ApiResponse<productResponse>>('/users/products', {
      params: { limit,slug,page,subCategory,category,brand:brand.join(','),minprice,maxprice,sort,freeOnly,q },
    })
    return response.data
  },
  getProductbyID: async (id:string): Promise<ApiResponse<BaseProduct>> => {
    const response = await ClientApi.get<ApiResponse<BaseProduct>>('/users/product', {
      params: { id },
    })
    return response.data
  },
  getCategoryTree: async (): Promise<ApiResponse<CategoryTreeItem[]>> => {
  const response = await ClientApi.get<ApiResponse<CategoryTreeItem[]>>('/users/category-tree')
  return response.data
},
createReview: async (
  payload: CreateReviewPayload
): Promise<ApiResponse<CreateReviewResponse>> => {
  const response = await ClientApi.post<ApiResponse<CreateReviewResponse>>(
    '/users/products/review',
    payload
  )
  return response.data
},

getReviews: async (
  params: GetReviewParams
): Promise<ApiResponse<GetReviewResponse>> => {
  const response = await ClientApi.get<ApiResponse<GetReviewResponse>>(
    '/users/products/review',
    { params }
  )
  return response.data
},
updateReview: async (
  reviewId: string,
  data: UpdateReviewPayload
): Promise<ApiResponse<null>> => {
  const response = await ClientApi.patch<ApiResponse<null>>(
    `/users/products/review/${reviewId}`,
    data
  )
  return response.data
},

checkReviewEligibility: async (
  productId: string,
  variantId: string | null = null
): Promise<ApiResponse<ReviewEligibilityResponse>> => {
  const response = await ClientApi.get<
    ApiResponse<ReviewEligibilityResponse>
  >(
    `/users/products/reviews/eligibility/${productId}`,
    { params: variantId ? { variantId } : undefined }
  );

  return response.data;
},
}



//cart api
export const CartApi = {
  addToCart: async (
    payload: AddToCartPayload
  ): Promise<ApiResponse<addtoCartResponse>> => {
    const response = await ClientApi.post<ApiResponse<addtoCartResponse>>(
      "/users/cart",
      payload
    );
    return response.data;
  },

  getCart: async (): Promise<ApiResponse<CartResponse>> => {
    const response = await ClientApi.get<ApiResponse<CartResponse>>(
      "/users/cart"
    );
    return response.data;
  },

  updateCartItem: async (
    itemId: string,
    quantity: number
  ): Promise<ApiResponse<CartResponse>> => {
    const response = await ClientApi.patch<ApiResponse<CartResponse>>(
      `/users/cart/${itemId}`,
      { quantity }
    );
    return response.data;
  },

  mergeGuestCart: async (
    items: AddToCartPayload[]
  ): Promise<ApiResponse<MergeCartResponse>> => {
    const response = await ClientApi.post<ApiResponse<MergeCartResponse>>(
      "/users/cart/merge",
      { items }
    );
    return response.data;
  },
  deleteCart: async (): Promise<ApiResponse<null>> => {
  const response = await ClientApi.delete<ApiResponse<null>>(
    "/users/cart"
  );

  return response.data;
},

 
  getCoupons: async (): Promise<ApiResponse<CouponResponse>> => {
    const response = await ClientApi.get<ApiResponse<CouponResponse>>(
      "/users/cart/coupons"
    );
    return response.data;
  },

  validateCoupon: async (
  data: CouponPreview
): Promise<ApiResponse<CouponValidationResponse>> => {
  const response = await ClientApi.post<
    ApiResponse<CouponValidationResponse>
  >("/users/cart/coupons", data);

  return response.data;
},
};



// Confirmations use the existing populated order query, which returns an array.
function confirmedOrder<T>(response: ApiResponse<T | T[]>): ApiResponse<T> {
  const data = Array.isArray(response.data) ? response.data[0] : response.data
  if (!data) throw new Error("Confirmed order details are unavailable.")
  return { ...response, data }
}

//orderAPi
export const orderApi = {
  //stock validation
  stockValidation: async (payload?: {
    buyNowItem?: BuyNowPayload;
  }): Promise<ApiResponse<null>> => {
    const item = payload?.buyNowItem;
    const response = await ClientApi.post<ApiResponse<null>>(
      "/users/order/stockvalidation",
      item ? {
        buyNowItem: {
          productId: item.productId,
          variantId: item.variantId,
          size: item.size,
          quantity: item.quantity,
        },
      } : {}
    );
    return response.data;
  },

  //order Summary
  orderSummary: async (
    params?:
      | string
      | { couponId?: string; isBuyNow?: boolean; buyNowItem?: BuyNowPayload }
  ): Promise<ApiResponse<orderSummaryResponse>> => {
    if (typeof params === "string") {
      const response = await ClientApi.get<ApiResponse<orderSummaryResponse>>(
        "/users/order/orderSummary",
        {
          params: { couponId: params },
        }
      );
      return response.data;
    }

    const { couponId, isBuyNow, buyNowItem } = params || {};

    if (isBuyNow && buyNowItem) {
      const response = await ClientApi.post<ApiResponse<orderSummaryResponse>>(
        "/users/order/orderSummary",
        {
          couponId,
          isBuyNow: true,
          buyNowItem,
        }
      );
      return response.data;
    }

    const response = await ClientApi.get<ApiResponse<orderSummaryResponse>>(
      "/users/order/orderSummary",
      {
        params: couponId ? { couponId } : {},
      }
    );

    return response.data;
  },
  //orderVerification
  GenerateOrder: async (
    data:
      | {
          addressId: string;
          couponId?: string;
          isBuyNow?: boolean;
          buyNowItem?: BuyNowPayload;
        }
      | string,
    couponId?: string
  ): Promise<ApiResponse<GenerateOrderResponse>> => {
    const payload =
      typeof data === "string"
        ? { addressId: data, couponId }
        : data;

    const response = await ClientApi.post<
      ApiResponse<GenerateOrderResponse>
    >("/users/order/GenerateOrder", payload);

    return response.data;
  },

createRazorpayment: async (
  orderId: string
): Promise<ApiResponse<RazorpaymentResponse>> => {
  const response = await ClientApi.post<
    ApiResponse<RazorpaymentResponse>
  >("/users/order/payment/razorpay", {
    orderId
  });

  return response.data;
},


verifyPayment: async (payload: {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
  paymentMethod:string;
  orderId:string
}): Promise<ApiResponse<verifyPaymentResponse>> => {
  const response = await ClientApi.post<ApiResponse<verifyPaymentResponse | verifyPaymentResponse[]>>(
    "/users/order/razorpay/verifypayment", 
    payload
  );
  return confirmedOrder(response.data);
},

recordPaymentFailure: async (payload: {
  orderId?: string;
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  error?: {
    code?: string;
    description?: string;
    reason?: string;
  };
}): Promise<ApiResponse<PaymentFailureResponse>> => {
  const response = await ClientApi.post<ApiResponse<PaymentFailureResponse>>(
    "/users/order/razorpay/payment-failed",
    payload
  );
  return response.data;
},

getPaymentStatus: async (
  orderId: string
): Promise<ApiResponse<PaymentStatusResponse>> => {
  const response = await ClientApi.get<ApiResponse<PaymentStatusResponse>>(
    `/users/order/${orderId}/payment-status`
  );
  return response.data;
},

sendCodOtp: async (orderId: string): Promise<ApiResponse<null>> => {
  const response = await ClientApi.post<ApiResponse<null>>(
    "/users/order/cod/sendOtp",
    { orderId }
  );
  return response.data;
},

verifyCodOtp: async (
  orderId: string,
  otp: string
): Promise<ApiResponse<codOtpVeirfyResponse>> => {
  const response = await ClientApi.post<ApiResponse<codOtpVeirfyResponse | codOtpVeirfyResponse[]>>(
    "/users/order/cod/veirfyOtp",
    { orderId, otp }
  );

  return confirmedOrder(response.data);
},
getOrders: async (
  page: number = 1,
  search: string = ""
): Promise<ApiResponse<getOrderResponse>> => {
  const response = await ClientApi.get<ApiResponse<getOrderResponse>>(
    "/users/order",
    {
      params: {
        page,
        search,
      },
    }
  );

  return response.data;
},

cancelOrder: async (
  orderId: string,
  cancelReason: string
): Promise<ApiResponse<null>> => {
  const response = await ClientApi.patch<ApiResponse<null>>(
    `/users/order/${orderId}/cancel`,
    { cancelReason }
  );

  return response.data;
},

cancelOrderItem: async (
  orderId: string,
  itemId: string,
  cancelReason: string
): Promise<ApiResponse<null>> => {
  const response = await ClientApi.patch<ApiResponse<null>>(
    `/users/order/${orderId}/item/${itemId}/cancel`,
    { cancelReason }
  );

  return response.data;
},


payByWallet: async (
  orderId: string
): Promise<ApiResponse<payBywalletRespponse>> => {
  const response = await ClientApi.post<ApiResponse<payBywalletRespponse | payBywalletRespponse[]>>(
    `/users/order/${orderId}/pay-wallet`
  );

  return confirmedOrder(response.data);
},

generateReturn: async (
  orderId: string,
  payload: {
    reasonForreturning: string;
    description?: string;
  }
): Promise<ApiResponse<GenerateReturnResponse>> => {
  const response = await ClientApi.post<
    ApiResponse<GenerateReturnResponse>
  >("/users/order/return", {
    orderId,
    ...payload,
  });

  return response.data;
},


getUserReturns: async (): Promise<ApiResponse<getAllreturnResponse>> => {
  const response = await ClientApi.get<ApiResponse<getAllreturnResponse>>(
    "/users/order/return"
  );

  return response.data;
},


};



//wallet api
export const WalletAPi = {
  getWallet: async (
    params: GetWalletParams = {}
  ): Promise<ApiResponse<getWalletResponse>> => {
    const response = await ClientApi.get<ApiResponse<getWalletResponse>>(
      `/users/wallet`,
      { params }
    );

    return response.data;
  },
};




// Conversation API
export const ConversationApi = {

  // Create conversation
  createConversation: async (
    payload: CreateConversationPayload = {}
  ): Promise<ApiResponse<CreateConversationResponse>> => {

    const response = await ClientApi.post<
      ApiResponse<CreateConversationResponse>
    >("/users/conversations", payload);

    return response.data;
  },


  // Get all conversations
  getConversations: async (): Promise<
    ApiResponse<GetConversationsResponse>
  > => {

    const response = await ClientApi.get<
      ApiResponse<GetConversationsResponse>
    >("/users/conversations");

    return response.data;
  },


  // Get single conversation
  getConversation: async (
    id: string
  ): Promise<ApiResponse<GetConversationResponse>> => {

    const response = await ClientApi.get<
      ApiResponse<GetConversationResponse>
    >(`/users/conversations/${id}`);

    return response.data;
  },


  // Get conversation messages
  getMessages: async (
    id: string
  ): Promise<ApiResponse<GetMessagesResponse>> => {

    const response = await ClientApi.get<
      ApiResponse<GetMessagesResponse>
    >(`/users/conversations/${id}/messages`);

    return response.data;
  },


  // Rename conversation
  renameConversation: async (
    id: string,
    payload: RenameConversationPayload
  ): Promise<ApiResponse<RenameConversationResponse>> => {

    const response = await ClientApi.patch<
      ApiResponse<RenameConversationResponse>
    >(`/users/conversations/${id}`, payload);

    return response.data;
  },


  // Delete conversation
  deleteConversation: async (
    id: string
  ): Promise<ApiResponse<DeleteConversationResponse>> => {

    const response = await ClientApi.delete<
      ApiResponse<DeleteConversationResponse>
    >(`/users/conversations/${id}`);

    return response.data;
  }

};



export default ClientApi;
export const BannerApi = {
  async getVisible() {
    const { data } = await ClientApi.get<ApiResponse<PublicBanner[]>>("/users/banners")
    return data.data
  },
}

export const CatalogSearchApi = {
  async suggest(q: string, signal: AbortSignal) {
    const { data } = await ClientApi.get<ApiResponse<CatalogSuggestion[]>>("/users/catalog/suggestions", {
      params: { q },
      signal,
      timeout: 2000,
    })
    return data.data
  },
}

export const ContactApi = {
  async submit(concern: import("./Validation").ContactFormData) {
    await ClientApi.post<ApiResponse<null>>("/contact", concern)
  },
}

export const CouponPromotionApi = {
  async list() {
    const { data } = await ClientApi.get<ApiResponse<import("./apiTypes").PromotionalCoupon[]>>("/users/coupons/promotions")
    return data.data
  },
}

const wishlistPath = "/users/wishlist"
export const WishlistApi = {
  async list() {
    return (await ClientApi.get<ApiResponse<WishlistItem[]>>(wishlistPath)).data
  },
  async add({ productId, variantId = null }: WishlistSelection) {
    return (await ClientApi.post<ApiResponse<WishlistItem>>(wishlistPath, { productId, variantId })).data
  },
  async remove(itemId: string) {
    return (await ClientApi.patch<ApiResponse<{ itemId: string }>>(`${wishlistPath}/${itemId}`)).data
  },
  async status({ productId, variantId }: WishlistSelection) {
    return (await ClientApi.get<ApiResponse<WishlistStatus>>(`${wishlistPath}/status/${productId}`, {
      params: { variantId },
    })).data
  },
}
