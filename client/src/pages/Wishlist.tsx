import { useEffect, useState } from "react"
import { Link } from "react-router-dom"
import { Heart } from "lucide-react"
import { toast } from "react-toastify"
import ProfileSidebar from "../components/layouts/Profilesidebar"
import ProductImage from "../components/ProductImage"
import WishlistButton from "../components/WishlistButton"
import { ProductCardsSkeleton } from "../loading/skeleton"
import { addToCart, getCart } from "../redux/features/cartSlice"
import { getWishlist } from "../redux/features/wishlistSlice"
import { useAppDispatch, useAppSelector } from "../redux/hooks"
import type { WishlistItem } from "../utils/apiTypes"

const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" })
const grid = "grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4"
const action = "mt-4 block w-full rounded-xl bg-[#111] px-4 py-3 text-center text-sm font-semibold text-white hover:bg-[#ff5a1f] disabled:cursor-not-allowed disabled:bg-gray-300"

type Offer = Extract<WishlistItem, { available: true }>["offers"][number]

// Preview one item at a time. Checkout validates the coupon against the full order.
function offerPrice(price: number, offer: Offer) {
  const discount = offer.discountType === "percentage"
    ? Math.min(price * offer.discountValue / 100, offer.maxDiscount ?? price)
    : offer.discountValue
  const savings = Math.round((Math.min(price, discount) + Number.EPSILON) * 100) / 100
  return money.format(price - savings)
}

function SavedProduct({ item }: { item: WishlistItem }) {
  const dispatch = useAppDispatch()
  const [adding, setAdding] = useState(false)
  const { productId, variantId } = item
  const path = `/product/${productId}${variantId ? `?variant=${variantId}` : ""}`
  const add = async () => {
    if (adding) return
    setAdding(true)
    try {
      await dispatch(addToCart({ productId, variantId: variantId ?? null, size: null, quantity: 1 })).unwrap()
      void dispatch(getCart())
      toast.success("Added to bag")
    } catch (error) {
      toast.error(typeof error === "string" ? error : "Could not add to bag")
    } finally {
      setAdding(false)
    }
  }

  return (
    <li className="flex min-w-0 flex-col wrap-anywhere rounded-2xl border border-gray-200 bg-white p-4">
      {item.available ? <>
        <Link to={path}>
          <ProductImage src={item.image} alt={item.name} className="aspect-square w-full rounded-xl bg-gray-50 object-contain" />
          <p className="mt-4 text-xs font-medium uppercase tracking-wide text-gray-500">{item.brand}</p>
          <h2 className="mt-1 font-semibold hover:underline">{item.name}</h2>
        </Link>
        {item.color && <p className="mt-1 text-sm capitalize text-gray-600">{item.color}</p>}
        <p className="mt-2 font-bold">{money.format(item.price)}</p>
        {item.offers.map(offer => (
          <p key={offer.code} className="mt-1 text-xs text-emerald-700">
            <strong>Est. {offerPrice(item.price, offer)}</strong> · {offer.discountType === "percentage" ? `${offer.discountValue}%` : money.format(offer.discountValue)} off
            {offer.maxDiscount != null && ` up to ${money.format(offer.maxDiscount)}`} with {offer.code} at checkout
          </p>
        ))}
        <p className={`mb-4 mt-2 text-sm ${item.stock > 0 ? "text-emerald-700" : "text-red-600"}`}>
          {item.stock > 0 ? "In stock" : "Out of stock"}
        </p>
        <div className="mt-auto">
          {item.sizes.length && item.stock > 0
            ? <Link className={action} to={path}>Choose size to add to cart</Link>
            : <button type="button" className={action} disabled={adding || item.stock <= 0} onClick={add}>
                {adding ? "Adding…" : "Add to cart"}
              </button>}
        </div>
      </> : <p className="my-auto py-8 text-center text-gray-500">This selection is no longer available.</p>}
      <div className="mt-3 text-center">
        <WishlistButton productId={productId} variantId={variantId} name={item.available ? item.name : "unavailable item"} showLabel />
      </div>
    </li>
  )
}

export default function Wishlist() {
  const dispatch = useAppDispatch()
  const { items, loaded, loading, error } = useAppSelector(state => state.wishlistData)
  useEffect(() => { void dispatch(getWishlist()) }, [dispatch])

  return (
    <div className="min-h-screen bg-[#f6f6f6] text-[#111111]">
      <div className="w-full px-3 py-4 sm:px-4 lg:px-5">
        <div className="grid min-h-[calc(100vh-105px)] w-full grid-cols-1 gap-5 lg:grid-cols-[320px_minmax(0,1fr)]">
          <ProfileSidebar />
          <main className="w-full min-w-0 rounded-2xl border border-gray-200 bg-white shadow-sm">
            <div className="flex h-full min-h-[calc(100vh-105px)] flex-col p-6 sm:p-7 lg:p-9">
              <div className="mb-6 flex items-center justify-between gap-4 border-b border-gray-100 pb-6">
                <div>
                  <h1 className="text-3xl font-bold tracking-tight text-gray-900 sm:text-4xl">My Wishlist</h1>
                  <p className="mt-1 text-sm text-gray-400">View your saved products and add them to your cart.</p>
                </div>
                <div className="hidden size-14 shrink-0 items-center justify-center rounded-xl bg-[#fff1eb] text-[#ff5a1f] sm:flex">
                  <Heart size={28} strokeWidth={1.6} aria-hidden="true" />
                </div>
              </div>

              {loading || (!loaded && !error) ? <ProductCardsSkeleton count={6} className={grid} />
                : error ? <p role="alert" className="rounded-2xl border border-red-100 px-6 py-16 text-center text-sm text-red-700">{error} <button className="underline" onClick={() => dispatch(getWishlist())}>Try again</button></p>
                : items.length ? <ul className={`grid gap-4 ${grid}`}>{items.map(item => <SavedProduct key={item._id} item={item} />)}</ul>
                : <div className="flex flex-1 flex-col items-center justify-center rounded-2xl border border-dashed border-gray-300 px-4 py-16 text-center">
                    <Heart className="mx-auto mb-4 text-[#ff5a1f]" size={38} />
                    <h2 className="text-xl font-semibold">Your wishlist is empty</h2>
                    <p className="mb-6 mt-2 text-gray-600">Tap the heart on a product to save it here.</p>
                    <Link to="/products" className="rounded-xl bg-black px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#ff5a1f]">Continue Shopping</Link>
                  </div>}
            </div>
          </main>
        </div>
      </div>
    </div>
  )
}
