
import { createSlice, createAsyncThunk } from "@reduxjs/toolkit";
import axios from "axios";
import { Coupon_Api } from "../../utils/api";
import type { CouponFormData } from "../../utils/validation";
import type { CouponUsage } from "../../utils/apiTypes";
import type { BaseCoupon } from "../../utils/BaseType";


export type CouponType = {
  loading: boolean;
  error: string | null;
  listRequestId?: string;
  detailRequestId?: string;
  usageRequestId?: string;
  usage?: CouponUsage;
  usageError?: string;
  Coupons :BaseCoupon[]
  page:number
  totalPages:number,
  summary?: { total: number; active: number }
  totalCoupons:number
  Coupon:BaseCoupon |null
};

const initialState: CouponType = {
  loading: false,
  error: null,
  Coupons:[],
  page:1,
  totalPages:1,
  totalCoupons:0,
  Coupon:null
  
};

//aggCOupom
export const addCoupon = createAsyncThunk(
  "coupon/addCoupon",
  async (data: CouponFormData, { rejectWithValue }) => {
    try {
      const response = await Coupon_Api.addCoupon(data);

      return response;
    } catch (error) {
      if (axios.isAxiosError(error)) {
        return rejectWithValue(
          error.response?.data?.error?.message ||
            "Failed to add coupon. Please try again."
        );
      }

      return rejectWithValue(
        "Failed to add coupon. Please try again."
      );
    }
  }
);


//getcoupns
export const getCoupons = createAsyncThunk(
  "coupon/getCoupons",
  async (
    {
      page,
      limit,
      search,
      filter,
    }: {
      page: number;
      limit: number;
      search: string;
      filter: string;
    },
    { rejectWithValue, signal }
  ) => {
    try {
      const response = await Coupon_Api.getCoupons(
        page,
        limit,
        search,
        filter,
        signal
      );

      return response.data
    } catch (error) {
      if (axios.isAxiosError(error)) {
        return rejectWithValue(
          error.response?.data?.error?.message ||
            "Failed to fetch coupons. Please try again."
        );
      }

      return rejectWithValue(
        "Failed to fetch coupons. Please try again."
      );
    }
  }
);

//activetoglle

export const activeToggle = createAsyncThunk(
  "coupon/activeToggle",
  async (id: string, { rejectWithValue }) => {
    try {
      const response = await Coupon_Api.activeToggle(id);
      return response;
    } catch (error) {
      if (axios.isAxiosError(error)) {
        return rejectWithValue(
          error.response?.data?.error?.message ||
            "Failed to toggle coupon status. Please try again."
        );
      }

      return rejectWithValue(
        "Failed to toggle coupon status. Please try again."
      );
    }
  }
);

//deleteCOupon
export const deleteCoupon = createAsyncThunk(
  "coupon/deleteCoupon",
  async (id: string, { rejectWithValue }) => {
    try {
      const response = await Coupon_Api.deleteCoupon(id);
      return response;
    } catch (error) {
      if (axios.isAxiosError(error)) {
        return rejectWithValue(
          error.response?.data?.error?.message ||
            "Failed to delete coupon. Please try again."
        );
      }

      return rejectWithValue(
        "Failed to delete coupon. Please try again."
      );
    }
  }
);


//updateCoupon
export const updateCoupon = createAsyncThunk(
  "coupon/updateCoupon",
  async (
    { id, data }: { id: string; data: CouponFormData },
    { rejectWithValue }
  ) => {
    try {
      const response = await Coupon_Api.updateCoupon(id, data);
      return response;
    } catch (error) {
      if (axios.isAxiosError(error)) {
        return rejectWithValue(
          error.response?.data?.error?.message ||
            "Failed to update coupon. Please try again."
        );
      }

      return rejectWithValue(
        "Failed to update coupon. Please try again."
      );
    }
  }
);


export const getCouponUsage = createAsyncThunk(
  "coupon/usage",
  async ({ id, page }: { id: string; page: number }, { signal, rejectWithValue }) => {
    try {
      return await Coupon_Api.usage(id, page, signal);
    } catch (error) {
      const message = axios.isAxiosError(error) && error.response?.data?.error?.message;
      return rejectWithValue(message || "Unable to load usage history.");
    }
  }
);

export const getCouponById = createAsyncThunk(
  "coupon/getCouponById",
  async (id: string, { rejectWithValue }) => {
    try {
      const response = await Coupon_Api.getCouponById(id);
      return response.data
    } catch (error) {
      if (axios.isAxiosError(error)) {
        return rejectWithValue(
          error.response?.data?.error?.message ||
            "Failed to fetch coupon details. Please try again."
        );
      }

      return rejectWithValue(
        "Failed to fetch coupon details. Please try again."
      );
    }
  }
);



const CouponSlice = createSlice({
  name: "couponSlice",
  initialState,
  reducers: {
    clearCouponError: (state) => {
      state.error = null;
    },
    resetCouponPage: state => { state.page = 1 },
    addpage:(state)=>{
        state.page +=1
    },
    minusPage:(state)=>{
        if(state.page>1){
            state.page -=1
        }
    }
  },

  extraReducers: (builder) => {
    builder
      // Add coupon 
      .addCase(addCoupon.pending, (state) => {
        state.loading = true;
        state.error = null;
      })

     
      .addCase(addCoupon.fulfilled, (state) => {
        state.loading = false;
        state.error = null;
      })

   
      .addCase(addCoupon.rejected, (state, action) => {
        state.loading = false;
        state.error =
          (action.payload as string) ||
          action.error.message ||
          "Failed to add coupon. Please try again.";
      })

      //getcoupon
      .addCase(getCoupons.pending, (state, action) => {
        state.listRequestId = action.meta.requestId;
        state.loading = true;
        state.error = null;
      })

      .addCase(getCoupons.fulfilled, (state,action) => {
        if (state.listRequestId !== action.meta.requestId) return;
        state.listRequestId = undefined;
        state.loading = false;
        state.error = null;
        state.Coupons=action.payload.coupons
        state.totalPages = action.payload.totalPages
        state.page = Math.min(state.page, Math.max(1, state.totalPages))
        state.summary = action.payload.summary
        state.totalCoupons = action.payload.totalCoupons
      })

      
      .addCase(getCoupons.rejected, (state, action) => {
        if (state.listRequestId !== action.meta.requestId) return;
        state.listRequestId = undefined;
        state.loading = false;
        if (action.meta.aborted) return;
        state.error =
          (action.payload as string) ||
          action.error.message ||
          "Failed to load coupons. Please try again.";
      })

      //activetoggle
      .addCase(activeToggle.fulfilled, (state) => {
        state.loading = false;
        state.error = null;
      })

      
      .addCase(activeToggle.rejected, (state, action) => {
        state.loading = false;
        state.error =
          (action.payload as string) ||
          action.error.message ||
          "Failed to toggle coupon. Please try again.";
      })

      //deleteCoupon
      .addCase(deleteCoupon.pending, (state) => {
        state.loading = true;
        state.error = null;
      })

      .addCase(deleteCoupon.fulfilled, (state) => {
        state.loading = false;
        state.error = null;
      })

      
      .addCase(deleteCoupon.rejected, (state, action) => {
        state.loading = false;
        state.error =
          (action.payload as string) ||
          action.error.message ||
          "Failed to delete coupon. Please try again.";
      })

     //updateCoupon
      .addCase(updateCoupon.pending, (state) => {
        state.loading = true;
        state.error = null;
      })

      .addCase(updateCoupon.fulfilled, (state) => {
        state.loading = false;
        state.error = null;
      })

      
      .addCase(updateCoupon.rejected, (state, action) => {
        state.loading = false;
        state.error =
          (action.payload as string) ||
          action.error.message ||
          "Failed to update coupon. Please try again.";
      })

      //getbyid
      .addCase(getCouponUsage.pending, (state, action) => {
        state.usageRequestId = action.meta.requestId;
        state.usageError = undefined;
        state.usage = undefined;
      })
      .addCase(getCouponUsage.fulfilled, (state, action) => {
        if (state.usageRequestId !== action.meta.requestId) return;
        state.usageRequestId = undefined;
        state.usage = action.payload;
      })
      .addCase(getCouponUsage.rejected, (state, action) => {
        if (state.usageRequestId !== action.meta.requestId) return;
        state.usageRequestId = undefined;
        if (!action.meta.aborted) state.usageError = action.payload as string;
      })
      .addCase(getCouponById.pending, (state, action) => {
        state.detailRequestId = action.meta.requestId;
        state.loading = true;
        state.error = null;
        state.Coupon = null
      })

      .addCase(getCouponById.fulfilled, (state, action) => {
        if (state.detailRequestId !== action.meta.requestId) return;
        state.detailRequestId = undefined;
        state.loading = false;
        state.error = null;
        state.Coupon = action.payload
      })

      
      .addCase(getCouponById.rejected, (state, action) => {
        if (state.detailRequestId !== action.meta.requestId) return;
        state.detailRequestId = undefined;
        state.loading = false;
        state.error =
          (action.payload as string) ||
          action.error.message ||
          "Failed to get coupon. Please try again.";
      })
  },
});

export const { clearCouponError } = CouponSlice.actions;

export default CouponSlice.reducer;

export const {addpage,minusPage,resetCouponPage} = CouponSlice.actions