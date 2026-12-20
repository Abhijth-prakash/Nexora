import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import axios from "axios";
import { orderApi } from "../../utils/api";
import type { Baseorder, BaseReturn } from "../../utils/BaseType";

export type OrderQuery = {
    page: number
    search: string
    status: string
    payment: string
}

export type OrderStats = {
    total: number
    confirmed: number
    shipped: number
    delivered: number
}

export type OrderState = {
    orders: Baseorder[]
    loading: boolean
    error: string | null
    page: number
    pages: number | null
    totalOrders: number
    stats: OrderStats
    lastQuery: OrderQuery | null
    requestId?: string
    detail?: Baseorder
    detailRequestId?: string
    detailError?: string
    returns:BaseReturn[]
}

const initialState: OrderState = {
    orders: [],
    loading: false,
    error: null,
    page: 1,
    pages: null,
    totalOrders: 0,
    stats: { total: 0, confirmed: 0, shipped: 0, delivered: 0 },
    lastQuery: null,
    returns:[]
}


// ================= GET ORDERS =================

export const getOrders = createAsyncThunk(
  "admin/getorders",

  async ({ page, search, status, payment }: OrderQuery, { rejectWithValue, signal }) => {
    try {

      const response = await orderApi.getOrders(page,search,status,payment,signal)
      return response.data

    } catch (error) {

      if (axios.isAxiosError(error)) {
        return rejectWithValue(
          error.response?.data?.error?.message ||
          "Failed to get orders. Please try again."
        )
      }

      return rejectWithValue(
        "Failed to get orders. Please try again."
      )
    }
  }
)


// The API supports ID search. Keep this lookup independent of list pagination and stats.
export const getOrderDetail = createAsyncThunk(
  "admin/getOrderDetail",
  async ({ id, pending }: { id: string; pending: boolean }, { signal, rejectWithValue }) => {
    try {
      // The default listing excludes pending payments.
      const response = await orderApi.getOrders(1, id, "", pending ? "pending" : "", signal)
      return response.data.orders.find(order => order._id === id)
    } catch (error) {
      const message = axios.isAxiosError(error) && error.response?.data?.error?.message
      return rejectWithValue(message || "Failed to fetch order details. Please try again.")
    }
  }
)

// ================= UPDATE ORDER STATUS =================

export const confirmCodCollection = createAsyncThunk(
  "admin/confirmCodCollection",
  async (id: string, { rejectWithValue }) => {
    try {
      return (await orderApi.confirmCodCollection(id)).data
    } catch (error) {
      const message = axios.isAxiosError(error) && error.response?.data?.error?.message
      return rejectWithValue(message || "Could not confirm COD collection. Refresh and verify the order.")
    }
  }
)

export const updateOrderStatus = createAsyncThunk(
  "admin/updateOrderStatus",

  async ({id,status}:{id:string,status:string}, { rejectWithValue }) => {
    try {

      const response = await orderApi.updateOrderStatus(id,status)
      return response.data

    } catch (error) {

      if (axios.isAxiosError(error)) {
        return rejectWithValue(
          error.response?.data?.error?.message ||
          "Failed to update order status. Please try again."
        )
      }

      return rejectWithValue(
        "Failed to update order status. Please try again."
      )
    }
  }
)



export const updateReturnStatus = createAsyncThunk(
  "admin/updateReturnStatus",

  async (
    {
      returnId,
      status,
      adminNote,
      rejectionReason,
    }: {
      returnId: string;
      status: string;
      adminNote?: string;
      rejectionReason?: string;
    },
    { rejectWithValue }
  ) => {
    try {
      const response = await orderApi.updateReturnStatus(
        returnId,
        status,
        adminNote,
        rejectionReason
      );

      return response.data;
    } catch (error) {
      if (axios.isAxiosError(error)) {
        return rejectWithValue(
          error.response?.data?.error?.message ||
            "Failed to update return status. Please try again."
        );
      }

      return rejectWithValue(
        "Failed to update return status. Please try again."
      );
    }
  }
);


export const getAllReturns = createAsyncThunk(
  "admin/getAllReturns",
  async (_, { rejectWithValue, signal }) => {
    try {
      const response = await orderApi.getAllReturns(signal);

      return response.data;
    } catch (error) {
      if (axios.isAxiosError(error)) {
        return rejectWithValue(
          error.response?.data?.error?.message ||
            "Failed to fetch returns. Please try again."
        );
      }

      return rejectWithValue(
        "Failed to fetch returns. Please try again."
      );
    }
  }
);


// ================= SLICE =================

const orderSlice = createSlice({

    name: "adminorderslice",

    initialState,

    reducers: {},

    extraReducers: (build) => {

        build

        .addCase(getOrderDetail.pending, (state, action) => {
            state.detailRequestId = action.meta.requestId
            state.detail = undefined
            state.detailError = undefined
        })
        .addCase(getOrderDetail.fulfilled, (state, action) => {
            if (state.detailRequestId !== action.meta.requestId) return
            state.detailRequestId = undefined
            state.detail = action.payload
        })
        .addCase(getOrderDetail.rejected, (state, action) => {
            if (state.detailRequestId !== action.meta.requestId) return
            state.detailRequestId = undefined
            if (!action.meta.aborted) state.detailError = action.payload as string
        })

        //get orders
        .addCase(getOrders.pending, (state, action) => {
            state.requestId = action.meta.requestId
            state.loading = true
            state.error = null
        })

        .addCase(getOrders.fulfilled, (state, action) => {
            if (state.requestId !== action.meta.requestId) return
            state.requestId = undefined
            state.loading = false
            state.orders = action.payload.orders
            state.page = action.payload.currentPage
            state.pages = action.payload.totalPages
            state.totalOrders = action.payload.totalOrders
            state.stats = action.payload.stats
            state.lastQuery = action.meta.arg
        })

        .addCase(getOrders.rejected, (state, action) => {
            if (state.requestId !== action.meta.requestId) return
            state.requestId = undefined
            state.loading = false
            if (action.meta.aborted) return
            state.error = (action.payload as string) || "Failed to get orders"
        })

        //get all returns
        .addCase(getAllReturns.pending, (state, action) => {
            state.requestId = action.meta.requestId
            state.loading = true
            state.error = null
        })

        .addCase(getAllReturns.fulfilled, (state, action) => {
            if (state.requestId !== action.meta.requestId) return
            state.requestId = undefined
            state.loading = false
            state.returns = action.payload
           
        })

        .addCase(getAllReturns.rejected, (state, action) => {
            if (state.requestId !== action.meta.requestId) return
            state.requestId = undefined
            state.loading = false
            if (action.meta.aborted) return
            state.error = (action.payload as string) || "Failed to get orders"
        })
    }
})


export default orderSlice.reducer
