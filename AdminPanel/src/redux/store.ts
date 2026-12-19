import bannerReducer from "./features/bannerSlice";
import { combineReducers, configureStore, isPending, isFulfilled, isRejected, type Middleware, type UnknownAction } from "@reduxjs/toolkit";
import adminSlice, { adminSessionEvent, checkAdminSession, clearAdminSession, login, Logout } from './features/adminSlice'
import userSlice from './features/userSlice'
import categorySlice from './features/categorySlice'
import prodcutSLice from './features/ProductSlice'
import CouponSLice from './features/CouponSlice'
import OrderSlice from './features/orderSlice'


const reducers = combineReducers({
    banners: bannerReducer,
    AdminData:adminSlice,
    UsersData:userSlice,
    categoryData:categorySlice,
    productData:prodcutSLice,
    couponData:CouponSLice,
    orderData:OrderSlice
});

type State = ReturnType<typeof reducers>;

function resetsSession(state: State | undefined, action: UnknownAction) {
  return clearAdminSession.match(action) || Logout.pending.match(action) || login.pending.match(action)
    || (checkAdminSession.rejected.match(action) && !action.meta.aborted)
    || (checkAdminSession.fulfilled.match(action) && state?.AdminData.admin?._id !== action.payload.admin._id);
}

export function createStore() {
  // Discard completions from the previous login, including requests still in flight at logout.
  const pending = new Set<string>();
  const session: Middleware<object, State> = api => next => action => {
    const event = action as UnknownAction;
    if ((isFulfilled(event) || isRejected(event)) && !pending.delete(event.meta.requestId)) return;
    if (resetsSession(api.getState(), event)) pending.clear();
    if (isPending(event)) pending.add(event.meta.requestId);
    if (Logout.pending.match(event) || login.fulfilled.match(event)) {
      // Notify other tabs without exposing an identity or credential.
      try {
        localStorage.setItem(adminSessionEvent, Logout.pending.match(event) ? "logout" : String(Date.now()));
      } catch { /* Private browsing may disable storage. */ }
    }
    return next(action);
  };
  return configureStore({
    reducer: (state: State | undefined, action: UnknownAction) =>
      reducers(resetsSession(state, action) ? undefined : state, action),
    middleware: defaults => defaults().concat(session),
  });
}

export const store = createStore();

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;