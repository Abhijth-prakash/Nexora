import NexoraLogo from "./NexoraLogo"
import { catalogId } from "../utils/catalogFilters";
import { itemQuantity } from "../utils/itemQuantity";

import {
  Search,
  X,
  User,
  ShoppingBag,
  Heart,
  LogOut,
  LogIn,
  ChevronRight,
  Package,
  Menu,
} from "lucide-react"
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom"
import { useAppDispatch, useAppSelector } from "../redux/hooks"
import { useEffect, useId, useRef, useState } from "react"
import CatalogAutocomplete from "./CatalogAutocomplete"
import NavbarCategories from "./NavbarCategories"
import { getCart } from "../redux/features/cartSlice"
import { toast } from "react-toastify"
import { logout } from "../redux/features/userSlice"

const navClass = ({ isActive }: { isActive: boolean }) =>
  `border-b-2 pb-1 transition-colors hover:text-[#0a0a0a] ${isActive
    ? "border-[#0a0a0a] font-semibold text-[#0a0a0a]"
    : "border-transparent text-[#4a4a4a]"}`
const mobileNav = "flex min-h-11 items-center rounded-lg px-3 py-2.5 hover:bg-orange-50 aria-[current=page]:bg-orange-50 aria-[current=page]:font-semibold"

const Navbar = () => {
  const dispatch = useAppDispatch()

  const { guestItems, cartItems } = useAppSelector(
    state => state.cartData
  )

  const { logged } = useAppSelector(state => state.userData)

  const navigate = useNavigate()
  const location = useLocation()
  const shopActive = /^\/product\//i.test(location.pathname) ||
    (/^\/products\/?$/i.test(location.pathname) &&
      !catalogId(new URLSearchParams(location.search).get("category")))
  const [accountOpen, setAccountOpen] = useState(false)
  const accountRoot = useRef<HTMLDivElement>(null)
  const accountTrigger = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    setMobileOpen(false)
    setSearchOpen(false)
    setAccountOpen(false)
  }, [location.key])

  useEffect(() => {
    if (!accountOpen) return
    const outside = (event: PointerEvent) => {
      if (!accountRoot.current?.contains(event.target as Node)) setAccountOpen(false)
    }
    document.addEventListener("pointerdown", outside)
    return () => document.removeEventListener("pointerdown", outside)
  }, [accountOpen])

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
    setAccountOpen(false)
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
      {/* Header */}
      <div className="relative bg-white border-b border-[#ececec]" onKeyDown={event => {
        if (event.key === "Escape" && mobileOpen && !event.defaultPrevented) {
          event.preventDefault()
          closeMobile(true)
        }
      }}>
        <div
          data-catalog-navbar
          className={`mx-auto grid max-w-7xl grid-cols-[minmax(0,1fr)_auto] items-center px-3 py-2 min-[360px]:px-4 md:px-6 md:py-4 md:grid-cols-[auto_1fr_1fr_auto] md:gap-x-3.5 motion-safe:lg:transition-[grid-template-columns] motion-safe:lg:duration-[180ms] motion-safe:lg:ease-out ${
            searchOpen
              ? "lg:grid-cols-[minmax(8rem,1fr)_auto_clamp(12rem,calc(40vw_-_12rem),22rem)_auto_minmax(8rem,1fr)]"
              : "lg:grid-cols-[minmax(8rem,1fr)_auto_0rem_auto_minmax(8rem,1fr)]"
          }`}
        >

          {/* Logo */}
          <span data-catalog-logo className="col-start-1 row-start-1 min-w-0 max-md:pr-1 text-2xl font-bold text-[#0a0a0a]">
            <NexoraLogo className="h-auto max-h-6 md:h-7 md:max-h-none" />
          </span>

          {/* Nav links */}
          <nav className="contents text-sm" aria-label="Main navigation">
            <div data-catalog-links="left" className="col-start-2 row-start-1 hidden items-center gap-7 whitespace-nowrap md:flex md:justify-self-end">
              <NavLink end to="/" className={navClass}>Home</NavLink>
              <Link to="/products" aria-current={shopActive ? "page" : undefined} className={navClass({ isActive: shopActive })}>Shop</Link>

            </div>
            <div id={searchId} role="search" aria-label="Catalog" hidden={!searchOpen}
              className="col-span-full row-start-2 min-w-0 pt-2 max-lg:[&_input]:text-base max-lg:[&_form_button]:size-11 lg:col-span-1 lg:col-start-3 lg:row-start-1 lg:pt-0"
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

              <NavLink to="/about" className={navClass}>About</NavLink>
              <NavLink to="/contact" className={navClass}>Contact</NavLink>

            </div>
          </nav>

          {/* Icons */}
          <div data-catalog-actions className="col-start-2 row-start-1 flex items-center justify-self-end max-md:gap-1 lg:gap-4 md:col-start-4 lg:col-start-5">

            <button ref={mobileButton} type="button" aria-label={mobileOpen ? "Close navigation" : "Open navigation"}
              aria-expanded={mobileOpen} aria-controls={mobileId}
              onClick={() => { closeSearch(); setMobileOpen(open => !open) }}
              className="hidden size-11 cursor-pointer items-center justify-center text-[#0a0a0a] hover:text-[#ff5a1f] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ff5a1f]">
              {mobileOpen ? <X size={20} /> : <Menu size={20} />}
            </button>

            <button
              ref={searchButton}
              type="button"
              aria-label={searchOpen ? "Close search" : "Search"}
              aria-expanded={searchOpen}
              aria-controls={searchId}
              onClick={() => searchOpen ? closeSearch(true) : setSearchOpen(true)}
              className="max-lg:grid max-lg:size-11 max-lg:place-items-center cursor-pointer text-[#0a0a0a] hover:text-[#ff5a1f] transition-colors"
            >
              {searchOpen ? <X size={20} strokeWidth={1.75} /> : <Search size={20} strokeWidth={1.75} />}
            </button>

            {/* Profile dropdown */}
            <div ref={accountRoot} className="relative" onBlur={event => {
              if (!event.currentTarget.contains(event.relatedTarget)) closeMenu()
            }} onKeyDown={event => {
              if (event.key === "Escape" && accountOpen) {
                event.preventDefault()
                closeMenu()
                accountTrigger.current?.focus()
              }
            }}>
              <button ref={accountTrigger} type="button"
                aria-label="Account"
                aria-expanded={accountOpen}
                onClick={() => {
                  if (window.innerWidth < 1024) closeSearch()
                  setAccountOpen(open => !open)
                }}
                className="flex max-lg:size-11 justify-center cursor-pointer items-center text-[#0a0a0a] transition-colors group-hover:text-[#ff5a1f] group-focus-within:text-[#ff5a1f]"
              >
                <User size={20} strokeWidth={1.75} />
              </button>

              <div hidden={!accountOpen} className="absolute right-[-12px] top-full z-50 pt-3">
                <div
                  aria-label="Account links"
                  className="relative w-60 max-lg:max-h-[calc(100dvh-7rem)] max-lg:overflow-y-auto max-lg:overscroll-contain rounded-2xl border border-[#ececec] bg-white p-1.5 shadow-[0_16px_40px_-12px_rgba(0,0,0,0.25)]"
                >

                  {/* Arrow */}
                  <span className="absolute -top-[7px] right-[28px] md:right-[18px] h-3 w-3 rotate-45 border-l border-t border-[#ececec] bg-white" />

                  {logged ? (
                    <>
                      {/* Header */}
                      <div className="flex items-center gap-3 rounded-xl bg-[#fff4ef] px-3 py-3">
                        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#ff5a1f] text-white">
                          <User size={18} strokeWidth={2} />
                        </span>

                        <div className="min-w-0 break-words leading-tight">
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

            <Link to="/users/wishlist" aria-label="Wishlist" className="max-md:hidden md:max-lg:grid max-lg:size-11 max-lg:place-items-center rounded-full p-1 hover:text-red-500">
              <Heart size={20} strokeWidth={1.75} />
            </Link>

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
          className="absolute inset-x-0 top-full z-50 max-h-[calc(100dvh-5.5rem)] overflow-y-auto overscroll-contain border-b border-slate-200 bg-white px-1 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] text-sm shadow-lg md:hidden">
          {mobileOpen && (
            <>
              <NavLink end to="/" className={mobileNav} onClick={() => closeMobile(true)}>Home</NavLink>
              <Link to="/products" aria-current={shopActive ? "page" : undefined} className={mobileNav} onClick={() => closeMobile(true)}>Shop</Link>
              <NavbarCategories mobile onSelect={() => closeMobile(true)} />
              <NavLink to="/about" className={mobileNav} onClick={() => closeMobile(true)}>About</NavLink>
              <NavLink to="/contact" className={mobileNav} onClick={() => closeMobile(true)}>Contact</NavLink>
            </>
          )}
        </nav>
      </div>
    </div>
  )
}

export default Navbar
