import { createAsyncThunk, createSlice, isAnyOf } from "@reduxjs/toolkit"
import axios from "axios"
import { WishlistApi } from "../../utils/api"
import type { WishlistItem, WishlistSelection } from "../../utils/apiTypes"

type WishlistState = {
  items: WishlistItem[]
  // A direct product visit can resolve just one selection before the full list is loaded.
  ids: Record<string, string | null>
  pending: Record<string, boolean>
  loading: boolean
  loaded: boolean
  error: string | null
}

const initialState: WishlistState = {
  items: [], ids: {}, pending: {}, loading: false, loaded: false, error: null,
}

export const wishlistKey = ({ productId, variantId }: WishlistSelection) => `${productId}:${variantId ?? ""}`
const thunk = createAsyncThunk.withTypes<{ state: { wishlistData: WishlistState }; rejectValue: string }>()
const message = (error: unknown): string =>
  (axios.isAxiosError(error) && error.response?.data?.error?.message) || "Wishlist unavailable. Please try again."

export const getWishlist = thunk("wishlist/list", async (_, { getState, rejectWithValue }) => {
  try {
    const before = getState().wishlistData.items
    const { data } = await WishlistApi.list()
    // Navigation may start this read while a previous heart click is still saving.
    // New writes are blocked during the read. Refresh if that earlier write completed.
    return before === getState().wishlistData.items ? data : (await WishlistApi.list()).data
  } catch (error) {
    return rejectWithValue(message(error))
  }
}, { condition: (_, { getState }) => !getState().wishlistData.loading })

const canStart = (selection: WishlistSelection, { getState }: { getState: () => { wishlistData: WishlistState } }) => {
  const state = getState().wishlistData
  return !state.loading && !state.pending[wishlistKey(selection)]
}

export const checkWishlist = thunk("wishlist/status", async (selection: WishlistSelection, { rejectWithValue }) => {
  try {
    return (await WishlistApi.status(selection)).data
  } catch (error) {
    return rejectWithValue(message(error))
  }
}, { condition: canStart })

export const addToWishlist = thunk("wishlist/add", async (selection: WishlistSelection, { rejectWithValue }) => {
  try {
    return (await WishlistApi.add(selection)).data
  } catch (error) {
    return rejectWithValue(message(error))
  }
}, { condition: canStart })

export const removeFromWishlist = thunk("wishlist/remove", async (
  selection: WishlistSelection & { itemId: string }, { rejectWithValue }
) => {
  try {
    return (await WishlistApi.remove(selection.itemId)).data
  } catch (error) {
    return rejectWithValue(message(error))
  }
}, { condition: canStart })

const wishlistSlice = createSlice({
  name: "wishlist",
  initialState,
  reducers: {},
  extraReducers: builder => {
    builder
      .addCase(getWishlist.pending, state => {
        state.loading = true
        state.error = null
      })
      .addCase(getWishlist.fulfilled, (state, { payload }) => {
        state.loading = false
        state.loaded = true
        state.items = payload
        state.ids = Object.fromEntries(payload.map(item => [wishlistKey(item), item._id]))
      })
      .addCase(getWishlist.rejected, (state, action) => {
        state.loading = false
        state.error = action.payload ?? "Unable to load wishlist"
      })
      .addCase(checkWishlist.fulfilled, (state, { meta, payload }) => {
        if (!state.loaded) state.ids[wishlistKey(meta.arg)] = payload.isWishlisted ? payload.itemId : null
      })
      .addCase(addToWishlist.fulfilled, (state, { payload }) => {
        const key = wishlistKey(payload)
        state.ids[key] = payload._id
        state.items = [payload, ...state.items.filter(item => wishlistKey(item) !== key)]
      })
      .addCase(removeFromWishlist.fulfilled, (state, { meta, payload }) => {
        state.ids[wishlistKey(meta.arg)] = null
        state.items = state.items.filter(item => item._id !== payload.itemId)
      })
      .addMatcher(isAnyOf(checkWishlist.pending, addToWishlist.pending, removeFromWishlist.pending), (state, action) => {
        state.pending[wishlistKey(action.meta.arg)] = true
      })
      .addMatcher(isAnyOf(checkWishlist.settled, addToWishlist.settled, removeFromWishlist.settled), (state, action) => {
        delete state.pending[wishlistKey(action.meta.arg)]
      })
  },
})

export default wishlistSlice.reducer
