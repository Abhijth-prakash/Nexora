import bannerReducer from "../redux/features/bannerSlice";
import { configureStore } from "@reduxjs/toolkit";
import adminSlice from '../redux/features/adminSlice'
import userSlice from '../redux/features/userSlice'
import categorySlice from '../redux/features/categorySlice'
import prodcutSLice from '../redux/features/ProductSlice'
import CouponSLice from '../redux/features/CouponSlice'
import OrderSlice from '../redux/features/orderSlice'


import type { ReactElement } from "react"
import { render } from "@testing-library/react"
import { Provider } from "react-redux"
import { MemoryRouter } from "react-router-dom"
import type { ComponentProps } from "react"

export function renderApp(ui: ReactElement, options: {
  initialEntries?: ComponentProps<typeof MemoryRouter>["initialEntries"]
} = {}) {
  const store = configureStore({
    reducer: {
      banners: bannerReducer,
      AdminData:adminSlice,
      UsersData:userSlice,
      categoryData:categorySlice,
      productData:prodcutSLice,
      couponData:CouponSLice,
      orderData:OrderSlice
    },
  })
  return {
    store,
    ...render(<Provider store={store}>
      <MemoryRouter initialEntries={options.initialEntries}>{ui}</MemoryRouter>
    </Provider>),
  }
}
