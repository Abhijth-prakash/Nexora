import { ListSkeleton } from "../../loading/skeleton"
import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { toast } from "react-toastify";

import { useAppDispatch, useAppSelector } from "../../redux/hooks";
import {
  getOrderSummary,
  GenerateOrder,
  clearOrderErrors,
} from "../../redux/features/orderSlice";
import { UserProfile } from "../../redux/features/userSlice";
import { getCart, getCoupons } from "../../redux/features/cartSlice";
import { ADDRESS_LIMIT, getAddress } from "../../redux/features/addressSlice";
import AddressForm from "../Address/AddressForm";
import type { AddressFormData } from "../../utils/Validation";
import { checkoutCouponContext, getCheckoutCoupon, setCheckoutCoupon, isInvalidCheckoutCoupon, clearAddressDraft, deliveryAddressId, readAddressDraft, readCheckoutHistoryState, saveAddressDraft } from "../../utils/checkoutAddressDraft";
import type { BaseAddress } from "../../utils/baseTypes";

const Checkout = () => {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const location = useLocation();

  const { user, isStale } = useAppSelector((state) => state.userData);
  const userId = user?._id;
  const routeState = readCheckoutHistoryState(location.state);
  const checkout = readAddressDraft(location.key, userId)?.checkout ?? routeState;
  const isBuyNow = Boolean(checkout?.isBuyNow);
  const buyNowItem = checkout?.buyNowItem;
  // "" means "no coupon" and is sent to the server explicitly
  const couponContext = checkoutCouponContext(buyNowItem);
  const [couponOverride, selectCoupon] = useState<{ context: string; id: string }>();
  const appliedCouponId = (couponOverride?.context === couponContext ? couponOverride.id : undefined)
    ?? getCheckoutCoupon(couponContext) ?? checkout?.couponId ?? "";
  const setAppliedCouponId = (id: string) => {
    setCheckoutCoupon(couponContext, id);
    selectCoupon({ context: couponContext, id });
  };

  const {
    subtotal,
    finalAmount,
    discount,
    coupon,
    loading,
    ordererrors,
    checkoutItems,
  } = useAppSelector((state) => state.orderData);

  const { cartItems, coupons } = useAppSelector((state) => state.cartData);
  const { address, loading: addressLoading, error: addressError, fetched: addressesFetched } =
    useAppSelector((state) => state.addressData);
  const [previousAddressIds, setPreviousAddressIds] = useState<Set<string> | null>(null);
  const [preferredAddress, setSelectedAddress] = useState<string>();

  const addresses: BaseAddress[] = Array.isArray(address) ? address : [];
  const selectedAddress = deliveryAddressId(addresses, preferredAddress ?? checkout?.addressId);
  const addressLimitReached = addresses.length >= ADDRESS_LIMIT;

  const selectNewAddress = (updated: BaseAddress[], submitted: AddressFormData) => {
    const added = updated.filter(({ _id }) => !previousAddressIds?.has(_id));
    const created = added.length === 1 ? added[0] : added.find((item) =>
      item.fullName === submitted.fullName.trim() &&
      item.address === submitted.address.trim() &&
      item.zipCode === submitted.zipCode.trim() &&
      item.phone === submitted.phone.trim().replace(/[ ()-]/g, "")
    );
    if (created) setSelectedAddress(created._id);
    else toast.info("Select your new delivery address from the list.");
  };

  const availableCoupons: any[] = Array.isArray(coupons)
    ? coupons
    : (coupons as any)?.coupons ?? (coupons as any)?.data ?? [];

  // Coupon shown in the UI: prefer the server's coupon, fall back to the
  // selected coupon id (needed for Buy Now where the store may not return it)
  const appliedCouponDetails =
    coupon ??
    availableCoupons.find((c: any) => (c._id ?? c.id) === appliedCouponId);

  // If the server rejected the coupon (ordererrors set), don't show it as applied
  const hasAppliedCoupon =
    Boolean(coupon) || (Boolean(appliedCouponId) && !ordererrors);

  // Determine items to display (isolated from cart for Buy Now)
  const displayItems = isBuyNow
    ? checkoutItems?.length
      ? checkoutItems
      : buyNowItem
      ? [
          {
            _id: buyNowItem.productId,
            productId: buyNowItem.productId,
            variantId: buyNowItem.variantId,
            name: buyNowItem.name,
            brand: buyNowItem.brand,
            size: buyNowItem.size,
            price: buyNowItem.price,
            quantity: buyNowItem.quantity,
            image: buyNowItem.image,
            lineTotal: (buyNowItem.price ?? 0) * (buyNowItem.quantity ?? 1),
          },
        ]
      : []
    : cartItems;

  const formatPrice = (amount: number) =>
    `₹${Number(amount ?? 0).toLocaleString("en-IN", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;

  const productId = buyNowItem?.productId;
  const variantId = buyNowItem?.variantId;
  const size = buyNowItem?.size;
  const quantity = buyNowItem?.quantity;

  useEffect(() => {
    const summary = isBuyNow && productId
      ? { couponId: appliedCouponId, isBuyNow: true, buyNowItem: { productId, variantId, size, quantity } }
      : appliedCouponId;
    let active = true;
    void dispatch(getOrderSummary(summary)).unwrap().catch(error => {
      if (active && appliedCouponId && isInvalidCheckoutCoupon(error)) {
        setCheckoutCoupon(couponContext, "");
        selectCoupon({ context: couponContext, id: "" });
        toast.info("The selected coupon is no longer available for this checkout.");
      }
    });
    return () => { active = false; };
  }, [dispatch, appliedCouponId, couponContext, isBuyNow, productId, variantId, size, quantity]);

  useEffect(() => {
    if (!isBuyNow) dispatch(getCart());
    dispatch(getCoupons());
  }, [dispatch, isBuyNow]);

  useEffect(() => {
    if (isStale) dispatch(UserProfile());
  }, [dispatch, isStale]);

  useEffect(() => {
    dispatch(getAddress());
  }, [dispatch]);

  // Clear stale errors when entering/leaving the checkout page
  useEffect(() => {
    dispatch(clearOrderErrors());
    return () => {
      dispatch(clearOrderErrors());
    };
  }, [dispatch]);

  const manageAddresses = () => {
    if (!userId) return;
    try {
      saveAddressDraft(location.key, userId, {
        isBuyNow, buyNowItem, couponId: appliedCouponId, addressId: selectedAddress,
      });
      navigate("/profile/address", { state: { checkoutKey: location.key } });
    } catch {
      toast.error("Allow browser session storage to manage addresses during checkout.");
    }
  };

  // Set to "" (not undefined) so the key is not dropped from the request.
  // This changes appliedCouponId, so the effect above re-fetches the summary
  // and sends couponId: "" to the server.
  const handleRemoveCoupon = () => {
    setAppliedCouponId("");
  };

  //order placing logic
  const placingOrder = useRef(false);
  const handlePlaceOrder = async () => {
    if (placingOrder.current) return;
    placingOrder.current = true;
    try {
      if (!addressesFetched || addressLoading || !selectedAddress) {
        toast.error("Please select a delivery address.");
        return;
      }

      const generated = await dispatch(
        GenerateOrder({
          addressId: selectedAddress,
          couponId: appliedCouponId,
          isBuyNow,
          buyNowItem:
            isBuyNow && buyNowItem
              ? {
                  productId: buyNowItem.productId,
                  variantId: buyNowItem.variantId,
                  quantity: buyNowItem.quantity,
                  size: buyNowItem.size,
                }
              : undefined,
        })
      ).unwrap();

      clearAddressDraft();
      navigate(`/users/payment?orderId=${encodeURIComponent(generated.orderId)}`);
    } catch (error) {
      if (appliedCouponId && isInvalidCheckoutCoupon(error)) setAppliedCouponId("");
      toast.error(
        typeof error === "string" ? error : "Failed to verify checkout."
      );
    } finally {
      placingOrder.current = false;
    }
  };

  return (
    <div className="min-h-screen bg-gray-50">
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        {/* Page header */}
        <div className="mb-8">
          <p className="text-sm font-semibold uppercase tracking-[0.2em] text-red-700">
            NEXORA / CHECKOUT
          </p>

          <h1 className="mt-2 text-3xl font-bold tracking-tight text-gray-900 sm:text-4xl">
            Checkout
          </h1>

          <p className="mt-2 text-gray-500">
            Review your order and confirm your delivery details.
          </p>
        </div>

        {/* Progress: Cart → Summary → Payment */}
        <div className="mb-8 flex items-center justify-center overflow-x-auto rounded-2xl border border-gray-100 bg-white px-4 py-6 shadow-sm sm:px-8">
          <div className="flex w-full max-w-2xl items-center justify-between">
            {/* Cart - completed */}
            <div className="flex shrink-0 items-center gap-2 sm:gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-100 text-sm font-bold text-emerald-700">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  className="h-4 w-4"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="m5 12 4 4L19 6"
                  />
                </svg>
              </div>

              <span className="text-sm font-medium text-gray-500 sm:text-base">
                Cart
              </span>
            </div>

            <div className="mx-3 h-px min-w-5 flex-1 bg-gray-300 sm:mx-5" />

            {/* Summary - current step */}
            <div className="flex shrink-0 items-center gap-2 sm:gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-red-700 text-sm font-bold text-white">
                2
              </div>

              <span className="text-sm font-bold text-gray-900 sm:text-base">
                Summary
              </span>
            </div>

            <div className="mx-3 h-px min-w-5 flex-1 bg-gray-300 sm:mx-5" />

            {/* Payment - upcoming */}
            <div className="flex shrink-0 items-center gap-2 sm:gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-gray-200 text-sm font-bold text-gray-500">
                3
              </div>

              <span className="text-sm text-gray-400 sm:text-base">
                Payment
              </span>
            </div>
          </div>
        </div>

        {ordererrors && (
          <div className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            {ordererrors}
          </div>
        )}

        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-3">
          {/* Left column */}
          <div className="space-y-6 lg:col-span-2">
            {/* Delivery address */}
            <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:p-7">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-bold text-gray-900">
                    Delivery address
                  </h2>
                  <p className="mt-1 text-sm text-gray-500">
                    Select your preferred delivery location.
                  </p>
                </div>

                <span className="text-2xl">📍</span>
              </div>

              {addresses.length > 0 ? (
                <div className="mt-6 space-y-3">
                  {addresses.map((item) => {
                    const isSelected = selectedAddress === item._id;

                    return (
                      <button
                        key={item._id}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => setSelectedAddress(item._id)}
                        className={`w-full rounded-xl border p-4 text-left transition ${
                          isSelected
                            ? "border-emerald-500 bg-emerald-50 ring-1 ring-emerald-500"
                            : "border-gray-200 hover:border-gray-400"
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <span
                            className={`mt-1 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                              isSelected
                                ? "border-emerald-600"
                                : "border-gray-400"
                            }`}
                          >
                            {isSelected && (
                              <span className="h-2 w-2 rounded-full bg-emerald-600" />
                            )}
                          </span>

                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="font-semibold text-gray-900">
                                {item.fullName}
                              </h3>

                              {item.type && (
                                <span className="rounded-md bg-gray-100 px-2 py-1 text-xs text-gray-600">
                                  {item.type}
                                </span>
                              )}

                              {item.isDefault && (
                                <span className="rounded-full bg-emerald-100 px-2 py-1 text-xs font-medium text-emerald-700">
                                  Default
                                </span>
                              )}

                              {isSelected && (
                                <span className="rounded-full bg-emerald-100 px-2 py-1 text-xs font-medium text-emerald-700">
                                  Selected
                                </span>
                              )}
                            </div>

                            <p className="mt-2 text-sm leading-6 text-gray-600">
                              {item.address}, {item.city}, {item.state},{" "}
                              {item.zipCode}, {item.country}
                            </p>

                            <p className="mt-2 text-sm text-gray-500">
                              Phone: {item.phone}
                            </p>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : (addressLoading || (!addressesFetched && !addressError)) ? (
                <ListSkeleton label="Loading checkout addresses" count={2} />
              ) : addressesFetched ? (
                <div className="mt-6 rounded-xl border border-dashed border-gray-300 px-5 py-10 text-center">
                  <div className="text-3xl">🏠</div>
                  <h3 className="mt-3 font-semibold text-gray-900">
                    No saved addresses
                  </h3>
                  <p className="mt-1 text-sm text-gray-500">
                    Add an address before continuing.
                  </p>
                </div>
              ) : null}

              <div className="mt-5 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={addressLoading || !addressesFetched || addressLimitReached}
                  onClick={() => setPreviousAddressIds(new Set(addresses.map(({ _id }) => _id)))}
                  className="rounded-xl bg-[#ff5a1f] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#e64f19] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Add New Address
                </button>
                <button
                  type="button"
                  onClick={manageAddresses}
                  disabled={!userId || loading}
                  className="rounded-xl border border-gray-200 px-4 py-3 text-sm font-semibold text-gray-700 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Manage addresses
                </button>
              </div>
              {addressLimitReached && (
                <p className="mt-2 text-sm text-gray-500">
                  You can save up to {ADDRESS_LIMIT} addresses. Delete one to add another.
                </p>
              )}
              {!addressesFetched && addressError && !previousAddressIds && (
                <button
                  type="button"
                  className="mt-2 text-sm font-semibold text-red-700 underline"
                  onClick={() => dispatch(getAddress())}
                >
                  Retry loading addresses
                </button>
              )}
              {previousAddressIds && (
                <AddressForm
                  address={null}
                  onClose={() => setPreviousAddressIds(null)}
                  onCreated={selectNewAddress}
                />
              )}
            </section>

            {/* Order items */}
            <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:p-7">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-bold text-gray-900">
                    Order items
                  </h2>
                  <p className="mt-1 text-sm text-gray-500">
                    Review the products in your order.
                  </p>
                </div>

                <span className="rounded-full bg-gray-100 px-3 py-1 text-sm font-medium text-gray-600">
                  {displayItems?.length ?? 0}{" "}
                  {displayItems?.length === 1 ? "product" : "products"}
                </span>
              </div>

              <div className="mt-6 divide-y divide-gray-100">
                {displayItems?.length ? (
                  displayItems.map((item: any) => (
                    <div
                      key={item._id || item.productId}
                      className="flex gap-4 py-5 first:pt-0 last:pb-0"
                    >
                      <div className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-gray-100 sm:h-28 sm:w-28">
                        {item.image ? (
                          <img
                            src={item.image}
                            alt={item.name ?? "Product"}
                            className="h-full w-full object-contain p-2"
                          />
                        ) : (
                          <span className="text-xs text-gray-400">
                            No image
                          </span>
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <h3 className="font-semibold text-gray-900">
                          {item.name ?? "Product"}
                        </h3>

                        {item.brand && (
                          <p className="mt-1 text-sm text-gray-500">
                            {item.brand}
                          </p>
                        )}

                        {item.size && (
                          <p className="mt-1 text-sm text-gray-500">
                            Size: {item.size}
                          </p>
                        )}

                        <p className="mt-2 text-sm text-gray-500">
                          Quantity: {item.quantity}
                        </p>
                      </div>

                      <p className="shrink-0 font-semibold text-gray-900">
                        {formatPrice(
                          Number(item.lineTotal ?? item.price * item.quantity)
                        )}
                      </p>
                    </div>
                  ))
                ) : (
                  <div className="py-10 text-center">
                    <p className="font-medium text-gray-700">
                      {isBuyNow
                        ? "No product selected for purchase."
                        : "Your cart is empty."}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        clearAddressDraft();
                        navigate("/");
                      }}
                      className="mt-3 text-sm font-semibold text-red-700 hover:text-red-800"
                    >
                      Continue shopping
                    </button>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  clearAddressDraft();
                  return isBuyNow
                    ? buyNowItem?.productId
                      ? navigate(`/product/${buyNowItem.productId}`)
                      : navigate(-1)
                    : navigate("/users/cart");
                }}
                className="mt-6 text-sm font-semibold text-red-700 hover:text-red-800"
              >
                ← {isBuyNow ? "Return to product" : "Return to cart"}
              </button>
            </section>
          </div>

          {/* Right column: Order summary */}
          <aside className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm lg:sticky lg:top-6 sm:p-7">
            <h2 className="text-xl font-bold text-gray-900">Order summary</h2>

            <p className="mt-1 text-sm text-gray-500">
              Your payment breakdown
            </p>

            {hasAppliedCoupon ? (
              <div className="mt-5 flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-xl font-bold text-emerald-700">
                    %
                  </div>
                  <div className="min-w-0">
                    <p className="font-bold text-emerald-800">
                      {appliedCouponDetails?.code ?? "Coupon"}
                    </p>
                    <p className="mt-1 text-xs text-emerald-700">
                      Coupon applied successfully
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleRemoveCoupon}
                  className="text-xs font-semibold text-red-600 hover:text-red-800"
                >
                  Remove
                </button>
              </div>
            ) : availableCoupons.length > 0 ? (
              <div className="mt-5 rounded-xl border border-dashed border-gray-300 p-4">
                <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-gray-500">
                  Apply Coupon
                </label>
                <div className="flex gap-2">
                  <select
                    value={appliedCouponId}
                    onChange={(e) => setAppliedCouponId(e.target.value)}
                    className="w-full rounded-xl border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 focus:border-red-500 focus:outline-none"
                  >
                    <option value="">Select a coupon</option>
                    {availableCoupons.map((c: any) => (
                      <option key={c._id ?? c.id} value={c._id ?? c.id}>
                        {c.code} -{" "}
                        {c.discountType === "percentage"
                          ? `${c.discountValue}% off`
                          : `₹${c.discountValue} off`}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ) : null}

            <div className="mt-6 space-y-4 border-b border-gray-200 pb-5">
              <div className="flex items-center justify-between gap-3 text-sm">
                <span className="text-gray-500">Subtotal</span>
                <span className="font-medium text-gray-900">
                  {formatPrice(subtotal)}
                </span>
              </div>

              <div className="flex items-center justify-between gap-3 text-sm">
                <span className="text-gray-500">Discount</span>
                <span className="font-semibold text-emerald-700">
                  −{formatPrice(discount)}
                </span>
              </div>

              <div className="flex items-center justify-between gap-3 text-sm">
                <span className="text-gray-500">Shipping</span>
                <span className="font-medium text-gray-600">
                  Calculated by order policy
                </span>
              </div>
            </div>

            <div className="mt-5 rounded-xl bg-gray-50 p-4">
              <div className="flex items-center justify-between gap-3">
                <span className="font-semibold text-gray-900">
                  Total payable
                </span>
                <span className="text-2xl font-bold text-gray-900">
                  {formatPrice(finalAmount)}
                </span>
              </div>

              {discount > 0 && (
                <p className="mt-2 text-right text-xs font-medium text-emerald-700">
                  You save {formatPrice(discount)} on this order.
                </p>
              )}
            </div>

            <button
              type="button"
              disabled={loading || addressLoading || !addressesFetched || !displayItems?.length || !selectedAddress}
              onClick={handlePlaceOrder}
              className="mt-6 w-full rounded-xl bg-red-700 px-5 py-4 font-semibold text-white transition hover:bg-red-800 disabled:cursor-not-allowed disabled:bg-gray-300"
            >
              {loading ? "Calculating total..." : "Continue to payment"}
            </button>

            {!selectedAddress && addresses.length > 0 && (
              <p className="mt-3 text-center text-xs text-gray-500">
                Select a delivery address to continue.
              </p>
            )}

            <div className="mt-5 flex items-start gap-3 border-t border-gray-100 pt-5">
              <span className="text-lg">🔒</span>
              <p className="text-xs leading-5 text-gray-500">
                Your order total is calculated by the server. Your final
                payment and confirmation depend on successful order placement.
              </p>
            </div>
          </aside>
        </div>
      </main>
    </div>
  );
};

export default Checkout;