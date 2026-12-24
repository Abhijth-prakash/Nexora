import { activeOrderQuantity } from "../../utils/itemQuantity";
import { DetailSkeleton } from "../../loading/skeleton"
import { useEffect, useState } from "react";
import { useAppDispatch, useAppSelector } from "../../redux/hooks";
import {
  getOrders,
  cancelOrderItem,
  generateReturn,
} from "../../redux/features/orderSlice";
import { useParams, Link } from "react-router-dom";
import {
  Package,
  MapPin,
  CreditCard,
  CalendarDays,
  ArrowLeft,
  CheckCircle2,
  Clock,
  XCircle,
  Tag,
  Receipt,
  ShoppingBag,
  Truck,
  RotateCcw,
  Download,
} from "lucide-react";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { UserProfile } from "../../redux/features/userSlice";

// the 4 main tracking stages, in order
const TRACK_STEPS = [
  { key: "confirmed", status: "confirmed", label: "Order Confirmed", note: "Your order has been placed." },
  { key: "shipped", status: "shipped", label: "Shipped", note: "Your item has been shipped." },
  { key: "outForDelivery", status: "out_for_delivery", label: "Out For Delivery", note: "Your item is out for delivery." },
  { key: "delivered", status: "delivered", label: "Delivered", note: "Your item has been delivered." },
] as const;

const RETURN_REASONS = [
  { value: "damaged", label: "Damaged" },
  { value: "wrong_item", label: "Wrong item" },
  { value: "defective", label: "Defective" },
  { value: "not_as_described", label: "Not as described" },
  { value: "size_issue", label: "Size issue" },
  { value: "changed_mind", label: "Changed my mind" },
  { value: "other", label: "Other" },
];

const RETURN_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

// badge for each displayed item status
// (item.status is "active" | "cancelled" | "return_requested" | "returned";
//  for "active" items we show the order's own status instead)
const getItemBadge = (status: string) => {
  switch (status) {
    case "payment_pending":
      return { label: "Payment pending", style: "bg-yellow-50 text-yellow-700" };
    case "confirmed":
      return { label: "Order confirmed", style: "bg-orange-50 text-orange-600" };
    case "shipped":
      return { label: "Shipped", style: "bg-blue-50 text-blue-700" };
    case "out_for_delivery":
      return { label: "Out for delivery", style: "bg-indigo-50 text-indigo-700" };
    case "delivered":
      return { label: "Delivered", style: "bg-green-50 text-green-700" };
    case "cancelled":
      return { label: "Cancelled", style: "bg-red-50 text-red-600" };
    case "return_requested":
      return { label: "Return requested", style: "bg-amber-50 text-amber-700" };
    case "returned":
      return { label: "Returned", style: "bg-gray-100 text-gray-700" };
    default:
      return {
        label: String(status || "Processing").replaceAll("_", " "),
        style: "bg-gray-50 text-gray-600",
      };
  }
};

const getPaymentBadge = (status: string) => {
  switch (status) {
    case "cod":
      return {
        label: "Collection unconfirmed",
        icon: <CreditCard size={16} />,
        style: "bg-amber-50 text-amber-700 border-amber-200",
      };
    case "paid":
      return {
        label: "Paid",
        icon: <CheckCircle2 size={16} />,
        style: "bg-green-50 text-green-700 border-green-200",
      };
    case "pending":
      return {
        label: "Pending",
        icon: <Clock size={16} />,
        style: "bg-yellow-50 text-yellow-700 border-yellow-200",
      };
    case "failed":
      return {
        label: "Failed",
        icon: <XCircle size={16} />,
        style: "bg-red-50 text-red-700 border-red-200",
      };
    case "partially_refunded":
      return {
        label: "Partially refunded",
        icon: <Receipt size={16} />,
        style: "bg-blue-50 text-blue-700 border-blue-200",
      };
    case "refunded":
      return {
        label: "Refunded",
        icon: <Receipt size={16} />,
        style: "bg-blue-50 text-blue-700 border-blue-200",
      };
    default:
      return {
        label: status,
        icon: <Clock size={16} />,
        style: "bg-gray-50 text-gray-700 border-gray-200",
      };
  }
};

const formatTrackDate = (date: string) =>
  new Date(date).toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "2-digit",
  });

const formatDate = (date: string) =>
  new Date(date).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

const formatPrice = (amount: number) =>
  `₹${(amount ?? 0).toLocaleString("en-IN")}`;

const Order = () => {
  const dispatch = useAppDispatch();

  const { orders, loading, ordererrors } = useAppSelector(
    (state) => state.orderData
  );

  const { isStale } = useAppSelector((state) => state.userData);

  const { orderId } = useParams<{ orderId: string }>();

  const [invoiceError, setInvoiceError] = useState("");

  // ---- cancel item state ----
  // id of the item being cancelled (null = modal closed)
  const [cancelItemId, setCancelItemId] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState("");

  // ---- return item state ----
  // id of the item being returned (null = modal closed)
  const [returnItemId, setReturnItemId] = useState<string | null>(null);
  const [returnReason, setReturnReason] = useState("");
  const [returnDescription, setReturnDescription] = useState("");
  const [returning, setReturning] = useState(false);
  const [returnError, setReturnError] = useState("");
  // items for which a return was sent in this session
  const [returnSentIds, setReturnSentIds] = useState<string[]>([]);

  const [requestedOrderId, setRequestedOrderId] = useState<string>();
  const detailRequested = requestedOrderId === orderId;
  const order = orders?.find(item => item._id === orderId);
  // A pending COD order in the list may have been delivered since that read.
  const needsRefresh = !order || order.paymentStatus === "cod";
  useEffect(() => {
    if (orderId && needsRefresh && !detailRequested) {
      void dispatch(getOrders({ page: 1, search: orderId ?? "" })).finally(() => setRequestedOrderId(orderId));
    }
  }, [dispatch, orderId, needsRefresh, detailRequested]);

  useEffect(() => {
    if (isStale) {
      dispatch(UserProfile());
    }
  }, [dispatch, isStale]);


  // the item currently targeted by a modal
  const cancelTarget = order?.items.find((i) => i._id === cancelItemId);
  const returnTarget = order?.items.find((i) => i._id === returnItemId);

  const getItemName = (item?: { product: string | { name?: string } }) =>
    !item || typeof item.product === "string"
      ? "Product"
      : item.product.name || "Product";

  // ---- cancel handlers ----
  const openCancelModal = (itemId: string) => {
    setCancelReason("");
    setCancelError("");
    setCancelItemId(itemId);
  };

  const closeCancelModal = () => {
    if (cancelling) return; // don't close while the request is running
    setCancelItemId(null);
    setCancelReason("");
    setCancelError("");
  };

  const handleCancelItem = async () => {
    if (!order || !cancelItemId) return;

    const reason = cancelReason.trim();
    if (!reason) {
      setCancelError("Please enter a reason for cancelling.");
      return;
    }

    try {
      setCancelling(true);
      setCancelError("");

      // 1. cancel the single item
      await dispatch(
        cancelOrderItem({
          orderId: order._id,
          itemId: cancelItemId,
          cancelReason: reason,
        })
      ).unwrap();

      // 2. refetch orders so item status, order status and refund are fresh
      await dispatch(getOrders({ page: 1, search: orderId ?? "" })).unwrap();

      setCancelItemId(null);
      setCancelReason("");
    } catch (err) {
      setCancelError(
        typeof err === "string"
          ? err
          : "Failed to cancel item. Please try again."
      );
    } finally {
      setCancelling(false);
    }
  };

  // ---- return handlers ----
  const openReturnModal = (itemId: string) => {
    setReturnReason("");
    setReturnDescription("");
    setReturnError("");
    setReturnItemId(itemId);
  };

  // only called from the "Close" button, never from clicking outside
  const closeReturnModal = () => {
    if (returning) return;
    setReturnItemId(null);
    setReturnError("");
  };

  const handleReturnItem = async () => {
    if (!order || !returnItemId) return;

    const description = returnDescription.trim();

    if (!returnReason) {
      setReturnError("Please select a reason for returning.");
      return;
    }

    if (!description) {
      setReturnError("Please describe the issue.");
      return;
    }

    try {
      setReturning(true);
      setReturnError("");

      await dispatch(
        generateReturn({
          orderId: order._id,
          itemId: returnItemId,
          payload: { reasonForreturning: returnReason, description },
        } as any)
      ).unwrap();

      setReturnSentIds((prev) => [...prev, returnItemId]);
      setReturnItemId(null);

      await dispatch(getOrders({ page: 1, search: orderId ?? "" })).unwrap();
    } catch (err) {
      setReturnError(
        typeof err === "string"
          ? err
          : "Failed to send return request. Please try again."
      );
    } finally {
      setReturning(false);
    }
  };

  // Loading state
  if ((!detailRequested && needsRefresh) || (loading && !order)) {
    return (
      <main className="mx-auto min-h-screen max-w-7xl px-4 py-8"><DetailSkeleton label="Loading order details" /></main>
    );
  }

  // Error state
  if (ordererrors && (!orders || orders.length === 0)) {
    return (
      <div className="min-h-screen w-full flex flex-col items-center justify-center bg-gray-50 gap-4">
        <p className="text-red-500">{ordererrors}</p>

        <button
          onClick={() => dispatch(getOrders({ page: 1, search: orderId ?? "" }))}
          className="px-5 py-2.5 bg-orange-500 text-white rounded-lg hover:bg-orange-600 transition"
        >
          Try again
        </button>
      </div>
    );
  }

  // Order not found
  if (!order) {
    return (
      <div className="min-h-screen w-full flex flex-col items-center justify-center bg-gray-50 gap-4">
        <Package size={48} className="text-gray-300" />

        <h2 className="text-xl font-semibold text-gray-800">Order not found</h2>

        <p className="text-sm text-gray-500">
          We couldn't find an order with this ID.
        </p>

        <Link
          to="/users/orders"
          className="flex items-center gap-2 text-orange-600 font-medium hover:text-orange-700"
        >
          <ArrowLeft size={17} />
          Back to orders
        </Link>
      </div>
    );
  }

  const paymentBadge = getPaymentBadge(order.paymentStatus);
  const isCancelled = order.orderStatus === "cancelled";

  // date for each stage (confirmed falls back to the order date)
  const trackDates: Record<(typeof TRACK_STEPS)[number]["key"], string | null> =
    {
      confirmed:
        order.trackingDates.confirmed || order.orderDate || order.createdAt,
      shipped: order.trackingDates.shipped,
      outForDelivery: order.trackingDates.outForDelivery,
      delivered: order.trackingDates.delivered,
    };

  // index of the last stage the order has reached
  let reachedIndex = TRACK_STEPS.findIndex(
    (s) => s.status === order.orderStatus
  );
  if (isCancelled) {
    // cancelled: stop at the last stage that has a date
    reachedIndex = TRACK_STEPS.reduce(
      (last, s, i) => (trackDates[s.key] ? i : last),
      0
    );
  }
  if (reachedIndex < 0) reachedIndex = 0;

  // return requested / returned orders were already delivered
  if (order.orderStatus === "return_requested" || order.orderStatus === "returned") {
    reachedIndex = TRACK_STEPS.length - 1;
  }

  // show the success banner if any item had a return requested
  const anyReturnRequested =
    returnSentIds.length > 0 ||
    order.orderStatus === "return_requested" ||
    order.items.some((i) => i.status === "return_requested");

  // delivery date is stored on the order only
  const deliveredAt = order.trackingDates.delivered;
  const canDownloadInvoice =
    order.orderStatus === "delivered" ||
    (Boolean(deliveredAt) &&
      ["return_requested", "returned"].includes(order.orderStatus));

  const downloadInvoice = () => {
    if (!canDownloadInvoice) return;
    setInvoiceError("");

    try {
      const items = order.items.filter((item) => item.status !== "cancelled");
      const address = order.deliveryAddress ?? (typeof order.address === "string" ? null : order.address);
      // Older orders may not contain finalAmount or discountShare.
      // Never call toLocaleString on an undefined amount.
      const numberOrNull = (value: unknown): number | null =>
        typeof value === "number" && Number.isFinite(value) ? value : null;
      const money = (value: unknown) => {
        const amount = numberOrNull(value);
        return amount === null
          ? "N/A"
          : `INR ${amount.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
      };
      const rows = items.map((item) => {
        const price = numberOrNull(item.price);
        const quantity = numberOrNull(item.quantity);
        const discount = numberOrNull(item.discountShare ?? (order.discountAmount === 0 ? 0 : null));
        const gross = price !== null && quantity !== null
          ? Math.round(price * quantity * 100) / 100
          : null;
        const finalAmount = numberOrNull(item.finalAmount) ??
          (gross !== null && discount !== null
            ? Math.round((gross - discount) * 100) / 100
            : null);
        return { item, price, quantity, discount, gross, finalAmount };
      });
      const sumMoney = (values: (number | null)[]): number | null => {
        let cents = 0;
        for (const value of values) {
          if (value === null) return null;
          cents += Math.round(value * 100);
        }
        return cents / 100;
      };
      const subtotal = sumMoney(rows.map((row) => row.gross));
      const discount = sumMoney(rows.map((row) => row.discount));
      const total = sumMoney(rows.map((row) => row.finalAmount));
      const doc = new jsPDF();
      const width = doc.internal.pageSize.getWidth();
      const margin = 14;
      doc.setFillColor(255, 90, 31);
      doc.rect(0, 0, width, 5, "F");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(25);
      doc.setTextColor(255, 90, 31);
      doc.text("NEXORA", margin, 23);
      doc.setTextColor(31, 41, 55);
      doc.setFontSize(15);
      doc.text("ORDER INVOICE", width - margin, 23, { align: "right" });
      doc.setFont("helvetica", "normal");
      doc.setFontSize(10);
      const details = [
        `Order ID: ${order._id}`,
        `Order date: ${formatDate(order.orderDate || order.createdAt)}`,
        `Delivered on: ${deliveredAt ? formatDate(deliveredAt) : "Date not recorded"}`,
        `Payment method: ${order.paymentMethod || "N/A"}`,
        `Current payment status: ${order.paymentStatus?.replaceAll("_", " ") || "N/A"}`,
      ];
      doc.text(details, margin, 37, { lineHeightFactor: 1.5 });
      doc.setFont("helvetica", "bold");
      doc.text("DELIVERY ADDRESS", margin, 68);
      doc.setFont("helvetica", "normal");
      const addressText = address
        ? [
            address.fullName,
            address.address,
            [address.city, address.state, address.zipCode].filter(Boolean).join(", "),
            address.country,
            address.phone ? `Phone: ${address.phone}` : "",
          ].filter(Boolean).join("\n") || "Address details unavailable"
        : "Address details unavailable";
      const addressLines = doc.splitTextToSize(addressText, width - margin * 2) as string[];
      doc.text(addressLines, margin, 75);
      autoTable(doc, {
        startY: 82 + addressLines.length * 5,
        margin: { left: margin, right: margin, bottom: 18 },
        head: [["Product", "Qty", "Unit price", "Discount", "Total"]],
        body: rows.length ? rows.map(({ item, quantity, price, discount, finalAmount }) => [
          [item.name ?? (typeof item.product === "string" ? `Product (${item.product})` : item.product?.name ?? "Product"), item.color, item.size].filter(Boolean).join(" / "),
          quantity === null ? "N/A" : String(quantity), money(price), money(discount), money(finalAmount),
        ]) : [["No non-cancelled items available", "-", "-", "-", "-"]],
        headStyles: { fillColor: [255, 90, 31], textColor: 255 },
        styles: { fontSize: 9, cellPadding: 3, overflow: "linebreak" },
        columnStyles: { 1: { halign: "right" }, 2: { halign: "right" }, 3: { halign: "right" }, 4: { halign: "right" } },
      });
      autoTable(doc, {
        margin: { left: 95, right: margin, bottom: 18 },
        theme: "plain",
        body: items.length && subtotal !== null && discount !== null && total !== null
          ? [["Subtotal", money(subtotal)], ["Discount", money(discount)], ["Delivered items total", money(total)]]
          : [["Recorded order subtotal", money(order.subtotal)], ["Recorded order discount", money(order.discountAmount)], ["Recorded order total", money(order.totalAmount)]],
        styles: { fontSize: 10, cellPadding: 3 },
        columnStyles: { 1: { halign: "right" } },
        didParseCell: (data) => {
          if (data.row.index === 2) {
            data.cell.styles.fontStyle = "bold";
            data.cell.styles.textColor = [255, 90, 31];
          }
        },
      });
      // Returned items remain on the original delivered-items total.
      // Current refunds do not change that total.
      const pages = doc.getNumberOfPages();
      for (let page = 1; page <= pages; page++) {
        doc.setPage(page);
        doc.setFontSize(9);
        doc.setTextColor(107, 114, 128);
        const bottom = doc.internal.pageSize.getHeight() - 9;
        doc.text("Nexora | Order invoice", margin, bottom);
        doc.text(`${page} / ${pages}`, width - margin, bottom, { align: "right" });
      }
      doc.save(`Nexora-Invoice-${order._id}.pdf`);
    } catch (error) {
      setInvoiceError(error instanceof Error ? error.message : "Unable to download invoice. Please try again.");
    }
  };

  const withinReturnWindow =
    !!deliveredAt &&
    Date.now() - new Date(deliveredAt).getTime() <= RETURN_WINDOW_MS;

  return (
    <div className="min-h-screen w-full bg-gray-50 px-4 py-8 sm:px-8 lg:px-12 xl:px-16">
      <div className="w-full max-w-none">
        {/* Back navigation */}
        <Link
          to="/users/orders"
          className="inline-flex items-center gap-2 text-sm text-gray-500 hover:text-orange-600 mb-6 transition"
        >
          <ArrowLeft size={17} />
          Back to orders
        </Link>

        {/* Order header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
          <div>
            <p className="text-sm text-gray-500 mb-1">Order details</p>

            <h1 className="text-2xl sm:text-3xl font-bold text-gray-900">
              Order #{order._id.slice(-8).toUpperCase()}
            </h1>

            <p className="text-sm text-gray-500 mt-2">
              Placed on {formatDate(order.orderDate || order.createdAt)}
            </p>
          </div>

          <span
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-full border text-sm font-semibold w-fit ${paymentBadge.style}`}
          >
            {paymentBadge.icon}
            {paymentBadge.label}
          </span>
        </div>

        {/* Return request message */}
        {anyReturnRequested && (
          <div className="mb-6 flex items-start gap-4 rounded-2xl border border-emerald-200 bg-gradient-to-r from-emerald-50 to-green-50 p-5 shadow-sm">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-emerald-100">
              <CheckCircle2 className="text-emerald-600" size={24} />
            </div>

            <div className="min-w-0">
              <h3 className="text-base font-bold text-emerald-900">
                Return request submitted!
              </h3>
              <p className="mt-1 text-sm leading-relaxed text-emerald-800">
                Your return request has been received successfully. It is now
                waiting for approval. We'll update you once it's reviewed.
              </p>
              <span className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-white/80 px-3 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200">
                <Clock size={13} />
                Awaiting approval
              </span>
            </div>
          </div>
        )}

        {/* Full-width layout */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Main content */}
          <div className="lg:col-span-2 space-y-6">
            {/* Ordered items, one by one */}
            <section className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 sm:p-7">
              <div className="flex items-center gap-3 mb-6">
                <div className="w-10 h-10 rounded-xl bg-orange-50 flex items-center justify-center">
                  <ShoppingBag className="text-orange-500" size={20} />
                </div>

                <div>
                  <h2 className="font-semibold text-gray-900">Ordered items</h2>

                  <p className="text-xs text-gray-500">
                    {order.orderStatus === "cancelled" ? 0 : activeOrderQuantity(order.items)} active item(s) in this order
                  </p>
                </div>
              </div>

              <div className="space-y-4">
                {order.items.map((item, index) => {
                  const product =
                    typeof item.product === "string" ? null : item.product;

                  const productId =
                    typeof item.product === "string"
                      ? item.product
                      : item.product?._id;

                  // "active" items follow the order's status; the others
                  // (cancelled / return_requested / returned) have their own
                  const displayStatus: string =
                    item.status === "active" ? order.orderStatus : item.status;
                  const badge = getItemBadge(displayStatus);

                  const itemCancelled = item.status === "cancelled";

                  const itemReturnRequested =
                    returnSentIds.includes(item._id) ||
                    item.status === "return_requested";

                  // the backend only allows cancelling while the order is
                  // "confirmed" and the item is still active
                  const canCancel =
                    item.status === "active" &&
                    order.orderStatus === "confirmed";

                  const canReturn =
                    item.status === "active" &&
                    order.orderStatus === "delivered" &&
                    withinReturnWindow &&
                    !itemReturnRequested;

                  return (
                    <div
                      key={`${item._id || productId || index}-${index}`}
                      className="rounded-xl border border-gray-100 p-4 sm:p-5"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                        <div className="flex items-center gap-5 min-w-0">
                          {/* Clickable product image */}
                          <Link
                            to={productId ? `/product/${productId}` : "#"}
                            className="w-24 h-24 sm:w-28 sm:h-28 shrink-0 bg-gray-50 rounded-xl border border-gray-100 overflow-hidden flex items-center justify-center hover:border-orange-300 transition"
                          >
                            {product?.images?.[0] ? (
                              <img
                                src={product.images[0]}
                                alt={product.name || "Product"}
                                className="w-full h-full object-contain p-2 hover:scale-105 transition-transform duration-300"
                              />
                            ) : (
                              <Package size={32} className="text-gray-300" />
                            )}
                          </Link>

                          {/* Product information */}
                          <div className="min-w-0">
                            <Link
                              to={productId ? `/product/${productId}` : "#"}
                              className="font-semibold text-base sm:text-lg text-gray-900 hover:text-orange-600 transition line-clamp-2"
                            >
                              {product?.name || "Product"}
                            </Link>

                            {product?.brand && (
                              <p className="text-sm text-gray-500 mt-1">
                                {product.brand}
                              </p>
                            )}

                            <p className="text-sm text-gray-500 mt-2">
                              Quantity: {item.quantity}
                            </p>

                            <p className="text-xs text-gray-400 mt-1">
                              Unit price: {formatPrice(item.price)}
                            </p>
                          </div>
                        </div>

                        {/* Item total (after this item's share of the discount) */}
                        <div className="sm:text-right">
                          <p className="text-xs text-gray-400 mb-1">
                            Item total
                          </p>

                          <p
                            className={`font-semibold text-lg whitespace-nowrap ${
                              itemCancelled
                                ? "text-gray-400 line-through"
                                : "text-gray-900"
                            }`}
                          >
                            {formatPrice(item.finalAmount)}
                          </p>

                          {item.discountShare > 0 && (
                            <p className="text-xs text-green-600 mt-1">
                              Saved {formatPrice(item.discountShare)}
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Item status + action */}
                      <div className="mt-4 pt-4 border-t border-gray-100 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`px-3 py-1.5 rounded-full text-xs font-semibold ${badge.style}`}
                          >
                            {badge.label}
                          </span>

                          {displayStatus === "delivered" && deliveredAt && (
                            <span className="text-xs text-gray-400">
                              {formatTrackDate(deliveredAt)}
                            </span>
                          )}

                          {itemCancelled && item.cancelledAt && (
                            <span className="text-xs text-gray-400">
                              {formatTrackDate(item.cancelledAt)}
                            </span>
                          )}

                          {itemCancelled && item.refund.status === "completed" && (
                            <span className="text-xs text-green-600">
                              {formatPrice(item.refund.amount)} refunded to
                              wallet
                            </span>
                          )}

                          {itemCancelled && item.refund.status === "pending" && (
                            <span className="text-xs text-amber-600">
                              Refund of {formatPrice(item.refund.amount)} is
                              pending
                            </span>
                          )}

                          {itemCancelled && item.refund.status === "failed" && (
                            <span className="text-xs text-red-600">
                              Refund failed, please contact support
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          {canCancel && (
                            <button
                              type="button"
                              onClick={() => openCancelModal(item._id)}
                              className="inline-flex items-center gap-2 px-4 py-2 rounded-full border border-red-200 bg-white text-red-600 text-sm font-semibold hover:bg-red-50 transition"
                            >
                              <XCircle size={16} />
                              Cancel item
                            </button>
                          )}

                          {canReturn && (
                            <button
                              type="button"
                              onClick={() => openReturnModal(item._id)}
                              className="inline-flex items-center gap-2 px-4 py-2 rounded-full border border-orange-200 bg-white text-orange-600 text-sm font-semibold hover:bg-orange-50 transition"
                            >
                              <RotateCcw size={16} />
                              Return item
                            </button>
                          )}

                          {itemReturnRequested && (
                            <button
                              type="button"
                              disabled
                              className="inline-flex items-center gap-2 px-4 py-2 rounded-full border border-orange-200 bg-white text-orange-600 text-sm font-semibold opacity-50 cursor-not-allowed"
                            >
                              <RotateCcw size={16} />
                              Return requested
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Cancel reason */}
                      {itemCancelled && item.cancelReason && (
                        <p className="mt-3 text-xs text-gray-500">
                          <span className="font-medium text-gray-700">
                            Reason:
                          </span>{" "}
                          {item.cancelReason}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Order tracking */}
            <section className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 sm:p-7">
              <div className="flex items-center justify-between gap-3 mb-6">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-orange-50 flex items-center justify-center">
                    <Truck className="text-orange-500" size={20} />
                  </div>

                  <div>
                    <h2 className="font-semibold text-gray-900">
                      Order tracking
                    </h2>

                    <p className="text-xs text-gray-500">
                      Follow your order's journey
                    </p>
                  </div>
                </div>

                <span
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold ${
                    isCancelled
                      ? "bg-red-50 text-red-600"
                      : order.orderStatus === "delivered"
                      ? "bg-green-50 text-green-700"
                      : "bg-orange-50 text-orange-600"
                  }`}
                >
                  {isCancelled
                    ? "Cancelled"
                    : order.orderStatus === "return_requested"
                    ? "Return requested"
                    : order.orderStatus === "returned"
                    ? "Returned"
                    : order.orderStatus === "payment_pending"
                    ? "Payment pending"
                    : TRACK_STEPS[reachedIndex].label}
                </span>
              </div>

              <ol>
                {TRACK_STEPS.map((step, i) => {
                  const done = i <= reachedIndex;
                  const date = trackDates[step.key];
                  const isLast = i === TRACK_STEPS.length - 1 && !isCancelled;
                  const lineDone = i < reachedIndex;

                  return (
                    <li
                      key={step.key}
                      className="relative flex gap-4 pb-8 last:pb-0"
                    >
                      {/* connector line */}
                      {!isLast && (
                        <span
                          className={`absolute left-[7px] top-4 h-full w-0.5 ${
                            lineDone ? "bg-green-500" : "bg-gray-200"
                          }`}
                        />
                      )}

                      {/* dot */}
                      <span
                        className={`relative z-10 mt-1 h-4 w-4 shrink-0 rounded-full border-2 ${
                          done
                            ? "border-green-500 bg-green-500"
                            : "border-gray-300 bg-white"
                        }`}
                      />

                      <div className="min-w-0">
                        <p
                          className={`text-sm sm:text-base font-semibold ${
                            done ? "text-gray-900" : "text-gray-400"
                          }`}
                        >
                          {step.label}
                          {done && date && (
                            <span className="ml-2 text-xs sm:text-sm font-normal text-gray-400">
                              {formatTrackDate(date)}
                            </span>
                          )}
                        </p>

                        <p
                          className={`text-xs sm:text-sm mt-1 ${
                            done ? "text-gray-500" : "text-gray-300"
                          }`}
                        >
                          {done ? step.note : "Waiting"}
                        </p>
                      </div>
                    </li>
                  );
                })}

                {/* cancelled */}
                {isCancelled && (
                  <li className="relative flex gap-4">
                    <span className="relative z-10 mt-1 h-4 w-4 shrink-0 rounded-full border-2 border-red-500 bg-red-500" />

                    <div className="min-w-0">
                      <p className="text-sm sm:text-base font-semibold text-red-600">
                        Cancelled
                        <span className="ml-2 text-xs sm:text-sm font-normal text-gray-400">
                          {formatTrackDate(
                            order.trackingDates.cancelled || order.updatedAt
                          )}
                        </span>
                      </p>

                      <p className="text-xs sm:text-sm mt-1 text-gray-500">
                        {order.cancelReason
                          ? `This order was cancelled: ${order.cancelReason}`
                          : "This order was cancelled."}
                      </p>
                    </div>
                  </li>
                )}
              </ol>
            </section>

            {/* Delivery address */}
            <section className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 sm:p-7">
              <div className="flex items-center gap-3 mb-5">
                <div className="w-10 h-10 rounded-xl bg-orange-50 flex items-center justify-center">
                  <MapPin className="text-orange-500" size={20} />
                </div>

                <div>
                  <h2 className="font-semibold text-gray-900">
                    Delivery address
                  </h2>

                  <p className="text-xs text-gray-500">Shipping information</p>
                </div>
              </div>

              {typeof order.address !== "string" && order.address ? (
                <div className="text-sm text-gray-600 space-y-1">
                  <p className="font-semibold text-gray-900">
                    {order.address.fullName}
                  </p>

                  <p>{order.address.address}</p>

                  <p>
                    {order.address.city}, {order.address.state}
                  </p>

                  <p>
                    {order.address.country} - {order.address.zipCode}
                  </p>

                  <p className="pt-2">Phone: {order.address.phone}</p>
                </div>
              ) : (
                <p className="text-sm text-gray-500">
                  Address details are unavailable.
                </p>
              )}
            </section>
          </div>

          {/* Sidebar */}
          <div className="space-y-6">
            {canDownloadInvoice && (
              <section className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 sm:p-6">
                <div className="flex items-center gap-3 mb-3">
                  <Receipt className="text-orange-500" size={20} />
                  <h2 className="font-semibold text-gray-900">Order invoice</h2>
                </div>
                <p className="text-xs text-gray-500 mb-4">
                  Download your delivered order invoice as a PDF.
                </p>
                <button type="button" onClick={downloadInvoice}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-orange-500 px-4 py-3 text-sm font-semibold text-white hover:bg-orange-600 transition">
                  <Download size={17} /> Download invoice
                </button>
                {invoiceError && <p role="alert" className="mt-3 text-xs text-red-600">{invoiceError}</p>}
              </section>
            )}

            {/* Payment details */}
            <section className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 sm:p-6">
              <div className="flex items-center gap-3 mb-5">
                <CreditCard className="text-orange-500" size={20} />

                <h2 className="font-semibold text-gray-900">Payment details</h2>
              </div>

              <div className="space-y-4 text-sm">
                <div className="flex justify-between gap-3">
                  <span className="text-gray-500">Payment method</span>

                  <span className="font-medium text-gray-900 capitalize">
                    {order.paymentMethod === "cod" ? "Cash on delivery" : order.paymentMethod || "N/A"}
                  </span>
                </div>

                <div className="flex justify-between gap-3">
                  <span className="text-gray-500">Payment status</span>

                  <span className="font-medium text-gray-900 capitalize">
                    {paymentBadge.label}
                  </span>
                </div>

                {order.razorpayOrderId && (
                  <div className="pt-3 border-t border-gray-100">
                    <p className="text-xs text-gray-500 mb-1">
                      Payment reference
                    </p>

                    <p className="text-xs font-medium text-gray-700 break-all">
                      {order.razorpayOrderId}
                    </p>
                  </div>
                )}
              </div>
            </section>

            {/* Order summary */}
            <section className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 sm:p-6">
              <div className="flex items-center gap-3 mb-5">
                <Receipt className="text-orange-500" size={20} />

                <h2 className="font-semibold text-gray-900">Order summary</h2>
              </div>

              <div className="space-y-4 text-sm">
                <div className="flex justify-between">
                  <span className="text-gray-500">Subtotal</span>

                  <span className="text-gray-900">
                    {formatPrice(order.subtotal)}
                  </span>
                </div>

                <div className="flex justify-between">
                  <span className="text-gray-500">Discount</span>

                  <span className="text-green-600">
                    -{formatPrice(order.discountAmount)}
                  </span>
                </div>

                {order.coupon && typeof order.coupon !== "string" && (
                  <div className="flex justify-between items-center gap-2">
                    <span className="text-gray-500 flex items-center gap-1">
                      <Tag size={14} />
                      Coupon
                    </span>

                    <span className="text-xs font-semibold text-orange-600">
                      {order.coupon.code}
                    </span>
                  </div>
                )}

                <div className="border-t border-dashed border-gray-200 pt-4 flex justify-between items-center">
                  <span className="font-semibold text-gray-900">
                    Total amount
                  </span>

                  <span className="text-xl font-bold text-orange-600">
                    {formatPrice(order.totalAmount)}
                  </span>
                </div>

                {order.refundedAmount > 0 && (
                  <div className="flex justify-between items-center">
                    <span className="text-gray-500">Refunded to wallet</span>

                    <span className="font-medium text-blue-600">
                      {formatPrice(order.refundedAmount)}
                    </span>
                  </div>
                )}
              </div>
            </section>

            {/* Order date */}
            <div className="bg-orange-50 border border-orange-100 rounded-2xl p-5 flex items-start gap-3">
              <CalendarDays className="text-orange-500 mt-0.5" size={20} />

              <div>
                <p className="text-sm font-semibold text-gray-900">
                  Order placed
                </p>

                <p className="text-xs text-gray-600 mt-1">
                  {formatDate(order.orderDate || order.createdAt)}
                </p>
              </div>
            </div>

            {/* Delivery information */}
            <div className="bg-white border border-gray-100 rounded-2xl p-5 flex items-start gap-3">
              <Truck className="text-orange-500 mt-0.5" size={20} />

              <div>
                <p className="text-sm font-semibold text-gray-900">
                  Delivery information
                </p>

                <p className="text-xs text-gray-500 mt-1">
                  Your order details and delivery address are available here.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Cancel item modal */}
      {cancelItemId && (
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/50 px-4"
          onClick={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          role="presentation"
        >
          <div
            className="w-full max-w-md bg-white rounded-2xl shadow-xl p-6"
            onClick={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="cancel-order-title"
          >
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-red-50 flex items-center justify-center">
                <XCircle className="text-red-500" size={20} />
              </div>

              <div className="min-w-0">
                <h3
                  id="cancel-order-title"
                  className="font-semibold text-gray-900"
                >
                  Cancel this item?
                </h3>

                <p className="text-xs text-gray-500 truncate">
                  {getItemName(cancelTarget)} · Order #
                  {order._id.slice(-8).toUpperCase()}
                </p>
              </div>
            </div>

            {cancelTarget && order.paymentStatus !== "cod" && (
              <p className="mb-4 rounded-lg bg-blue-50 px-3 py-2 text-xs text-blue-700">
                {formatPrice(cancelTarget.finalAmount)} will be refunded to
                your wallet.
              </p>
            )}

            <label
              htmlFor="cancelReason"
              className="block text-sm font-medium text-gray-700 mb-2"
            >
              Reason for cancellation
            </label>

            <textarea
              id="cancelReason"
              rows={4}
              maxLength={500}
              value={cancelReason}
              onChange={(e) => {
                setCancelReason(e.target.value);
                if (cancelError) setCancelError("");
              }}
              disabled={cancelling}
              placeholder="Tell us why you want to cancel this item"
              className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-orange-400 disabled:bg-gray-50 resize-none"
            />

            <div className="flex justify-between mt-1">
              <p className="text-xs text-red-500 min-h-[1rem]">{cancelError}</p>

              <p className="text-xs text-gray-400">{cancelReason.length}/500</p>
            </div>

            <div className="flex justify-end gap-3 mt-5">
              <button
                type="button"
                onClick={closeCancelModal}
                disabled={cancelling}
                className="px-4 py-2 rounded-lg border border-gray-200 text-sm font-medium text-gray-700 hover:bg-gray-50 transition disabled:opacity-50"
              >
                Keep item
              </button>

              <button
                type="button"
                onClick={handleCancelItem}
                disabled={cancelling || !cancelReason.trim()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-red-600 text-white text-sm font-medium hover:bg-red-700 transition disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {cancelling && (
                  <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                )}
                {cancelling ? "Cancelling..." : "Confirm cancel"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Return item modal (stays open when clicking outside; use the Close button) */}
      {returnItemId && (
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/50 px-4"
          onClick={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          role="presentation"
        >
          <div
            className="w-full max-w-md bg-white rounded-2xl shadow-xl p-6"
            onClick={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="return-order-title"
          >
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-orange-50 flex items-center justify-center">
                <RotateCcw className="text-orange-500" size={20} />
              </div>

              <div className="min-w-0">
                <h3
                  id="return-order-title"
                  className="font-semibold text-gray-900"
                >
                  Return this item
                </h3>

                <p className="text-xs text-gray-500 truncate">
                  {getItemName(returnTarget)} · Order #
                  {order._id.slice(-8).toUpperCase()}
                </p>
              </div>
            </div>

            <label
              htmlFor="returnReason"
              className="block text-sm font-medium text-gray-700 mb-2"
            >
              Reason for returning
            </label>

            <select
              id="returnReason"
              value={returnReason}
              onChange={(e) => {
                setReturnReason(e.target.value);
                if (returnError) setReturnError("");
              }}
              disabled={returning}
              className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-orange-400 disabled:bg-gray-50"
            >
              <option value="">Select a reason</option>
              {RETURN_REASONS.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>

            <label
              htmlFor="returnDescription"
              className="block text-sm font-medium text-gray-700 mt-4 mb-2"
            >
              Description
            </label>

            <textarea
              id="returnDescription"
              rows={4}
              maxLength={1000}
              value={returnDescription}
              onChange={(e) => {
                setReturnDescription(e.target.value);
                if (returnError) setReturnError("");
              }}
              disabled={returning}
              placeholder="Describe the issue"
              className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-orange-400 disabled:bg-gray-50 resize-none"
            />

            <div className="flex justify-between mt-1">
              <p className="text-xs text-red-500 min-h-[1rem]">{returnError}</p>

              <p className="text-xs text-gray-400">
                {returnDescription.length}/1000
              </p>
            </div>

            <div className="flex justify-end gap-3 mt-5">
              <button
                type="button"
                onClick={closeReturnModal}
                disabled={returning}
                className="px-4 py-2 rounded-lg border border-gray-200 text-sm font-medium text-gray-700 hover:bg-gray-50 transition disabled:opacity-50"
              >
                Close
              </button>

              <button
                type="button"
                onClick={handleReturnItem}
                disabled={
                  returning || !returnReason || !returnDescription.trim()
                }
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-orange-500 text-white text-sm font-medium hover:bg-orange-600 transition disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {returning && (
                  <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                )}
                {returning ? "Sending..." : "Submit return"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Order;