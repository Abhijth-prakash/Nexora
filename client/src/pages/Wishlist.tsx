import { useEffect, useState } from "react"
import { Link } from "react-router-dom"
import { Heart } from "lucide-react"
import { toast } from "react-toastify"
import ProductImage from "../components/ProductImage"
import WishlistButton from "../components/WishlistButton"
import { ProductCardsSkeleton } from "../loading/skeleton"
import { addToCart, getCart } from "../redux/features/cartSlice"
import { getWishlist } from "../redux/features/wishlistSlice"
import { useAppDispatch, useAppSelector } from "../redux/hooks"
import type { WishlistItem } from "../utils/apiTypes"

const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" })
const grid = "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
const action = "mt-4 block w-full rounded-xl bg-[#111] px-4 py-3 text-center text-sm font-semibold text-white hover:bg-[#ff5a1f] disabled:cursor-not-allowed disabled:bg-gray-300"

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
    <li className="flex flex-col rounded-2xl border border-gray-200 bg-white p-4">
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
            {offer.discountType === "percentage" ? `${offer.discountValue}%` : money.format(offer.discountValue)} off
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
    <main className="mx-auto min-h-[60vh] max-w-7xl px-4 py-10 sm:px-6 lg:px-12">
      <h1 className="mb-6 text-3xl font-bold tracking-tight">My wishlist</h1>
      {loading || (!loaded && !error) ? <ProductCardsSkeleton count={4} className={grid} />
        : error ? <p role="alert">{error} <button className="underline" onClick={() => dispatch(getWishlist())}>Try again</button></p>
        : items.length ? <ul className={`grid gap-5 ${grid}`}>{items.map(item => <SavedProduct key={item._id} item={item} />)}</ul>
        : <div className="rounded-2xl bg-gray-50 px-6 py-16 text-center">
            <Heart className="mx-auto mb-4 text-[#ff5a1f]" size={38} />
            <h2 className="text-xl font-semibold">Your wishlist is empty</h2>
            <p className="mb-6 mt-2 text-gray-600">Tap the heart on a product to save it here.</p>
            <Link to="/products" className="rounded-xl bg-black px-6 py-3 font-semibold text-white">Explore products</Link>
          </div>}
    </main>
  )
}
