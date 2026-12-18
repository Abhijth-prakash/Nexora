import type { Baseorder } from "../utils/baseTypes";

const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });

export default function PaymentOrderSummary({ order }: { order: Baseorder }) {
  const address = order.deliveryAddress ?? (typeof order.address === "object" ? order.address : null);
  const delivery = Math.max(0, Math.round((order.totalAmount - order.subtotal + order.discountAmount) * 100) / 100);
  return (
    <section aria-label="Order summary" className="mb-6 rounded-3xl bg-white p-5 text-[#12142B] shadow-sm sm:p-6">
      <h2 className="text-xl font-semibold">Order summary</h2>
      <p className="mb-4 text-sm text-slate-600">Order #{order._id.slice(-8).toUpperCase()}</p>
      <ul className="space-y-3 border-b border-slate-200 pb-4">
        {order.items.map(item => {
          const product = typeof item.product === "object" ? item.product : null;
          const variant = typeof item.variantId === "object" ? item.variantId
            : product?.variants?.find(value => value._id === item.variantId);
          const image = item.image ?? variant?.images?.[0] ?? product?.images?.[0];
          return (
            <li key={item._id} className="flex items-center gap-3">
              {image && <img src={image} alt="" className="size-12 rounded-lg object-cover" />}
              <div className="min-w-0">
                <p className="font-medium">{item.name ?? product?.name ?? "Ordered product"}</p>
                <p className="text-sm text-slate-600">
                  {[item.color ?? variant?.color ?? product?.color, item.size, `Qty ${item.quantity}`].filter(Boolean).join(" · ")}
                </p>
              </div>
            </li>
          );
        })}
      </ul>
      <dl className="my-4 space-y-2 text-sm">
        <div className="flex justify-between"><dt>Subtotal</dt><dd>{money.format(order.subtotal)}</dd></div>
        <div className="flex justify-between"><dt>Coupon discount</dt><dd>{money.format(order.discountAmount)}</dd></div>
        <div className="flex justify-between"><dt>Delivery</dt><dd>{delivery ? money.format(delivery) : "Free"}</dd></div>
        <div className="flex justify-between font-semibold"><dt>Payable amount</dt><dd>{money.format(order.totalAmount)}</dd></div>
      </dl>
      <h3 className="font-medium">Delivery address</h3>
      {address ? (
        <address className="text-sm not-italic text-slate-600">
          {address.fullName}<br />
          {[address.address, address.city, address.state, address.zipCode, address.country].filter(Boolean).join(", ")}
        </address>
      ) : <p className="text-sm text-slate-600">Delivery address unavailable.</p>}
    </section>
  );
}
