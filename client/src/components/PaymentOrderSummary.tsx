import { MapPin, Pencil } from "lucide-react";
import type { Baseorder } from "../utils/baseTypes";
import ProductImage from "./ProductImage";

const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });

type Props = {
  order: Baseorder;
  onEdit?: () => void;
  walletPaid: boolean;
};

export default function PaymentOrderSummary({ order, onEdit, walletPaid }: Props) {
  const address = order.deliveryAddress ?? (typeof order.address === "object" ? order.address : null);
  const delivery = Math.max(0, Math.round((order.totalAmount - order.subtotal + order.discountAmount) * 100) / 100);
  const code = typeof order.coupon === "object" && order.coupon?.code;

  return (
    <section aria-label="Order summary" className="min-w-0 wrap-anywhere text-sm">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-semibold tracking-tight">Order summary</h2>
        {onEdit && (
          <button type="button" onClick={onEdit} className="flex items-center gap-1.5 py-2 text-xs font-semibold underline underline-offset-4 hover:text-[#d34712]">
            <Pencil size={13} /> Edit Order
          </button>
        )}
      </div>
      <p className="text-xs text-neutral-500">Order #{order._id.slice(-8).toUpperCase()}</p>
      <ul className="my-5 space-y-4">
        {order.items.map(item => {
          const product = typeof item.product === "object" ? item.product : null;
          const variant = typeof item.variantId === "object" ? item.variantId
            : product?.variants?.find(value => value._id === item.variantId);
          const image = item.image ?? variant?.images?.[0] ?? product?.images?.[0];
          return (
            <li key={item._id} className="flex items-center gap-3">
              <ProductImage src={image} alt="" className="size-16 shrink-0 rounded border border-neutral-200 bg-neutral-50 object-contain sm:size-20" />
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{item.name ?? product?.name ?? "Ordered product"}</p>
                <p className="mt-1 text-xs text-neutral-500">
                  {[item.color ?? variant?.color ?? product?.color, item.size, `Qty ${item.quantity}`].filter(Boolean).join(" · ")}
                </p>
              </div>
              {Number.isFinite(item.price) && <p className="text-right font-medium tabular-nums">
                {money.format(item.price)}
                {item.quantity > 1 && <span className="block text-xs text-neutral-500">each</span>}
              </p>}
            </li>
          );
        })}
      </ul>
      <div className="flex gap-3 border-y border-neutral-200 py-5">
        <MapPin className="mt-0.5 shrink-0" size={17} />
        <div>
          <h3 className="font-semibold">Delivery address</h3>
          {address ? (
            <address className="mt-1 text-sm not-italic leading-relaxed text-neutral-600">
              {address.fullName}<br />
              {[address.address, address.city, address.state, address.zipCode, address.country].filter(Boolean).join(", ")}
            </address>
          ) : <p>Delivery address unavailable.</p>}
        </div>
      </div>
      <dl className="space-y-3 pt-5 text-neutral-600 tabular-nums">
        <div className="flex justify-between"><dt>Subtotal</dt><dd>{money.format(order.subtotal)}</dd></div>
        <div className="flex justify-between"><dt>Product discounts</dt><dd>Not itemized</dd></div>
        <div className="flex justify-between gap-3">
          <dt>Coupon discount{code && ` (${code})`}</dt>
          <dd className={order.discountAmount ? "font-medium text-emerald-700" : ""}>
            {order.discountAmount ? `−${money.format(order.discountAmount)}` : "None"}
          </dd>
        </div>
        <div className="flex justify-between"><dt>Delivery</dt><dd>{delivery ? money.format(delivery) : "Free"}</dd></div>
        <div className="flex justify-between"><dt>Wallet applied</dt><dd>{walletPaid ? money.format(order.totalAmount) : "Not applied"}</dd></div>
        <div className="flex items-baseline justify-between gap-2 border-t border-neutral-200 pt-4 font-semibold text-[#111]">
          <dt>{walletPaid || order.paymentStatus === "paid" ? "Amount paid" : "Payable amount"}</dt>
          <dd className="text-2xl tracking-tight">{money.format(order.totalAmount)}</dd>
        </div>
      </dl>
    </section>
  );
}
