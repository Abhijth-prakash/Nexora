import { itemQuantity } from "../utils/itemQuantity";

import {
  Search,
  X,
  User,
  ShoppingBag,
  LogOut,
  LogIn,
  ChevronRight,
  Package,
  Menu,
} from "lucide-react"
import { Link, useNavigate } from "react-router-dom"
import { useAppDispatch, useAppSelector } from "../redux/hooks"
import { useEffect, useId, useRef, useState } from "react"
import CatalogAutocomplete from "./CatalogAutocomplete"
import NavbarCategories from "./NavbarCategories"
import { getCart } from "../redux/features/cartSlice"
import { toast } from "react-toastify"
import { logout } from "../redux/features/userSlice"

const Navbar = () => {
  const dispatch = useAppDispatch()

  const { guestItems, cartItems } = useAppSelector(
    state => state.cartData
  )

  const { logged } = useAppSelector(state => state.userData)

  const navigate = useNavigate()
  const searchButton = useRef<HTMLButtonElement>(null)
  const searchId = useId()
  const [searchOpen, setSearchOpen] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const mobileId = useId()
  const mobileButton = useRef<HTMLButtonElement>(null)
  const mobilePanel = useRef<HTMLElement>(null)

  function closeMobile(restoreFocus = false) {
    setMobileOpen(false)
    if (restoreFocus) mobileButton.current?.focus()
  }

  useEffect(() => {
    if (!mobileOpen) return
    const closeOutside = (event: PointerEvent) => {
      const target = event.target as Node
      if (!mobilePanel.current?.contains(target) && !mobileButton.current?.contains(target)) setMobileOpen(false)
    }
    document.addEventListener("pointerdown", closeOutside)
    return () => document.removeEventListener("pointerdown", closeOutside)
  }, [mobileOpen])

  function closeSearch(restoreFocus = false) {
    setSearchOpen(false)
    if (restoreFocus) searchButton.current?.focus()
  }

  // Count products instead of total quantities
  const cartCount = itemQuantity(logged ? cartItems : guestItems)

  useEffect(() => {
    if (logged) {
      dispatch(getCart())
    }
  }, [logged, dispatch])

  const closeMenu = () => {
    (document.activeElement as HTMLElement | null)?.blur()
  }

  const handleLogout = async () => {
    closeMenu()

    try {
      await dispatch(logout()).unwrap()
    } catch {
      toast.error("Signed out on this device. The server could not confirm logout.")
    } finally {
      navigate("/auth/login", { replace: true })
    }
  }

  return (
    <div>
      {/* Promo strip */}
      <div className="bg-[#0a0a0a] text-white text-xs text-center py-2.5 px-4 flex items-center justify-center gap-2">
        <span className="bg-[#ff5a1f] text-white text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded">
          Offer
        </span>
        <span>
          Free Worldwide Shipping Over $50
          <span className="mx-2 text-white/30">|</span>
          Summer Sale Up To 70% Off
          <span className="mx-2 text-white/30">|</span>
          Limited Time Flash Deals
        </span>
      </div>

      {/* Header */}
      <div className="relative bg-white border-b border-[#ececec]" onKeyDown={event => {
        if (event.key === "Escape" && mobileOpen && !event.defaultPrevented) {
          event.preventDefault()
          closeMobile(true)
        }
      }}>
        <div
          data-catalog-navbar
          className={`mx-auto grid max-w-7xl grid-cols-[1fr_auto] items-center px-6 py-4 md:grid-cols-[auto_1fr_1fr_auto] md:gap-x-3.5 motion-safe:lg:transition-[grid-template-columns] motion-safe:lg:duration-[180ms] motion-safe:lg:ease-out ${
            searchOpen
              ? "lg:grid-cols-[minmax(8rem,1fr)_auto_clamp(12rem,calc(40vw_-_12rem),22rem)_auto_minmax(8rem,1fr)]"
              : "lg:grid-cols-[minmax(8rem,1fr)_auto_0rem_auto_minmax(8rem,1fr)]"
          }`}
        >

          {/* Logo */}
          <span data-catalog-logo className="col-start-1 row-start-1 text-2xl font-bold text-[#0a0a0a]">
            Nexora
          </span>

          {/* Nav links */}
          <nav className="contents text-sm" aria-label="Main navigation">
            <div data-catalog-links="left" className="col-start-2 row-start-1 hidden items-center gap-7 whitespace-nowrap md:flex md:justify-self-end">
              <Link
                to="/"
                className="cursor-pointer font-semibold text-[#0a0a0a] border-b-2 border-[#0a0a0a] pb-1"
              >
                Home
              </Link>

              <Link
                to="/products"
                className="cursor-pointer text-[#4a4a4a] hover:text-[#0a0a0a] transition-colors pb-1 border-b-2 border-transparent"
              >
                Shop
              </Link>

              <a
                href="#"
                className="cursor-pointer text-[#4a4a4a] hover:text-[#0a0a0a] transition-colors pb-1 border-b-2 border-transparent"
              >
                Best Sellers
              </a>

            </div>
            <div id={searchId} role="search" aria-label="Catalog" hidden={!searchOpen}
              className="col-span-full row-start-2 min-w-0 pt-3 lg:col-span-1 lg:col-start-3 lg:row-start-1 lg:pt-0"
              onKeyDown={event => {
                if (event.key === "Escape" && !event.nativeEvent.isComposing) {
                  event.preventDefault()
                  closeSearch(true)
                }
              }}>
              {searchOpen && <CatalogAutocomplete onSelect={() => closeSearch(true)} />}
            </div>
            <div data-catalog-links="right" className="col-start-3 row-start-1 hidden items-center gap-7 whitespace-nowrap md:flex lg:col-start-4">
              <NavbarCategories />

              <Link
                to="/about"
                className="cursor-pointer text-[#4a4a4a] hover:text-[#0a0a0a] transition-colors pb-1 border-b-2 border-transparent"
              >
                About
              </Link>

              <Link
                to="/contact"
                className="cursor-pointer text-[#4a4a4a] hover:text-[#0a0a0a] transition-colors pb-1 border-b-2 border-transparent"
              >
                Contact
              </Link>
            </div>
          </nav>

          {/* Icons */}
          <div data-catalog-actions className="col-start-2 row-start-1 flex items-center gap-5 justify-self-end md:col-start-4 lg:col-start-5">

            <button ref={mobileButton} type="button" aria-label={mobileOpen ? "Close navigation" : "Open navigation"}
              aria-expanded={mobileOpen} aria-controls={mobileId}
              onClick={() => setMobileOpen(open => !open)}
              className="flex cursor-pointer items-center text-[#0a0a0a] hover:text-[#ff5a1f] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ff5a1f] md:hidden">
              {mobileOpen ? <X size={20} /> : <Menu size={20} />}
            </button>

            <button
              ref={searchButton}
              type="button"
              aria-label={searchOpen ? "Close search" : "Search"}
              aria-expanded={searchOpen}
              aria-controls={searchId}
              onClick={() => searchOpen ? closeSearch(true) : setSearchOpen(true)}
              className="cursor-pointer text-[#0a0a0a] hover:text-[#ff5a1f] transition-colors"
            >
              {searchOpen ? <X size={20} strokeWidth={1.75} /> : <Search size={20} strokeWidth={1.75} />}
            </button>

            {/* Profile dropdown */}
            <div className="group relative">
              <button
                aria-label="Account"
                aria-haspopup="menu"
                className="flex cursor-pointer items-center text-[#0a0a0a] transition-colors group-hover:text-[#ff5a1f] group-focus-within:text-[#ff5a1f]"
              >
                <User size={20} strokeWidth={1.75} />
              </button>

              <div className="invisible absolute right-[-12px] top-full z-50 translate-y-2 pt-3 opacity-0 transition-all duration-200 ease-out group-hover:visible group-hover:translate-y-0 group-hover:opacity-100 group-focus-within:visible group-focus-within:translate-y-0 group-focus-within:opacity-100">
                <div
                  role="menu"
                  className="relative w-60 rounded-2xl border border-[#ececec] bg-white p-1.5 shadow-[0_16px_40px_-12px_rgba(0,0,0,0.25)]"
                >

                  {/* Arrow */}
                  <span className="absolute -top-[7px] right-[18px] h-3 w-3 rotate-45 border-l border-t border-[#ececec] bg-white" />

                  {logged ? (
                    <>
                      {/* Header */}
                      <div className="flex items-center gap-3 rounded-xl bg-[#fff4ef] px-3 py-3">
                        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#ff5a1f] text-white">
                          <User size={18} strokeWidth={2} />
                        </span>

                        <div className="leading-tight">
                          <p className="text-sm font-semibold text-[#0a0a0a]">
                            Welcome back
                          </p>
                          <p className="mt-0.5 text-xs text-[#6b6b6b]">
                            Manage your account
                          </p>
                        </div>
                      </div>

                      <div className="mt-1.5 space-y-0.5">
                        <Link
                          to="/myprofile"
                          role="menuitem"
                          onClick={closeMenu}
                          className="group/item flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-[#2a2a2a] transition-colors hover:bg-[#fff4ef] hover:text-[#ff5a1f]"
                        >
                          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#f4f4f4] text-[#4a4a4a] transition-colors group-hover/item:bg-white group-hover/item:text-[#ff5a1f]">
                            <User size={16} strokeWidth={1.75} />
                          </span>

                          <span className="flex-1">My Profile</span>

                          <ChevronRight
                            size={16}
                            strokeWidth={1.75}
                            className="-translate-x-1 text-[#ff5a1f] opacity-0 transition-all group-hover/item:translate-x-0 group-hover/item:opacity-100"
                          />
                        </Link>

                        <Link
                          to="/users/orders"
                          role="menuitem"
                          onClick={closeMenu}
                          className="group/item flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-[#2a2a2a] transition-colors hover:bg-[#fff4ef] hover:text-[#ff5a1f]"
                        >
                          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#f4f4f4] text-[#4a4a4a] transition-colors group-hover/item:bg-white group-hover/item:text-[#ff5a1f]">
                            <Package size={16} strokeWidth={1.75} />
                          </span>

                          <span className="flex-1">My Orders</span>

                          <ChevronRight
                            size={16}
                            strokeWidth={1.75}
                            className="-translate-x-1 text-[#ff5a1f] opacity-0 transition-all group-hover/item:translate-x-0 group-hover/item:opacity-100"
                          />
                        </Link>

                        <div className="mx-3 my-1 h-px bg-[#f0f0f0]" />

                        <button
                          role="menuitem"
                          onClick={handleLogout}
                          className="group/item flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-[#2a2a2a] transition-colors hover:bg-red-50 hover:text-red-600"
                        >
                          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#f4f4f4] text-[#4a4a4a] transition-colors group-hover/item:bg-white group-hover/item:text-red-600">
                            <LogOut size={16} strokeWidth={1.75} />
                          </span>

                          <span className="flex-1">Logout</span>
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      {/* Guest Header */}
                      <div className="px-3 pb-2 pt-3">
                        <p className="text-sm font-semibold text-[#0a0a0a]">
                          Hello, Guest
                        </p>

                        <p className="mt-0.5 text-xs text-[#6b6b6b]">
                          Sign in to access your account
                        </p>
                      </div>

                      <Link
                        to="/auth/login"
                        role="menuitem"
                        className="m-1 flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#0a0a0a] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#ff5a1f]"
                      >
                        <LogIn size={16} strokeWidth={2} />
                        Login
                      </Link>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Cart button */}
            <Link
              to="/users/cart"
              aria-label="Shopping Cart"
              className="group relative flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border border-gray-200 bg-white text-[#0a0a0a] transition-all duration-200 hover:border-[#ff5a1f] hover:bg-[#fff4ef] hover:text-[#ff5a1f]"
            >
              <ShoppingBag size={20} strokeWidth={1.75} />

              <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#ff5a1f] px-1 text-[10px] font-bold text-white ring-2 ring-white">
                {cartCount > 99 ? "99+" : cartCount}
              </span>
            </Link>

          </div>
        </div>
        <nav ref={mobilePanel} id={mobileId} aria-label="Mobile navigation" hidden={!mobileOpen}
          className="absolute inset-x-0 top-full z-50 max-h-[70dvh] overflow-y-auto border-b border-slate-200 bg-white px-3 py-2 text-sm shadow-lg md:hidden">
          {mobileOpen && (
            <>
              <Link to="/" className="block rounded-lg px-3 py-2.5 hover:bg-orange-50" onClick={() => closeMobile(true)}>Home</Link>
              <Link to="/products" className="block rounded-lg px-3 py-2.5 hover:bg-orange-50" onClick={() => closeMobile(true)}>Shop</Link>
              <NavbarCategories mobile onSelect={() => closeMobile(true)} />
              <Link to="/about" className="block rounded-lg px-3 py-2.5 hover:bg-orange-50" onClick={() => closeMobile(true)}>About</Link>
              <Link to="/contact" className="block rounded-lg px-3 py-2.5 hover:bg-orange-50" onClick={() => closeMobile(true)}>Contact</Link>
            </>
          )}
        </nav>
      </div>
    </div>
  )
}

export default Navbar
