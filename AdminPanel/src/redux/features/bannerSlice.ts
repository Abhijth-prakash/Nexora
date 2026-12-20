import { createAsyncThunk, createSlice } from "@reduxjs/toolkit"
import axios from "axios"
import { BannerApi } from "../../utils/api"
import type { AdminBanner, AdminBannerList, AdminBannerQuery } from "../../utils/apiTypes"

type BannerError = { message: string; unauthorized: boolean }
type BannerState = {
  result: AdminBannerList | null
  error: BannerError | null
  requestId: string | null
}
type ThunkConfig = { rejectValue: BannerError }

const initialState: BannerState = { result: null, error: null, requestId: null }

function getError(error: unknown, fallback: string): BannerError {
  if (axios.isAxiosError<{ error?: { message?: string; details?: { message: string }[] } }>(error)) {
    const responseError = error.response?.data?.error
    return {
      message: responseError?.details?.[0]?.message || responseError?.message || fallback,
      unauthorized: error.response?.status === 401 || error.response?.status === 403,
    }
  }
  return { message: fallback, unauthorized: false }
}

export const getBanners = createAsyncThunk<AdminBannerList, AdminBannerQuery, ThunkConfig>(
  "banners/list",
  async (query, { signal, rejectWithValue }) => {
    try {
      return await BannerApi.list(query, signal)
    } catch (error) {
      return rejectWithValue(getError(error, "Could not load banners. Please try again."))
    }
  },
)

export const saveBanner = createAsyncThunk<AdminBanner, { form: FormData; id?: string }, ThunkConfig>(
  "banners/save",
  async ({ form, id }, { rejectWithValue }) => {
    try {
      return await BannerApi.save(form, id)
    } catch (error) {
      return rejectWithValue(getError(error, "Could not save the banner. Please try again."))
    }
  },
)

export const deleteBanner = createAsyncThunk<{ cleanupPending: boolean }, string, ThunkConfig>(
  "banners/delete",
  async (id, { rejectWithValue }) => {
    try {
      return await BannerApi.remove(id)
    } catch (error) {
      return rejectWithValue(getError(error, "Could not delete the banner. Please try again."))
    }
  },
)

export const setBannerVisibility = createAsyncThunk<AdminBanner, { id: string; isVisible: boolean }, ThunkConfig>(
  "banners/visibility",
  async ({ id, isVisible }, { rejectWithValue }) => {
    try {
      return await BannerApi.setVisibility(id, isVisible)
    } catch (error) {
      return rejectWithValue(getError(error, "Could not update banner visibility. Please try again."))
    }
  },
)

const bannerSlice = createSlice({
  name: "banners",
  initialState,
  reducers: {},
  extraReducers: builder => builder
    .addCase(getBanners.pending, (state, action) => {
      state.requestId = action.meta.requestId
      state.result = null
      state.error = null
    })
    .addCase(getBanners.fulfilled, (state, action) => {
      if (state.requestId !== action.meta.requestId) return
      state.requestId = null
      state.result = action.payload
    })
    .addCase(getBanners.rejected, (state, action) => {
      if (state.requestId !== action.meta.requestId) return
      state.requestId = null
      state.error = action.payload ?? null
    }),
})

export default bannerSlice.reducer
