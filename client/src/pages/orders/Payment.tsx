import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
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
import { clearPaidOrderCoupon } from "../../utils/checkoutAddressDraft";
import { getCart } from "../../redux/features/cartSlice";

// how long the success animation plays before moving to the success page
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
  const razorpayStarted = Boolean(currentPayment?.razorpayOrderId);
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

      setPayment(previous => previous ? { ...previous, razorpayOrderId: data.razorpayOrderId } : previous);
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

      // keep the success animation on screen, then move to the success page.
      // getCart runs after navigating (same as the Razorpay flow) so a cleared
      // cart can't redirect the user away while the animation is playing.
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

  return (
    <div className="relative flex min-h-[85vh] items-center justify-center overflow-hidden bg-[#EEF0F8] px-4 py-12 sm:px-6">
      {/* Animations used by the wallet payment overlay */}
      <style>{`
        @keyframes nx-fade-in { from { opacity: 0 } to { opacity: 1 } }
        @keyframes nx-pop {
          0% { transform: scale(0.6); opacity: 0 }
          60% { transform: scale(1.08); opacity: 1 }
          100% { transform: scale(1); opacity: 1 }
        }
        @keyframes nx-draw { to { stroke-dashoffset: 0 } }
        @keyframes nx-ring {
          0% { transform: scale(0.9); opacity: 0.6 }
          100% { transform: scale(1.6); opacity: 0 }
        }
        @keyframes nx-progress { from { width: 0% } to { width: 100% } }
        @keyframes nx-rise {
          from { transform: translateY(8px); opacity: 0 }
          to { transform: translateY(0); opacity: 1 }
        }
      `}</style>

      {/* Soft ambient colour behind the card */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-24 -top-24 h-96 w-96 rounded-full bg-[#B9B2FF] opacity-40 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-32 -right-20 h-[26rem] w-[26rem] rounded-full bg-[#9ED8F5] opacity-40 blur-3xl"
      />

      <div className="relative w-full max-w-md">
        {/* Heading */}
        <div className="mb-8 px-1">
          <h1 className="text-[2rem] font-semibold leading-tight tracking-tight text-[#12142B]">
            How would you like
            <br />
            to pay?
          </h1>
          <p className="mt-3 max-w-sm text-[15px] leading-relaxed text-[#5C6078]">
            Pick a method to finish your Nexora order. You can pay now or when it arrives.
          </p>
        </div>

        {currentPayment ? <PaymentOrderSummary order={currentPayment.order} />
          : orderId && !loadError ? <Skeleton className="mb-6 h-48 rounded-3xl" />
            : <p role="alert" className="mb-4">Order information is unavailable.{" "}
              <Link to="/users/Checkout" className="underline">Return to checkout</Link>.
            </p>}
        {currentPayment && !canPay && <p role="status" className="mb-4">
          {currentPayment.isPaid ? "Payment is already complete."
            : !currentPayment.reservationValid ? "This order is no longer payable. Return to checkout to place a new order."
              : !phone ? "Update the delivery address phone number before paying."
                : "Payment status is uncertain. Check your orders before paying again."}
          {(!currentPayment.reservationValid || !phone) && !currentPayment.isPaid && <>{" "}
            <Link to="/users/Checkout" className="underline">Return to checkout</Link>.
          </>}
        </p>}
        {razorpayStarted && canPay && <p className="mb-3 text-sm text-slate-600">
          Resume Razorpay for this reservation.
        </p>}
        {/* Primary: online payment */}
        <div className="relative overflow-hidden rounded-[28px] bg-[#12142B] p-6 text-white shadow-[0_24px_60px_-20px_rgba(18,20,43,0.55)] sm:p-7">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-[radial-gradient(circle,rgba(124,108,255,0.65),rgba(124,108,255,0)_70%)]"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-20 -left-10 h-48 w-48 rounded-full bg-[radial-gradient(circle,rgba(86,190,240,0.35),rgba(86,190,240,0)_70%)]"
          />

          <div className="relative">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-[#D9D5FF] ring-1 ring-white/15">
                <span className="h-1.5 w-1.5 rounded-full bg-[#7CF0C0]" />
                Instant confirmation
              </span>
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="h-7 w-7 text-white/70"
              >
                <rect x="2" y="5" width="20" height="14" rx="3" />
                <path d="M2 10h20" />
                <path d="M6 15h3" />
              </svg>
            </div>

            <h2 className="mt-8 text-2xl font-semibold tracking-tight">Pay online</h2>
            <p className="mt-2 text-sm leading-relaxed text-white/65">
              UPI, cards, net banking and wallets, handled securely by Razorpay.
            </p>

            <div className="mt-5 flex flex-wrap gap-2">
              {["UPI", "Cards", "Net banking", "Wallets"].map((m) => (
                <span
                  key={m}
                  className="rounded-full bg-white/8 px-3 py-1 text-xs text-white/80 ring-1 ring-white/12"
                >
                  {m}
                </span>
              ))}
            </div>

            <button
              onClick={handleRazorpay}
              disabled={!canPay || walletStatus !== "idle" || razorpayLoading || codLoading || cod}
              className="group mt-7 flex w-full items-center justify-between rounded-2xl bg-white px-5 py-4 text-[15px] font-semibold text-[#12142B] transition hover:bg-[#F1EEFF] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#B9B2FF] focus-visible:ring-offset-2 focus-visible:ring-offset-[#12142B] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <span>{razorpayLoading ? "Opening payment..." : "Pay with Razorpay"}</span>
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#12142B] text-white transition group-hover:translate-x-0.5">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="h-4 w-4"
                >
                  <path d="M5 12h14" />
                  <path d="m13 6 6 6-6 6" />
                </svg>
              </span>
            </button>
          </div>
        </div>

        {/* Wallet */}
        <div className="mt-4 rounded-2xl border border-white/70 bg-white/70 p-4 shadow-[0_8px_30px_-12px_rgba(18,20,43,0.18)] backdrop-blur sm:p-5">
          <div className="flex items-center gap-4">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#DDF5EA] text-[#14925F]">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="h-5 w-5"
              >
                <path d="M3 7.5A2.5 2.5 0 0 1 5.5 5h13A2.5 2.5 0 0 1 21 7.5v9a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 16.5v-9z" />
                <path d="M16 13h2" />
              </svg>
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-[15px] font-semibold text-[#12142B]">Nexora Wallet</h2>
              <div className="mt-1 text-sm text-[#5C6078]" aria-live="polite">
                {walletLoading ? <p>Loading wallet balance…</p> : walletReady ? (
                  <p>Available balance: {money.format(balance)}</p>
                ) : (
                  <p role="alert">{walletError || "Wallet balance unavailable."}{" "}
                    <button type="button" className="underline" onClick={() => dispatch(getWallet({}))}>Retry balance</button>
                  </p>
                )}
                {payable != null && <p>Order total: {money.format(payable)}</p>}
                {insufficient && walletStatus === "idle" && (
                  <p className="mt-1 text-red-700">Insufficient wallet balance. Choose another payment method.</p>
                )}
              </div>
            </div>
          </div>

          <button
            onClick={handleWallet}
            disabled={!canPayWallet || walletStatus !== "idle" || razorpayLoading || codLoading || cod}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-[#12142B]/[0.06] px-5 py-3 text-sm font-semibold text-[#12142B] transition hover:bg-[#12142B] hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#12142B] focus-visible:ring-offset-2 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:bg-[#12142B]/[0.06] disabled:hover:text-[#12142B]"
          >
            Pay with wallet
          </button>
        </div>

        {/* Secondary: cash on delivery */}
        <div className="mt-4 rounded-2xl border border-white/70 bg-white/70 p-4 shadow-[0_8px_30px_-12px_rgba(18,20,43,0.18)] backdrop-blur sm:p-5">
          <div className="flex items-center gap-4">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#E4E1FF] text-[#4B3FD0]">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="h-5 w-5"
              >
                <rect x="2" y="6" width="20" height="12" rx="2" />
                <circle cx="12" cy="12" r="2.5" />
                <path d="M6 12h.01M18 12h.01" />
              </svg>
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-[15px] font-semibold text-[#12142B]">Cash on delivery</h2>
              <p className="mt-0.5 text-sm text-[#5C6078]">
                Pay at your door. We'll confirm with an OTP first.
              </p>
            </div>
          </div>

          <button
            onClick={handleCod}
            disabled={razorpayStarted || !canPay || codLoading || walletStatus !== "idle" || razorpayLoading || cod}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-[#12142B]/[0.06] px-5 py-3 text-sm font-semibold text-[#12142B] transition hover:bg-[#12142B] hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#12142B] focus-visible:ring-offset-2 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-[#12142B]/[0.06] disabled:hover:text-[#12142B]"
          >
            {codLoading && (
              <svg
                className="h-4 w-4 animate-spin"
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
              >
                <circle
                  className="opacity-25"
                  cx="12"
                  cy="12"
                  r="10"
                  stroke="currentColor"
                  strokeWidth="4"
                />
                <path
                  className="opacity-75"
                  fill="currentColor"
                  d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"
                />
              </svg>
            )}
            {codLoading ? "Sending OTP..." : "Place order with COD"}
          </button>
        </div>

        {/* Trust line */}
        <p className="mt-6 flex items-center justify-center gap-2 text-xs text-[#6B6F86]">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="h-3.5 w-3.5"
          >
            <rect x="3" y="11" width="18" height="11" rx="2" />
            <path d="M7 11V7a5 5 0 0 1 10 0v4" />
          </svg>
          Payments are encrypted. Nexora never stores your card details.
        </p>
      </div>


      {cod && orderId && (
        <CodOtpModal orderId={orderId} onClose={onCLose} email=""></CodOtpModal>
      )}

      {/* Payment failed / cancelled modal with retry */}
      {failure && (
        <PaymentFailedModal
          type={failure.type}
          message={failure.message}
          retrying={razorpayLoading}
          onRetry={failure.retryAllowed ? handleRazorpay : undefined}
          onClose={() => setFailure(null)}
          onViewOrders={() => navigate("/users/orders")}
        />
      )}

      {/* Wallet payment overlay: covers the whole screen so nothing can be clicked */}
      {walletStatus !== "idle" && (
        <div
          role="alertdialog"
          aria-live="assertive"
          aria-busy={walletStatus === "loading"}
          className="fixed inset-0 z-[100] flex cursor-wait items-center justify-center bg-[#12142B]/85 px-4 backdrop-blur-sm"
          style={{ animation: "nx-fade-in 200ms ease-out" }}
        >
          <div
            className="w-full max-w-xs rounded-3xl bg-white p-8 text-center shadow-[0_30px_80px_-20px_rgba(0,0,0,0.6)]"
            style={{ animation: "nx-pop 400ms ease-out" }}
          >
            {walletStatus === "loading" ? (
              <>
                <div className="mx-auto flex h-24 w-24 items-center justify-center">
                  <svg
                    className="h-14 w-14 animate-spin text-[#12142B]"
                    xmlns="http://www.w3.org/2000/svg"
                    fill="none"
                    viewBox="0 0 24 24"
                  >
                    <circle
                      className="opacity-20"
                      cx="12"
                      cy="12"
                      r="10"
                      stroke="currentColor"
                      strokeWidth="3"
                    />
                    <path
                      className="opacity-90"
                      fill="currentColor"
                      d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"
                    />
                  </svg>
                </div>
                <h3 className="mt-4 text-lg font-semibold text-[#12142B]">
                  Processing payment
                </h3>
                <p className="mt-1 text-sm text-[#5C6078]">
                  Please don't close or refresh this page.
                </p>
              </>
            ) : (
              <>
                <div className="relative mx-auto flex h-24 w-24 items-center justify-center">
                  {/* expanding ring */}
                  <span
                    aria-hidden="true"
                    className="absolute inset-0 rounded-full bg-[#14925F]/30"
                    style={{ animation: "nx-ring 1100ms ease-out 300ms 2 both" }}
                  />
                  <svg
                    viewBox="0 0 100 100"
                    className="relative h-24 w-24"
                    fill="none"
                    stroke="#14925F"
                    strokeWidth="6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <circle
                      cx="50"
                      cy="50"
                      r="44"
                      strokeDasharray="277"
                      strokeDashoffset="277"
                      style={{ animation: "nx-draw 600ms ease-out forwards" }}
                    />
                    <path
                      d="M30 52 L44 66 L71 36"
                      strokeDasharray="60"
                      strokeDashoffset="60"
                      style={{ animation: "nx-draw 400ms ease-out 550ms forwards" }}
                    />
                  </svg>
                </div>

                <h3
                  className="mt-4 text-lg font-semibold text-[#12142B]"
                  style={{ animation: "nx-rise 400ms ease-out 700ms both" }}
                >
                  Payment successful
                </h3>
                <p
                  className="mt-1 text-sm text-[#5C6078]"
                  style={{ animation: "nx-rise 400ms ease-out 850ms both" }}
                >
                  Taking you to your order...
                </p>

                {/* progress bar fills over the same time as the redirect delay */}
                <div className="mt-6 h-1.5 w-full overflow-hidden rounded-full bg-[#12142B]/10">
                  <div
                    className="h-full rounded-full bg-[#14925F]"
                    style={{
                      animation: `nx-progress ${WALLET_SUCCESS_DELAY}ms linear forwards`,
                    }}
                  />
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default Payment;