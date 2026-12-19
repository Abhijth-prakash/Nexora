import { Banknote, CreditCard, Landmark, Wallet } from "lucide-react";
import type { ReactNode } from "react";

const methods = [
  { id: "online", name: "Online Payment", icon: CreditCard, description: "UPI, cards, net banking and wallets via Razorpay" },
  { id: "cod", name: "Cash on Delivery", icon: Banknote, description: "Verify by email OTP and pay when your order arrives" },
  { id: "wallet", name: "Nexora Wallet", icon: Wallet, description: "Pay the full order amount from your balance" },
] as const;

export type PaymentMethod = typeof methods[number]["id"];

type Props = {
  selected: PaymentMethod;
  onSelect: (method: PaymentMethod) => void;
  disabled: boolean;
  onlineOnly: boolean;
  walletDisabled: boolean;
  walletInfo: ReactNode;
};

export default function PaymentMethods({ selected, onSelect, disabled, onlineOnly, walletDisabled, walletInfo }: Props) {
  return (
    <fieldset disabled={disabled} className="min-w-0 space-y-3">
      <legend className="mb-5 text-lg font-semibold tracking-tight">Payment method</legend>
      {methods.map(({ id, name, icon: Icon, description }) => (
        <div key={id} className={`rounded-md border ${selected === id ? "border-[#111] ring-1 ring-[#111]" : "border-neutral-200"}`}>
          <label className="flex cursor-pointer items-start gap-3 p-4 has-disabled:cursor-not-allowed has-disabled:text-neutral-500">
            <Icon className="shrink-0" size={20} strokeWidth={1.7} />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold">{name}</span>
              <span className="mt-1 block text-xs leading-5 text-neutral-500">{description}</span>
            </span>
            <input type="radio" name="payment" aria-label={name} checked={selected === id}
              disabled={id !== "online" && (onlineOnly || (id === "wallet" && walletDisabled))}
              onChange={() => onSelect(id)} className="mt-0.5 size-4 shrink-0 accent-[#ff5a1f]" />
          </label>
          {id === "wallet" && <div className="px-4 pb-4 text-xs sm:pl-12" aria-live="polite">{walletInfo}</div>}
          {id === "online" && selected === id && (
            <div className="flex flex-wrap items-center gap-3 px-4 pb-4 text-xs font-medium text-neutral-600 sm:pl-12">
              <span className="inline-flex font-bold italic">UPI
                <svg aria-hidden="true" width="12" height="16" viewBox="0 0 13 16">
                  <path fill="#16864b" d="M8 0l5 8-10 8Z" /><path fill="#ed811d" d="M5 0l5 8-10 8Z" />
                </svg>
              </span>
              <span className="flex items-center gap-1"><CreditCard size={15} /> Cards</span>
              <span className="flex items-center gap-1"><Landmark size={15} /> Net banking</span>
              <span className="flex items-center gap-1"><Wallet size={15} /> Wallets</span>
            </div>
          )}
        </div>
      ))}
    </fieldset>
  );
}
