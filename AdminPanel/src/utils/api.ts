import type { AdminBanner, AdminBannerList, AdminBannerQuery } from "./apiTypes";
import type { BaseSubcategory } from "./BaseType";
import axios from "axios";
import { BASE_URL } from '../config'
import type { CouponFormData, Email, LoginData,  Resetpassdata } from "./validation";
import type { activeToggleresponse, AddCategoryResponse, addCouponResponse, AddProductResponse, addVarientResponse, ApiResponse,BlockUserresponse,deleteCategoryResponse,deleteSubCategoryResponse,deleteVarientResponse,Forgetpass,getallCategoryRespose,GetCategoryByidResponse,GetCategoryResponse,GetCouponsResponse,getOrderResponse,getProductbyidResponse,getProductsResponse,GetUsersResponse,hideCategoryResponse,LoginResponse, LogoutResponse, Resetpass, UnBlockUserresponse, unHideCategoryResponse, updateCategoryResponse, updateProductResponse, visibleResponse } from "./apiTypes";
import type { BaseCoupon, getAllreturnResponse } from "./BaseType";



const ClientApi = axios.create({
  baseURL: BASE_URL,
  headers: {
    "Content-Type": "application/json",
  },
  withCredentials: true,
  timeout: 30000,
});

//adminAuth
export const Admin_Api = {
  session: async (signal: AbortSignal) => {
    const response = await ClientApi.get<ApiResponse<LoginResponse & { expiresAt: number }>>(
      "/admin/session", { signal }
    )
    return response.data.data
  },
  login: async (AdminData:LoginData ): Promise<ApiResponse<LoginResponse>> => {
    const response = await ClientApi.post<ApiResponse<LoginResponse>>("/admin/login", AdminData)
    return response.data
  },
  logout: async ( ): Promise<ApiResponse<LogoutResponse>> => {
    const response = await ClientApi.get<ApiResponse<LogoutResponse>>("/admin/logout")
    return response.data
  },
  Forgetpass: async (Email:Email ): Promise<ApiResponse<Forgetpass>> => {
    const response = await ClientApi.post<ApiResponse<Forgetpass>>("/admin/forgetpass", Email)
    return response.data
  },
  Resetpass: async (adminData:Resetpassdata ): Promise<ApiResponse<Resetpass>> => {
    const response = await ClientApi.post<ApiResponse<Resetpass>>("/admin/resetpass", adminData)
    return response.data
  },
}
//adminuserApi
export const user_APi = {
  getusers: async (page:number,search:string,filter:string,signal?: AbortSignal): Promise<ApiResponse<GetUsersResponse>> => {
  const response = await ClientApi.get<ApiResponse<GetUsersResponse>>("/admin/users/view",{signal, params: {page,search,filter}})
  return response.data
  },
  blockUser: async (userId: string): Promise<ApiResponse<BlockUserresponse>> => {
  const response = await ClientApi.post<ApiResponse<BlockUserresponse>>("/admin/users/block",{userId})
  return response.data
  },
  UnblockUser: async (userId: string): Promise<ApiResponse<UnBlockUserresponse>> => {
  const response = await ClientApi.post<ApiResponse<UnBlockUserresponse>>("/admin/users/unblock",{userId})
  return response.data
  },

}

//category
export const Categroy_APi = {
  getCategories: async (page:number,search:string,filter:string,signal?: AbortSignal): Promise<ApiResponse<GetCategoryResponse>> =>{
    const response = await ClientApi.get<ApiResponse<GetCategoryResponse>>("/admin/category",{signal,params:{page,search,filter}})
    return response.data
  },
  getCategory: async (id:string): Promise<ApiResponse<GetCategoryByidResponse>> =>{
    const response = await ClientApi.get<ApiResponse<GetCategoryByidResponse>>(`/admin/category/${id}`)
    return response.data
  },
  addCategory: async (data:FormData): Promise<ApiResponse<AddCategoryResponse>> =>{
    const response = await ClientApi.post<ApiResponse<AddCategoryResponse>>("/admin/category",data, { headers: { "Content-Type": "multipart/form-data" } })
    return response.data
  },
  updateSubcategory: async (categoryId: string, subId: string, changes: Partial<Pick<BaseSubcategory, "name" | "isVisible">>) => {
    const response = await ClientApi.patch<ApiResponse<BaseSubcategory>>(
      `/admin/category/${categoryId}/subcategories/${subId}`, changes)
    return response.data
  },
  addSubcategory: async (categoryId: string, name: string): Promise<ApiResponse<BaseSubcategory>> => {
    const response = await ClientApi.post<ApiResponse<BaseSubcategory>>(`/admin/category/${categoryId}/subcategories`, { name })
    return response.data
  },
    deleteCategory: async (id:string): Promise<ApiResponse<deleteCategoryResponse>> =>{
    const response = await ClientApi.delete<ApiResponse<deleteCategoryResponse>>(`/admin/category/${id}`)
    return response.data
  },
updateCategory: async (Data: FormData,id: string): Promise<ApiResponse<updateCategoryResponse>> => {
    const response = await ClientApi.patch<ApiResponse<updateCategoryResponse>>(`/admin/category/${id}`,Data, { headers: { "Content-Type": "multipart/form-data" } })
    return response.data
},
hideCategory: async (id: string): Promise<ApiResponse<hideCategoryResponse>> => {
    const response = await ClientApi.post<ApiResponse<hideCategoryResponse>>(`/admin/category/hide/${id}`)
    return response.data
},
unhideCategory: async (id: string): Promise<ApiResponse<unHideCategoryResponse>> => {
    const response = await ClientApi.post<ApiResponse<unHideCategoryResponse>>(`/admin/category/unhide/${id}`)
    return response.data
},
deleteSubCategory: async (id: string,subId:string): Promise<ApiResponse<deleteSubCategoryResponse>> => {
    const response = await ClientApi.delete<ApiResponse<deleteSubCategoryResponse>>(`/admin/category/subCategory/${id}/${subId}`)
    return response.data
},
 getallCategories: async (): Promise<ApiResponse<getallCategoryRespose>> =>{
    const response = await ClientApi.get<ApiResponse<getallCategoryRespose>>("/admin/category/all")
    return response.data
  },
}


//product
export const Product_Api = {
  addProduct: async (data: FormData): Promise<ApiResponse<AddProductResponse>> => {
    const response = await ClientApi.post<ApiResponse<AddProductResponse>>(
      "/admin/products",
      data,
      { headers: { "Content-Type": "multipart/form-data" } }
    );
    return response.data;
  },
  getProducts: async (page:number,search:string,sort:string,filter:string,signal?: AbortSignal): Promise<ApiResponse<getProductsResponse>> => {
    const response = await ClientApi.get<ApiResponse<getProductsResponse>>(
      "/admin/products",{signal, params:{page,search,sort,filter}} );
    return response.data;
  },
  getProductbyid: async (id:string): Promise<ApiResponse<getProductbyidResponse>> => {
    const response = await ClientApi.get<ApiResponse<getProductbyidResponse>>(
      `admin/products/${id}` );
    return response.data;
  },
  visiblityToggle: async (id:string): Promise<ApiResponse<visibleResponse>> => {
    const response = await ClientApi.patch<ApiResponse<visibleResponse>>(
      "/admin/products/visible",{},{params:{id}} );
    return response.data;
  },
  deleteProduct: async (id:string): Promise<ApiResponse<visibleResponse>> => {
    const response = await ClientApi.delete<ApiResponse<visibleResponse>>(
      `/admin/products/${id}` );
    return response.data;
  },
updateProduct: async (id: string, data: FormData): Promise<ApiResponse<updateProductResponse>> => {
  const response = await ClientApi.patch<ApiResponse<updateProductResponse>>(`/admin/products/${id}`, data, { headers: { "Content-Type": "multipart/form-data" } });
  return response.data;
},

addVarient: async (id: string, data: FormData): Promise<ApiResponse<addVarientResponse>> => {
  const response = await ClientApi.post<ApiResponse<addVarientResponse>>(`/admin/products/${id}/variant`, 
    data, { headers: { "Content-Type": "multipart/form-data" } });
  return response.data;
},
deleteVarient: async (id: string, variantId: string): Promise<ApiResponse<deleteVarientResponse>> => {
  const response = await ClientApi.delete<ApiResponse<deleteVarientResponse>>(`/admin/products/${id}/${variantId}`);
  return response.data;
},
  
};


export const Coupon_Api = {
  async usage(id: string, page: number, signal: AbortSignal) {
    const { data } = await ClientApi.get<ApiResponse<import("./apiTypes").CouponUsage>>(
      `/admin/coupon/${id}/usage`, { params: { page }, signal })
    return data.data
  },
  addCoupon: async (data:CouponFormData):  Promise<ApiResponse<addCouponResponse>> => {
    const response = await ClientApi.post<ApiResponse<addCouponResponse>>(`/admin/coupon`,data);
  return response.data;
},

getCoupons: async (
  page: number,
  limit: number,
  search: string,
  filter: string,
  signal?: AbortSignal
): Promise<ApiResponse<GetCouponsResponse>> => {
  const response = await ClientApi.get<ApiResponse<GetCouponsResponse>>(
    `/admin/coupon`,
    { signal, params: { page, limit, search, filter } }
  );
  return response.data;
},

activeToggle: async (
  id: string
): Promise<ApiResponse<activeToggleresponse>> => {
  const response = await ClientApi.patch<ApiResponse<activeToggleresponse>>(
    `/admin/coupon/${id}/toggle`
  );
  return response.data;
},

deleteCoupon: async (id: string): Promise<ApiResponse<null>> => {
  const response = await ClientApi.delete<ApiResponse<null>>(
    `/admin/coupon/${id}`
  );

  return response.data;
},

updateCoupon: async (
  id: string,
  data: CouponFormData
): Promise<ApiResponse<null>> => {
  const response = await ClientApi.patch<ApiResponse<null>>(
    `/admin/coupon/${id}`,
    data
  );

  return response.data;
},

getCouponById: async (
  id: string
): Promise<ApiResponse<BaseCoupon>> => {
  const response = await ClientApi.get<ApiResponse<BaseCoupon>>(
    `/admin/coupon/${id}`
  );

  return response.data;
},

}

export const orderApi = {

  getOrders: async (
  page: number,
  search: string,
  status: string,
  payment: string,
  signal?: AbortSignal
): Promise<ApiResponse<getOrderResponse>> => {
  const response = await ClientApi.get<ApiResponse<getOrderResponse>>(
    `/admin/orders`,
    {
      signal, params: { page, limit: 5, search, status, payment },
    }
  );
  return response.data;
},
confirmCodCollection: async (id: string) => {
  const response = await ClientApi.patch<ApiResponse<null>>(
    `/admin/orders/${id}/cod-collection`, { collected: true }
  );
  return response.data;
},
updateOrderStatus: async (
  id: string,
  status: string
): Promise<ApiResponse<null>> => {
  const response = await ClientApi.patch<ApiResponse<null>>(
    `/admin/orders/${id}/status`,
    { status }
  );
  return response.data;
},
updateReturnStatus: async (
  returnId: string,
  status: string,
  adminNote?: string,
  rejectionReason?: string
): Promise<ApiResponse<null>> => {
  const response = await ClientApi.post<ApiResponse<null>>(
    `/admin/return/${returnId}/status`,
    {
      status,
      adminNote,
      rejectionReason,
    }
  );

  return response.data;
},

getAllReturns: async (signal?: AbortSignal): Promise<ApiResponse<getAllreturnResponse>> => {
  const response = await ClientApi.get<
    ApiResponse<getAllreturnResponse>
  >("/admin/returns", { signal });

  return response.data;
},
}





export default ClientApi;
export const BannerApi = {
  async list(params: AdminBannerQuery, signal: AbortSignal) {
    const { data } = await ClientApi.get<ApiResponse<AdminBannerList>>("/admin/banners", { params, signal })
    return data.data
  },
  async save(form: FormData, id?: string) {
    const options = { headers: { "Content-Type": "multipart/form-data" } }
    const { data } = id
      ? await ClientApi.patch<ApiResponse<AdminBanner>>(`/admin/banners/${id}`, form, options)
      : await ClientApi.post<ApiResponse<AdminBanner>>("/admin/banners", form, options)
    return data.data
  },
  async remove(id: string) {
    const { data } = await ClientApi.delete<ApiResponse<{ cleanupPending: boolean }>>(`/admin/banners/${id}`)
    return data.data
  },
  async setVisibility(id: string, isVisible: boolean) {
    const { data } = await ClientApi.patch<ApiResponse<AdminBanner>>(`/admin/banners/${id}/visible`, { isVisible })
    return data.data
  },
}

export const ConcernApi = {
  async list(params: import("./apiTypes").ConcernQuery, signal: AbortSignal) {
    const { data } = await ClientApi.get<ApiResponse<import("./apiTypes").ConcernList>>("/admin/concerns", { params, signal })
    return data.data
  },
  async details(id: string, signal: AbortSignal) {
    const { data } = await ClientApi.get<ApiResponse<import("./apiTypes").ConcernDetail>>(`/admin/concerns/${id}`, { signal })
    return data.data
  },
  async markRead(id: string, signal: AbortSignal) {
    const { data } = await ClientApi.patch<ApiResponse<import("./apiTypes").ConcernDetail>>(`/admin/concerns/${id}/read`, undefined, { signal })
    return data.data
  },
  async reply(id: string, reply: import("./validation").ConcernReplyInput) {
    await ClientApi.post<ApiResponse<null>>(`/admin/concerns/${id}/reply`, reply)
  },
  async updateStatus(id: string, status: import("./apiTypes").ConcernStatus) {
    const { data } = await ClientApi.patch<ApiResponse<import("./apiTypes").ConcernDetail>>(`/admin/concerns/${id}/status`, { status })
    return data.data
  },
}
