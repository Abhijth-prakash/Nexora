import type { BaseAdmin, Basecategory, BaseUser,BaseSubcategory, BaseProduct,BaseCoupon, Baseorder } from "./BaseType"


export type ApiResponse<T> = {
  success: boolean
  message: string
  data: T
}



//auth
export type LoginResponse = {
    admin:BaseAdmin
}

export type LogoutResponse = null

export type Forgetpass = null
export type Resetpass = null



//users
export type GetUsersResponse = {
  data:{
  users:[]
  totalUsers: number,
  totalPages: number,
  currentPage: number,
  limit: number
  } 
  users: BaseUser[]
}

export type BlockUserresponse = null
export type UnBlockUserresponse = null



//category

export type GetCategoryResponse = {
  categories:Basecategory[]
  globalTotal: number
  totalCategries:number
  totalPages:number
}

export type getallCategoryRespose = Basecategory[]


export type AddCategoryResponse = null
export type GetCategoryByidResponse = {
  category: Basecategory;
  subCategories: BaseSubcategory[];
};
export type deleteCategoryResponse = null
export type updateCategoryResponse = null
export type hideCategoryResponse = null
export type unHideCategoryResponse = null

export type deleteSubCategoryResponse = null



//products

export type AddProductResponse = null

export type getProductsResponse = {
 products: BaseProduct[]
 totalPages: string
}

export type visibleResponse = null

export type updateProductResponse = null

export type addVarientResponse = null
export type deleteVarientResponse = null
export type getProductbyidResponse = BaseProduct


//coupons

export type addCouponResponse = null

export type CouponUsage = {
  records: {
    _id: string;
    orderId?: string;
    orderStatus?: string;
    customer?: string;
    discountAmount?: number | null;
    redeemedAt?: string;
  }[];
  total: number;
  page: number;
  totalPages: number;
};

export type GetCouponsResponse = {
  coupons: BaseCoupon[];
  totalPages: number;
  currentPage: number;
  summary: { total: number; active: number };
  totalCoupons: number;
};

export type activeToggleresponse = null

export type getOrderResponse = {
  orders: Baseorder[];
  currentPage: number;
  totalPages: number;
  totalOrders: number;
  stats: {
    total: number;
    confirmed: number;
    shipped: number;
    delivered: number;
  };
};
export interface AdminBanner {
  _id: string
  title: string
  image: { url: string }
  isVisible: boolean
  createdAt: string
  updatedAt: string
}

export interface AdminBannerQuery {
  page: number
  search: string
  filter: "" | "visible" | "notvisible"
}

export interface AdminBannerList {
  banners: AdminBanner[]
  page: number
  limit: number
  totalBanners: number
  totalPages: number
}

export type ConcernStatus = "pending" | "in_progress" | "resolved"
export interface ConcernRow {
  _id: string
  username: string
  email: string
  concernType: string
  status: ConcernStatus
  isRead: boolean
  createdAt: string
  preview: string
}
export type ConcernDetail = Omit<ConcernRow, "preview"> & {
  message: string
  resolvedAt?: string
}
export interface ConcernQuery {
  page: number
  search: string
  concernType?: string
  status?: ConcernStatus
  read?: "read" | "unread"
  sort: "newest" | "oldest"
}
export interface ConcernList {
  concerns: ConcernRow[]
  page: number
  limit: number
  total: number
  totalPages: number
  summary: { total: number; unread: number; pending: number; resolved: number }
}
