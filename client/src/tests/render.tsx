import bannerReducer from "../redux/features/bannerSlice";
import { configureStore } from "@reduxjs/toolkit";
import userReducer from "../redux/features/userSlice";
import addressReducer from '../redux/features/addressSlice'
import productReducer from '../redux/features/productSlice'
import cartReducer from '../redux/features/cartSlice'
import orderReducer from '../redux/features/orderSlice'
import walletReducer from '../redux/features/walletSlice'
import wishlistReducer from "../redux/features/wishlistSlice"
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
      userData: userReducer,
      addressData:addressReducer,
      productData:productReducer,
      cartData:cartReducer,
      orderData:orderReducer,
      wishlistData: wishlistReducer,
      walletData:walletReducer
    },
  })
  return {
    store,
    ...render(<Provider store={store}>
      <MemoryRouter initialEntries={options.initialEntries}>{ui}</MemoryRouter>
    </Provider>),
  }
}
