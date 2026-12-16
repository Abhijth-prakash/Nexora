import { createAsyncThunk, createSlice } from "@reduxjs/toolkit"
import type { Basecategory, BaseProduct, BaseReview } from "../../utils/baseTypes"
import axios from "axios"
import { ProductApi } from "../../utils/api"
import type { CategoryTreeItem, GetReviewParams } from "../../utils/apiTypes"
import type { PayloadAction } from "@reduxjs/toolkit"
import type { CreateReviewPayload, UpdateReviewPayload } from "../../components/ReviewForm"




type ProductState = {
  categories: Basecategory[]
  loading: boolean
  error: string | null
  products: BaseProduct[]
  product: BaseProduct | null
  page: number
  totalpages: number
  categoryTree: CategoryTreeItem[]
  categoryTreeStatus: "idle" | "loading" | "ready" | "error"
  brand: string[]
  brands: string[]
  category: string
  subCategory: string
  sort: string
  minPrice: number
  maxPrice: number
  categoriesLimit: number | null
  productsKey: string | null
  productsRequest: { id: string; key: string } | null
  productsFailure: { key: string; message: string } | null
  review:BaseReview | null
  reviews:BaseReview[]
  hasPurchased:boolean
  hasReviewed:boolean
  canReview:boolean
}

const initialState: ProductState = {
  categories: [],
  loading: false,
  error: null,
  products: [],
  product: null,
  page: 1,
  totalpages: 3,
  categoryTree: [],
  categoryTreeStatus: "idle",
  brand: [],
  brands: [],
  category: '',
  subCategory: '',
  sort: '',
  minPrice: 0,
  maxPrice: 10000,
  categoriesLimit: null,
  productsKey: null,
  productsRequest: null,
  productsFailure: null,
  review:null,
  reviews:[],
  hasPurchased:false,
  hasReviewed:false,
  canReview:false
}

type GetProductsArgs = {
  limit: number
  slug: string
  page: number
  subCategory: string
  category: string
  brand: string[]
  minprice: number
  maxprice: number
  sort: string
}

export const productRequestKey = (args: GetProductsArgs) => JSON.stringify(args)

const pendingProductReads = new WeakMap<
  () => unknown,
  Map<string, ReturnType<typeof ProductApi.getProducts>>
>()

const getProductState = (getState: () => unknown) =>
  (getState() as { productData: ProductState }).productData

// get categories
export const getCategories = createAsyncThunk(
  'users/categories',
  async (limit: number, { rejectWithValue }) => {
    try {
      const response = await ProductApi.getCategories(limit)
      return response.data
    } catch (error) {
      if (axios.isAxiosError(error)) {
        return rejectWithValue(
          error.response?.data?.error?.message ||
          "Get categories failed. Please try again."
        )
      }
      return rejectWithValue("Get categories failed. Please try again.")
    }
  },
  {
    condition: (limit, { getState }) => {
      const s = getProductState(getState)
      if (s.categories.length > 0 && s.categoriesLimit === limit) return false
    }
  }
)

// get products
export const getProducts = createAsyncThunk(
  'users/products',
  async (args: GetProductsArgs, { getState, rejectWithValue }) => {
    const { limit, slug, page, subCategory, category, brand, minprice, maxprice, sort } = args
    const key = productRequestKey(args)
    const reads = pendingProductReads.get(getState) ??
      new Map<string, ReturnType<typeof ProductApi.getProducts>>()
    pendingProductReads.set(getState, reads)
    try {
      let request = reads.get(key)
      if (!request) {
        request = ProductApi.getProducts(limit, slug, page, subCategory, category, brand, minprice, maxprice, sort)
          .finally(() => { reads.delete(key) })
        reads.set(key, request)
      }
      const response = await request
      return response.data
    } catch (error) {
      if (axios.isAxiosError(error)) {
        return rejectWithValue(
          error.response?.data?.error?.message ||
          "Get products failed. Please try again."
        )
      }
      return rejectWithValue("Get products failed. Please try again.")
    }
  },
  {
    condition: (args, { getState }) => {
      const s = getProductState(getState)
      const key = productRequestKey(args)
      if (s.productsRequest?.key === key) return false
      return Boolean(s.productsRequest) || s.productsKey !== key
    }
  }
)

// get product by id
export const getProductbyID = createAsyncThunk(
  'users/product by id',
  async (id: string, { rejectWithValue }) => {
    try {
      const response = await ProductApi.getProductbyID(id)
      return response.data
    } catch (error) {
      if (axios.isAxiosError(error)) {
        return rejectWithValue(
          error.response?.data?.error?.message ||
          "Get product failed. Please try again."
        )
      }
      return rejectWithValue("Get product failed. Please try again.")
    }
  }
)

// get category tree
export const getCategoryTree = createAsyncThunk(
  'users/categoryTree',
  async (_, { rejectWithValue }) => {
    try {
      const response = await ProductApi.getCategoryTree()
      return response.data.filter(category => category.isVisible !== false)
    } catch (error) {
      return rejectWithValue("Failed to load categories")
    }
  },
  {
    condition: (_, { getState }) => {
      const { categoryTreeStatus } = getProductState(getState)
      return categoryTreeStatus !== "loading" && categoryTreeStatus !== "ready"
    }
  }
)





//createReview
export const createReview = createAsyncThunk(
  'users/createReview',
  async (payload: CreateReviewPayload, { rejectWithValue }) => {
    try {
      const response = await ProductApi.createReview(payload)
      return response.data
    } catch (error: any) {
      return rejectWithValue(
        error?.response?.data?.error?.message ||
        error?.response?.data?.message ||
        "Failed to add review"
      )
    }
  }
)

//getReviews
export const getReviews = createAsyncThunk(
  'users/getReviews',
  async (params: GetReviewParams, { rejectWithValue }) => {
    try {
      const response = await ProductApi.getReviews(params)
      return response.data
    } catch (error: any) {
      return rejectWithValue(
        error?.response?.data?.message || "Failed to fetch reviews"
      )
    }
  }
)


//updateReview
export const updateReview = createAsyncThunk(
  'users/updateReview',
  async (
    { reviewId, data }: { reviewId: string; data: UpdateReviewPayload },
    { rejectWithValue }
  ) => {
    try {
      const response = await ProductApi.updateReview(reviewId, data)
      return response.data
    } catch (error: any) {
      return rejectWithValue(
        error?.response?.data?.message || 'Failed to update review'
      )
    }
  }
)



// checkReviewEligibility
export const checkReviewEligibility = createAsyncThunk(
  'users/checkReviewEligibility',
  async (
    { productId, variantId }: { productId: string; variantId: string | null },
    { rejectWithValue }
  ) => {
    try {
      const response = await ProductApi.checkReviewEligibility(productId, variantId)
      return response.data
    } catch (error: any) {
      return rejectWithValue(
        error?.response?.data?.message ||
          'Failed to check review eligibility'
      )
    }
  }
)


export const ProductSlice = createSlice({
  name: "product",
  initialState,
  reducers: {
    addpage: (state) => {
      state.page += 1
    },
    minupage: (state) => {
      if (state.page > 1) {
        state.page -= 1
      }
    },
    setBrand: (state, action: PayloadAction<string[]>) => {
      state.brand = action.payload
      state.page = 1
    },
    setCategory: (state, action: PayloadAction<string>) => {
      state.category = action.payload
      state.subCategory = ''
      state.page = 1
    },
    setSubCategory: (state, action: PayloadAction<string>) => {
      state.subCategory = action.payload
      state.page = 1
    },

    // Clear cached products when entering the home page
    clearProducts: (state) => {
      state.products = []
      state.productsKey = null
    },

    resetFilters: (state) => {
      state.brand = []
      state.brands = []
      state.category = ''
      state.subCategory = ''
      state.sort = ''
      state.minPrice = 0
      state.maxPrice = 10000
      state.page = 1
      state.products = []
      state.productsKey = null
    },
  },
  extraReducers: (build) => {
    build
      // get categories
      .addCase(getCategories.pending, (state) => {
        state.loading = true
      })
      .addCase(getCategories.fulfilled, (state, action) => {
        state.loading = false
        state.categories = action.payload
        state.categoriesLimit = action.meta.arg
      })
      .addCase(getCategories.rejected, (state) => {
        state.loading = false
      })

      // get products
      .addCase(getProducts.pending, (state, action) => {
        state.loading = true
        state.productsRequest = { id: action.meta.requestId, key: productRequestKey(action.meta.arg) }
        state.productsFailure = null
      })
      .addCase(getProducts.fulfilled, (state, action) => {
        if (state.productsRequest?.id !== action.meta.requestId) return
        state.loading = false
        state.productsRequest = null
        state.products = action.payload
        state.brands = [...new Set(action.payload.map(product => product.brand))]
        state.productsKey = productRequestKey(action.meta.arg)
      })
      .addCase(getProducts.rejected, (state, action) => {
        if (state.productsRequest?.id !== action.meta.requestId) return
        state.loading = false
        state.productsRequest = null
        state.productsFailure = {
          key: productRequestKey(action.meta.arg),
          message: typeof action.payload === "string" ? action.payload : "Could not load products.",
        }
      })

      // get product by id
      .addCase(getProductbyID.pending, (state) => {
        state.loading = true
        state.product = null
      })
      .addCase(getProductbyID.fulfilled, (state, action) => {
        state.loading = false
        state.product = action.payload
      })
      .addCase(getProductbyID.rejected, (state) => {
        state.loading = false
      })

      // get category tree
      .addCase(getCategoryTree.pending, (state) => {
        state.categoryTreeStatus = "loading"
      })
      .addCase(getCategoryTree.fulfilled, (state, action) => {
        state.categoryTreeStatus = "ready"
        state.categoryTree = action.payload
      })
      .addCase(getCategoryTree.rejected, (state) => {
        state.categoryTreeStatus = "error"
      })

      // get Reviews tree
      .addCase(getReviews.pending, (state) => {
        state.loading = true
      })
      .addCase(getReviews.fulfilled, (state, action) => {
        state.loading = false
        state.reviews = action.payload.reviews
      })
      .addCase(getReviews.rejected, (state) => {
        state.loading = false
      })

      //updateReview
      .addCase(updateReview.pending, (state) => {
        state.loading = true
      })
      .addCase(updateReview.fulfilled, (state) => {
        state.loading = false
      })
      .addCase(updateReview.rejected, (state) => {
        state.loading = false
      })


      //checkReviewEligibility
      .addCase(checkReviewEligibility.pending, (state) => {
        state.loading = true
      })
      .addCase(checkReviewEligibility.fulfilled, (state,action) => {
        state.loading = false
        state.hasPurchased = action.payload.hasPurchased
        state.hasReviewed = action.payload.hasReviewed
        state.canReview = action.payload.canReview
      })
      .addCase(checkReviewEligibility.rejected, (state) => {
        state.loading = false
      })
  }
})

export default ProductSlice.reducer

export const {
  addpage,
  minupage,
  setBrand,
  setCategory,
  setSubCategory,
  clearProducts,
  resetFilters
} = ProductSlice.actions
