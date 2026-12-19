import { Heart, LoaderCircle, RefreshCw } from "lucide-react"
import { useEffect } from "react"
import { useNavigate } from "react-router-dom"
import { toast } from "react-toastify"
import { useAppDispatch, useAppSelector } from "../redux/hooks"
import { addToWishlist, checkWishlist, getWishlist, removeFromWishlist, wishlistKey } from "../redux/features/wishlistSlice"
import type { WishlistSelection } from "../utils/apiTypes"

type Props = WishlistSelection & { name: string; detail?: boolean; showLabel?: boolean }

export default function WishlistButton({ productId, variantId = null, name, detail, showLabel }: Props) {
  const dispatch = useAppDispatch()
  const navigate = useNavigate()
  const logged = useAppSelector(state => state.userData.logged)
  const key = wishlistKey({ productId, variantId })
  const itemId = useAppSelector(state => state.wishlistData.ids[key])
  const busy = useAppSelector(({ wishlistData }) => wishlistData.loading || !!wishlistData.pending[key])
  const loaded = useAppSelector(state => state.wishlistData.loaded)
  const unknown = logged && !loaded && itemId === undefined

  useEffect(() => {
    if (!unknown) return
    if (detail) void dispatch(checkWishlist({ productId, variantId }))
    else void dispatch(getWishlist())
  }, [dispatch, unknown, detail, productId, variantId])

  const toggle = async () => {
    if (!logged) return navigate("/auth/login")
    if (busy) return
    try {
      if (unknown) {
        await dispatch(getWishlist()).unwrap()
        return
      }
      if (itemId) await dispatch(removeFromWishlist({ productId, variantId, itemId })).unwrap()
      else await dispatch(addToWishlist({ productId, variantId })).unwrap()
      toast.success(itemId ? "Removed from wishlist" : "Added to wishlist")
    } catch (error) {
      toast.error(typeof error === "string" ? error : "Could not update wishlist")
    }
  }

  const label = unknown ? "Retry wishlist" : itemId ? "Remove from wishlist" : "Add to wishlist"
  return (
    <button type="button" onClick={toggle} disabled={busy} aria-pressed={Boolean(itemId)}
      aria-label={`${label} for ${name}`} title={label}
      className="inline-flex min-h-10 min-w-10 items-center justify-center gap-2 rounded-full border border-gray-200 bg-white px-2 text-sm font-medium text-gray-700 shadow-sm transition hover:border-red-300 hover:text-red-600 disabled:cursor-wait">
      {busy ? <LoaderCircle aria-hidden size={18} className="animate-spin" />
        : unknown ? <RefreshCw aria-hidden size={18} />
        : <Heart aria-hidden size={18} className={itemId ? "fill-red-500 text-red-500" : ""} />}
      {showLabel && (itemId ? "Remove" : label)}
    </button>
  )
}
