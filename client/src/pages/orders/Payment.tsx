import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Check, CircleCheck, LoaderCircle, LockKeyhole } from "lucide-react";
import PaymentMethods, { type PaymentMethod } from "../../components/PaymentMethods";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useAppDispatch, useAppSelector } from "../../redux/hooks";
import {
  createRazorpayment,
  sendCodOtp,
  verifyPayment,
  payByWallet,
  setConfirmedOrder,
} from "../../redux/features/orderSlice";
import { getWallet, markWalletStale } from "../../redux/features/walletSlice";
import CodOtpModal from "../../components/CodOtpModal";
import PaymentFailedModal from '../../components/PaymentFailedModal'
import { toast } from "react-toastify";
import PaymentOrderSummary from "../../components/PaymentOrderSummary";
import { Skeleton } from "../../loading/skeleton";
import { orderApi } from "../../utils/api";
import type { Baseorder } from "../../utils/baseTypes";
import type { PaymentStatusResponse } from "../../utils/apiTypes";
import { normalizePhone } from "../../utils/phone";
import { CHECKOUT_PATH, checkoutHistoryState, clearPaidOrderCoupon, readAddressDraft } from "../../utils/checkoutAddressDraft";
import { getCart } from "../../redux/features/cartSlice";

// Keep the wallet confirmation visible before redirecting.
const WALLET_SUCCESS_DELAY = 2500;
const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });

interface RazorpaySuccessResponse {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

interface RazorpayFailureResponse {
  error: {
    code: string;
    description: string;
    source: string;
    step: string;
    reason: string;
    metadata: {
      order_id: string;
      payment_id: string;
    };
  };
}

interface RazorpayOptions {
  key: string;
  amount: number;
  currency: string;
  name: string;
  order_id: string;
  prefill?: { contact: string };
  retry?: { enabled: boolean };
  handler: (response: RazorpaySuccessResponse) => void | Promise<void>;
  modal?: {
    ondismiss?: () => void;
  };
}

interface RazorpayInstance {
  open: () => void;
  close: () => void;
  on: (
    event: "payment.failed",
    callback: (response: RazorpayFailureResponse) => void
  ) => void;
}

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayOptions) => RazorpayInstance;
  }
}

type FailureInfo = {
  type: "failed" | "cancelled" | "verification";
  message: string;
  retryAllowed?: boolean;
};

const Payment = () => {
  const navigate = useNavigate();
  const dispatch = useAppDispatch();

  const location = useLocation();
  const userId = useAppSelector(state => state.userData.user?._id);
  const [method, setMethod] = useState<PaymentMethod>("online");
  const [cod, setCod] = useState(false);

  const [params] = useSearchParams();
  const storedOrderId = useAppSelector(state => state.orderData.orderId);
  const orderId = params.get("orderId") ?? storedOrderId;
  const [payment, setPayment] = useState<PaymentStatusResponse | null>(null);
  const { wallet, loading: walletLoading, error: walletError, isStale } = useAppSelector(state => state.walletData);
  const [loadError, setLoadError] = useState(false);
  const [codLoading, setCodLoading] = useState(false);
  const [walletStatus, setWalletStatus] = useState<"idle" | "loading" | "success">("idle");
  const [failure, setFailure] = useState<FailureInfo | null>(null);
  const [razorpayLoading, setRazorpayLoading] = useState(false);
  const redirectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const paymentBusy = useRef(false);
  const attempt = useRef(0);
  const checkoutInstance = useRef<RazorpayInstance | null>(null);
  const currentPayment = payment?.order._id === orderId ? payment : null;
  const address = currentPayment?.order.deliveryAddress ??
    (currentPayment && typeof currentPayment.order.address === "object" ? currentPayment.order.address : null);
  const razorpayStarted = Boolean(currentPayment?.razorpayOrderId && !currentPayment.canSwitchPayment);
  const phone = address && normalizePhone(address.phone, address.country);
  const canPay = Boolean(currentPayment?.reservationValid && currentPayment.retrySafe !== false &&
    currentPayment.orderStatus === "payment_pending" && phone);

  const balance = wallet?.balance;
  const payable = currentPayment?.order.totalAmount;
  const walletReady = !walletLoading && !walletError && !isStale && typeof balance === "number" && Number.isFinite(balance);
  const insufficient = walletReady && payable != null && balance < payable;
  const canPayWallet = canPay && !razorpayStarted && walletReady && Number.isFinite(payable) && !insufficient;

  useEffect(() => {
    if (orderId) void dispatch(getWallet({}));
  }, [dispatch, orderId]);

  useEffect(() => {
    let active = true;
    setMethod("online");
    setLoadError(false);
    setWalletStatus("idle");
    if (orderId) void orderApi.getPaymentStatus(orderId).then(
      response => { if (active) setPayment(response.data); },
      () => { if (active) setLoadError(true); },
    );
    return () => {
      active = false;
      attempt.current += 1;
      paymentBusy.current = false;
      checkoutInstance.current?.close();
      checkoutInstance.current = null;
      if (redirectTimer.current) clearTimeout(redirectTimer.current);
    };
  }, [orderId]);

  useEffect(() => {
    if (!orderId || !currentPayment?.reservationValid || !currentPayment.expiresAt) return;
    const delay = Date.parse(currentPayment.expiresAt) - Date.now();
    if (!Number.isFinite(delay)) return;
    const timer = setTimeout(() => {
      setPayment(previous => previous && { ...previous, reservationValid: false, retrySafe: false });
      setFailure(null);
      if (cod) {
        setCod(false);
        paymentBusy.current = false;
      }
      void dispatch(getCart());
      void orderApi.getPaymentStatus(orderId).then(({ data }) => {
        if (!data.reservationValid) setPayment(previous => previous?.order._id === orderId ? data : previous);
      }).catch(() => setLoadError(true));
    }, Math.max(0, delay));
    return () => clearTimeout(timer);
  }, [orderId, currentPayment?.reservationValid, currentPayment?.expiresAt, dispatch, cod]);

  const finishPayment = (order: Baseorder) => {
    setFailure(null);
    clearPaidOrderCoupon(order);
    dispatch(setConfirmedOrder(order));
    navigate("/users/payment/success", { replace: true });
    dispatch(getCart());
  };

  const handleRazorpay = async () => {
    if (!orderId || !canPay || paymentBusy.current) return;
    paymentBusy.current = true;
    const id = ++attempt.current;
    const isCurrent = () => attempt.current === id;
    let phase: "opening" | "open" | "checking" | "verifying" | "closed" | "done" = "opening";
    setFailure(null);
    setRazorpayLoading(true);

    const settle = (next: FailureInfo) => {
      if (!isCurrent()) return;
      phase = "closed";
      paymentBusy.current = false;
      setRazorpayLoading(false);
      setFailure(next);
    };

    const reconcile = async (next: FailureInfo) => {
      try {
        const { data } = await orderApi.getPaymentStatus(orderId);
        if (!isCurrent() || phase !== "checking") return;
        setPayment(next.type === "verification" && !data.isPaid ? { ...data, retrySafe: false } : data);
        if (data.isPaid) {
          phase = "done";
          finishPayment(data.order);
          return;
        }
        const retryAllowed = data.reservationValid && data.retrySafe !== false && next.type !== "verification";
        settle({ ...next, retryAllowed, message: !data.reservationValid
          ? "The stock reservation expired. Return to checkout to try again." : next.message });
      } catch {
        if (!isCurrent() || phase !== "checking") return;
        setLoadError(true);
        setPayment(null);
        settle({ type: "verification", message: "We could not confirm the payment status. Check your orders before paying again." });
      }
    };
    try {
      if (!window.Razorpay) throw new Error("Checkout unavailable");
      const data = await dispatch(createRazorpayment(orderId)).unwrap();
      if (!isCurrent()) return;
      if (data.isPaid) {
        phase = "checking";
        void reconcile({ type: "verification", message: "Check your orders for payment confirmation." });
        return;
      }
      if (!data.keyId || !data.razorpayOrderId || !data.amount || !data.currency) throw new Error("Payment details unavailable");

      setPayment(previous => previous ? { ...previous, canSwitchPayment: false, razorpayOrderId: data.razorpayOrderId } : previous);
      const instance = new window.Razorpay({
        key: data.keyId, amount: data.amount, currency: data.currency, name: "Nexora",
        order_id: data.razorpayOrderId,
        prefill: { contact: phone || "" },
        retry: { enabled: false },
        handler: async response => {
          if (!isCurrent() || (phase !== "open" && phase !== "checking" && phase !== "closed")) return;
          phase = "verifying";
          paymentBusy.current = true;
          setFailure(null);
          setRazorpayLoading(true);
          try {
            const confirmed = await dispatch(verifyPayment({ ...response, paymentMethod: "razorpay", orderId })).unwrap();
            if (!isCurrent()) return;
            phase = "done";
            finishPayment(confirmed);
          } catch {
            if (!isCurrent()) return;
            phase = "checking";
            void reconcile({ type: "verification", message: "Check your orders before attempting another payment." });
          }
        },
        modal: { ondismiss: () => {
          if (!isCurrent() || phase !== "open") return;
          phase = "checking";
          void reconcile({ type: "cancelled", message: "You closed the payment window." });
        } },
      });
      checkoutInstance.current = instance;
      instance.on("payment.failed", () => {
        if (!isCurrent() || phase !== "open") return;
        phase = "checking";
        instance.close();
        void reconcile({ type: "failed", message: "Razorpay reported an unsuccessful payment attempt." });
      });
      phase = "open";
      instance.open();
    } catch {
      if (!isCurrent()) return;
      phase = "checking";
      void reconcile({ type: "failed", message: "Unable to open the payment window." });
    }
  };

  // pay with wallet
  const handleWallet = async () => {
    if (!orderId) {
      toast.error("Order ID is missing");
      return;
    }
    if (!canPayWallet || paymentBusy.current) return;
    paymentBusy.current = true;

    setFailure(null);
    const id = ++attempt.current;
    setWalletStatus("loading");
    try {
      const confirmed = await dispatch(payByWallet(orderId)).unwrap();

      if (attempt.current !== id) return;
      setWalletStatus("success");
      dispatch(markWalletStale());
      void dispatch(getWallet({}));

      // keep the success message on screen, then move to the success page.
      // getCart runs after navigating (same as the Razorpay flow) so a cleared
      // cart can't redirect the user away while the message is playing.
      redirectTimer.current = setTimeout(() => {
        finishPayment(confirmed);
      }, WALLET_SUCCESS_DELAY);
    } catch (error) {
      if (attempt.current !== id) return;
      paymentBusy.current = false;
      setWalletStatus("idle");
      void dispatch(getWallet({}));
      toast.error(
        typeof error === "string" ? error : "Wallet payment failed. Please try again."
      );
    }
  };

  const handleCod = async () => {
    if (!orderId || !canPay || razorpayStarted || paymentBusy.current) return;
    paymentBusy.current = true;

    setFailure(null);
    setCodLoading(true);
    try {
      await dispatch(sendCodOtp(orderId)).unwrap();
      setCod(true);
    } catch {
      paymentBusy.current = false;
      toast.error("Unable to start cash on delivery verification.");
    } finally {
      setCodLoading(false);
    }
  };

  // closing cod otp
  const onCLose = () => {
    paymentBusy.current = false;
    setCod(false);
  };

  const busy = razorpayLoading || walletStatus !== "idle" || codLoading || cod;
  const selected = razorpayStarted ? "online" : method;
  const walletPaid = walletStatus === "success" ||
    (currentPayment?.order.paymentMethod === "wallet" && currentPayment.isPaid);
  const amount = payable != null ? money.format(payable) : null;

  function editOrder() {
    if (paymentBusy.current) return;
    if (!currentPayment?.reservationValid) void dispatch(getCart());
    if (readAddressDraft(location.state?.checkoutKey, userId)) {
      navigate(-1);
      return;
    }
    // Direct payment links have no previous checkout entry. Restore only the
    // selection and let Checkout request a fresh summary before submission.
    const order = currentPayment?.order;
    const item = order?.isBuyNow ? order.items[0] : undefined;
    const productId = typeof item?.product === "string" ? item.product : item?.product?._id;
    if (order?.isBuyNow && !productId) {
      navigate("/products");
      return;
    }
    navigate(CHECKOUT_PATH, {
      replace: true,
      state: checkoutHistoryState({
        isBuyNow: order?.isBuyNow,
        addressId: typeof order?.address === "string" ? order.address : order?.address?._id,
        couponId: typeof order?.coupon === "string" ? order.coupon : order?.coupon?._id,
        buyNowItem: item && productId ? {
          productId, size: item.size, quantity: item.quantity,
          variantId: typeof item.variantId === "string" ? item.variantId : item.variantId?._id ?? null,
          name: item.name, image: item.image ?? undefined, price: item.price,
        } : undefined,
      }),
    });
  }

  return (
    <main className="mx-auto min-h-[75vh] max-w-6xl bg-white px-4 py-6 text-[#111] sm:px-8 sm:py-10">
      <div className="mb-7 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button type="button" aria-label="Back to checkout" onClick={editOrder} disabled={busy}
            className="rounded border border-neutral-200 p-2 hover:bg-neutral-50 disabled:opacity-50">
            <ArrowLeft size={18} />
          </button>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Checkout</h1>
        </div>
        <ol aria-label="Checkout progress" className="flex items-center gap-2 text-xs font-medium sm:gap-3">
          <li className="flex items-center gap-2 text-neutral-600">
            <Check size={16} className="text-[#ff5a1f]" /> Order details
          </li>
          <li aria-current="step" className="flex items-center gap-2 before:h-px before:w-5 before:bg-neutral-300">
            <span className="grid size-5 place-items-center rounded-full bg-[#111] text-white">2</span> Payment
          </li>
          <li className="flex items-center gap-2 text-neutral-500 before:h-px before:w-5 before:bg-neutral-300">Confirmation</li>
        </ol>
      </div>

      <div className="grid min-w-0 grid-cols-1 divide-y divide-neutral-200 rounded-md border border-neutral-200 md:grid-cols-2 md:divide-x md:divide-y-0">
        <div className="min-w-0 p-4 sm:p-6 lg:p-9">
          {currentPayment ? (
            <PaymentOrderSummary order={currentPayment.order} walletPaid={walletPaid}
              onEdit={!busy && currentPayment.orderStatus === "payment_pending" && !currentPayment.isPaid && currentPayment.retrySafe !== false ? editOrder : undefined} />
          ) : orderId && !loadError && !failure ? (
            <div role="status" aria-label="Loading order summary" className="space-y-5">
              <Skeleton className="h-6 w-40" />
              <Skeleton className="h-24" />
              <Skeleton className="h-20" />
              <Skeleton className="h-36" />
            </div>
          ) : (
            <p role="alert">Order information is unavailable.{" "}
              <button className="underline" onClick={editOrder}>Return to checkout</button>
            </p>
          )}
        </div>
        <section aria-label="Payment options" className="min-w-0 p-4 sm:p-6 lg:p-9">
          {currentPayment && !canPay && (
            <p role="status" className="mb-4 rounded bg-neutral-50 p-3 text-sm">
              {currentPayment.isPaid ? "Payment is already complete."
                : currentPayment.orderStatus === "cancelled" && !/expired|in time/i.test(currentPayment.cancelReason ?? "")
                  ? "This order was cancelled."
                : currentPayment.orderStatus === "confirmed" ? "This order is already confirmed."
                : !currentPayment.reservationValid ? "The stock reservation expired. Restart checkout to check availability."
                  : !phone ? "Update the delivery address phone number before paying."
                    : "Payment status is uncertain. Check your orders before paying again."}{" "}
              {(!currentPayment.reservationValid || !phone) && !currentPayment.isPaid
                ? <button className="underline" onClick={editOrder}>Return to checkout</button>
                : <Link className="underline" to="/users/orders">View orders</Link>}
            </p>
          )}
          {razorpayStarted && canPay && <p className="mb-3 text-sm">Resume Razorpay for this reservation.</p>}
          <PaymentMethods selected={selected} onSelect={setMethod} disabled={busy}
            onlineOnly={razorpayStarted || !canPay} walletDisabled={!canPayWallet}
            walletInfo={
              walletLoading ? <p>Loading wallet balance…</p> : walletReady ? (
                <>
                  <p className="font-medium">Available balance: {money.format(balance)}</p>
                  {insufficient && walletStatus === "idle" && (
                    <p className="mt-1 text-red-700">Insufficient wallet balance. Choose another payment method.</p>
                  )}
                </>
              ) : (
                <p role="alert">{walletError || "Wallet balance unavailable."}{" "}
                  <button type="button" className="underline" onClick={() => dispatch(getWallet({}))}>Retry balance</button>
                </p>
              )
            }
          />
          <div className="mt-6 border-t border-neutral-200 pt-5 text-sm" aria-live="polite">
            {selected === "wallet" && canPayWallet && walletStatus === "idle" && (
              <p className="mb-3 text-neutral-600">Wallet payment: {amount}. No additional payment required.</p>
            )}
            {selected === "cod" && <p className="mb-3 text-neutral-600">Confirm your order with the code sent to your registered email.</p>}
            <div className="flex justify-between gap-2 font-semibold">
              <span>{currentPayment?.isPaid || walletPaid ? "Amount paid" : selected === "cod" ? "Due on delivery" : "Order total"}</span>
              <span className="tabular-nums">{amount ?? "—"}</span>
            </div>
            <button type="button" disabled={busy || !canPay || (selected === "wallet" && !canPayWallet)}
              onClick={selected === "cod" ? handleCod : selected === "wallet" ? handleWallet : handleRazorpay}
              className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded bg-[#111] px-3 py-3 text-base font-semibold text-white transition hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-50">
              {busy ? <LoaderCircle size={17} className="animate-spin" /> : <LockKeyhole size={16} />}
              {razorpayLoading ? "Processing payment…" : codLoading ? "Sending OTP…" : cod ? "Awaiting verification"
                : walletPaid || currentPayment?.isPaid ? "Paid" : walletStatus === "loading" ? "Processing payment…"
                  : selected === "cod" ? "Place Order" : selected === "wallet" ? "Pay with wallet" : `Pay ${amount ?? ""}`}
            </button>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-3 text-xs text-neutral-500">
              <span className="flex items-center gap-1"><LockKeyhole size={12} /> Secure checkout</span>
              {selected === "online" && <span className="inline-flex items-center gap-1 border-l border-neutral-200 pl-3">
                Powered by
                <svg aria-hidden="true" width="12" height="15" viewBox="0 0 13 16">
                  <path fill="#3395ff" d="M3 5 13 0 8 16H4l3-10-5 3Z" /><path fill="#072654" d="m2 10 5-3-3 9H0Z" />
                </svg>
                <strong className="italic text-slate-900">Razorpay</strong>
              </span>}
            </div>
          </div>
        </section>
      </div>

      {cod && orderId && <CodOtpModal orderId={orderId} onClose={onCLose} email="" />}
      {failure && (
        <PaymentFailedModal type={failure.type} message={failure.message} retrying={razorpayLoading}
          canSwitch={canPay && !razorpayStarted}
          onRetry={failure.retryAllowed && canPay ? handleRazorpay : undefined}
          onClose={() => setFailure(null)} onViewOrders={() => navigate("/users/orders")} />
      )}
      {walletStatus !== "idle" && (
        <div role="alertdialog" aria-labelledby="wallet-status" aria-busy={walletStatus === "loading"}
          className="fixed inset-0 z-[100] grid place-items-center bg-black/50 px-4">
          <div className="w-full max-w-xs rounded-md bg-white p-7 text-center">
            {walletStatus === "loading" ? <LoaderCircle className="mx-auto animate-spin" size={36} />
              : <CircleCheck className="mx-auto text-emerald-600" size={36} />}
            <h2 id="wallet-status" className="mt-4 text-lg font-semibold">
              {walletStatus === "loading" ? "Processing payment" : "Payment successful"}
            </h2>
            <p className="mt-1 text-sm text-neutral-600">
              {walletStatus === "loading" ? "Please don't close or refresh this page." : "Taking you to your order…"}
            </p>
          </div>
        </div>
      )}
    </main>
  );
};

export default Payment;
