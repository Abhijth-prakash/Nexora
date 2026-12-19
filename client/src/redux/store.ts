import { combineReducers, configureStore, createAction, isFulfilled, isPending, isRejected } from "@reduxjs/toolkit";
import type { Middleware, UnknownAction } from "@reduxjs/toolkit";
import bannerReducer, { getVisibleBanners } from "./features/bannerSlice";
import userReducer, { Loginuser, logout, UserProfile, veirifyingOtp } from "./features/userSlice";
import addressReducer from "./features/addressSlice";
import productReducer, { getCategories, getCategoryTree, getProductbyID, getProducts, getReviews } from "./features/productSlice";
import cartReducer from "./features/cartSlice";
import orderReducer from "./features/orderSlice";
import walletReducer from "./features/walletSlice";
import wishlistReducer from "./features/wishlistSlice";
import { advanceSession, announceSession, savePendingVerification, sessionEventKey, setLogoutPending, setSessionExpiredHandler } from "../utils/customerSession";
import { clearCheckoutSession } from "../utils/checkoutAddressDraft";
import socket from "../utils/socket";

export const endCustomerSession = createAction<boolean>("customer/sessionEnded");
const reducers = combineReducers({
  banners: bannerReducer,
  userData: userReducer,
  addressData: addressReducer,
  productData: productReducer,
  cartData: cartReducer,
  orderData: orderReducer,
  walletData: walletReducer,
  wishlistData: wishlistReducer,
});

type State = ReturnType<typeof reducers>;
const publicReads = [getVisibleBanners, getCategories, getCategoryTree, getProductbyID, getProducts, getReviews];
const isPublicRead = (action: UnknownAction) => publicReads.some(thunk =>
  [thunk.pending.type, thunk.fulfilled.type, thunk.rejected.type].includes(action.type));
const establishesSession = isFulfilled(Loginuser, veirifyingOtp);
const isNewIdentity = (state: State, action: UnknownAction) =>
  establishesSession(action) || (UserProfile.fulfilled.match(action) &&
    state.userData.user?._id !== action.payload?._id);
const beginsSignIn = isPending(Loginuser, veirifyingOtp);
const resetAction = { type: "@@session/reset" };

function rootReducer(state: State | undefined, action: UnknownAction): State {
  if (state && (endCustomerSession.match(action) || logout.pending.match(action) || beginsSignIn(action) || isNewIdentity(state, action))) {
    state = {
      ...state,
      userData: {
        ...userReducer(undefined, resetAction),
        isStale: endCustomerSession.match(action) && action.payload,
        sessionVersion: state.userData.sessionVersion + 1,
      },
      addressData: addressReducer(undefined, resetAction),
      orderData: orderReducer(undefined, resetAction),
      walletData: walletReducer(undefined, resetAction),
      wishlistData: wishlistReducer(undefined, resetAction),
      cartData: { ...cartReducer(undefined, resetAction), guestItems: state.cartData.guestItems },
      productData: {
        ...state.productData,
        loading: state.productData.productsRequest !== null,
        review: null,
        hasPurchased: false,
        hasReviewed: false,
        canReview: false,
      },
    };
  }
  return reducers(state, action);
}

export function createStore() {
  const pending = new Set<string>();
  const customerSession: Middleware<object, State> = api => next => action => {
    if (typeof action !== "object" || action === null || !("type" in action)) return next(action);
    const event = action as UnknownAction;
    if (!isPublicRead(event)) {
      if (isPending(event)) pending.add(event.meta.requestId);
      if ((isFulfilled(event) || isRejected(event)) && !pending.delete(event.meta.requestId)) return;
    }

    const loggingOut = logout.pending.match(event);
    const signedIn = establishesSession(event);
    const signingIn = beginsSignIn(event);
    const identityChanged = isNewIdentity(api.getState(), event);
    if (loggingOut || signingIn || endCustomerSession.match(event) || identityChanged) {
      advanceSession();
      pending.clear();
      if (loggingOut || signingIn) pending.add(event.meta.requestId);
      if (loggingOut) {
        setLogoutPending(true);
        announceSession("logout");
      }
      if (loggingOut || endCustomerSession.match(event) || api.getState().userData.logged) clearCheckoutSession();
      if (loggingOut || endCustomerSession.match(event) || identityChanged) savePendingVerification(null);
      socket.disconnect();
    }
    if (logout.fulfilled.match(event) || signedIn) setLogoutPending(false);
    if (UserProfile.rejected.match(event) && api.getState().userData.logged) {
      // A failed revalidation must discard cached customer data too.
      return api.dispatch(endCustomerSession(false));
    }
    const result = next(action);
    if (signedIn) announceSession("login");
    return result;
  };
  return configureStore({ reducer: rootReducer, middleware: defaults => defaults().concat(customerSession) });
}

export const store = createStore();
setSessionExpiredHandler(() => {
  if (store.getState().userData.logged) store.dispatch(endCustomerSession(false));
});
if (typeof window !== "undefined") {
  window.addEventListener("storage", event => {
    if (event.key !== sessionEventKey || !event.newValue) return;
    try {
      const { change } = JSON.parse(event.newValue);
      if (change === "login" && !store.getState().userData.loggingOut) {
        setLogoutPending(false);
        store.dispatch(endCustomerSession(true));
      } else if (change === "logout") {
        store.dispatch(endCustomerSession(false));
      }
    } catch { /* Ignore unrelated or malformed browser data. */ }
  });
}

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
