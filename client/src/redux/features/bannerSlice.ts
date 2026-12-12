import { createAsyncThunk, createSlice } from "@reduxjs/toolkit"
import { BannerApi } from "../../utils/api"
import type { PublicBanner } from "../../utils/apiTypes"

interface BannerState {
  items: PublicBanner[]
  status: "idle" | "loading" | "ready" | "error"
}

const initialState: BannerState = { items: [], status: "idle" }

export const getVisibleBanners = createAsyncThunk<PublicBanner[], void, { state: { banners: BannerState } }>(
  "banners/getVisible",
  () => BannerApi.getVisible(),
  { condition: (_, { getState }) => getState().banners.status !== "loading" },
)

const bannerSlice = createSlice({
  name: "banners",
  initialState,
  reducers: {},
  extraReducers: builder => builder
    .addCase(getVisibleBanners.pending, state => {
      state.items = []
      state.status = "loading"
    })
    .addCase(getVisibleBanners.fulfilled, (state, action) => {
      state.items = action.payload
      state.status = "ready"
    })
    .addCase(getVisibleBanners.rejected, state => {
      state.status = "error"
    }),
})

export default bannerSlice.reducer
