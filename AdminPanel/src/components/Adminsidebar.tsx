import { useEffect, useRef, useState } from "react"
import { Image, Menu, MessageSquare, X } from "lucide-react"
import { NavLink, useLocation, useMatch, useNavigate } from "react-router-dom"
import { useAppDispatch } from "../redux/hooks"
import { toast } from "react-toastify"
import { Logout } from "../redux/features/adminSlice"

const navClass = ({ isActive }: { isActive: boolean }) =>
  `group mt-1 flex items-center gap-3 rounded-xl px-3 py-3 text-sm transition ${
    isActive
      ? "bg-[#fff1eb] font-semibold text-[#ff5a1f]"
      : "text-gray-500 hover:bg-gray-50 hover:text-gray-900"
  }`

const AdminSidebar = () => {
  const dispatch = useAppDispatch()
  const navigate = useNavigate()

  const drawer = useRef<HTMLDialogElement>(null)
  const { key } = useLocation()
  const inReturns = useMatch("/admin/orders/returns/*")
  useEffect(() => {
    drawer.current?.close()
  }, [key])

  const [compact, setCompact] = useState(() => window.matchMedia?.("(width < 64rem)").matches ?? false)
  useEffect(() => {
    const media = window.matchMedia?.("(width < 64rem)")
    const resize = () => setCompact(media.matches)
    media?.addEventListener("change", resize)
    return () => media?.removeEventListener("change", resize)
  }, [])

  const handleLogout = async () => {
    try {
      await dispatch(Logout()).unwrap()
      navigate("/", { replace: true })
    } catch (error) {
      toast.error(typeof error === "string" ? error : "Could not sign out.")
    }
  }

  const sidebar = (
    <aside className="sticky top-0 flex h-dvh w-64 shrink-0 flex-col overflow-hidden border-r border-gray-200 bg-white shadow-sm">
      {compact && (
        <button type="button" onClick={() => drawer.current?.close()} aria-label="Close navigation"
          className="absolute right-1 top-1 p-2 text-gray-700"><X size={18} /></button>
      )}
      {/* ADMIN PROFILE */}
      <div className="shrink-0 border-b border-gray-100 px-6 py-6">
        <div className="flex items-center gap-4">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-[#ff5a1f] text-lg font-bold text-white shadow-sm">
            AD
          </div>

          <div className="min-w-0">
            <p className="truncate text-base font-semibold text-gray-900">
              Admin
            </p>

            <div className="mt-1.5 inline-flex items-center gap-1.5 rounded-full bg-green-50 px-2.5 py-1 text-[11px] font-semibold text-green-600">
              <span className="h-1.5 w-1.5 rounded-full bg-green-500" />
              Administrator
            </div>
          </div>
        </div>
      </div>

      {/* NAVIGATION */}
      <div className="min-h-0 flex-1 overflow-y-auto p-5">
        {/* OVERVIEW */}
        <div className="mb-7">
          <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.15em] text-gray-400">
            Overview
          </p>

          {/* DASHBOARD */}
          <NavLink
            to="/dashboard"
            end
            className={navClass}
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gray-100 group-aria-[current=page]:bg-[#ff5a1f] group-aria-[current=page]:text-white">
              <svg
                className="h-5 w-5"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth="1.8"
              >
                <rect x="3" y="3" width="7" height="7" rx="1" />
                <rect x="14" y="3" width="7" height="7" rx="1" />
                <rect x="3" y="14" width="7" height="7" rx="1" />
                <rect x="14" y="14" width="7" height="7" rx="1" />
              </svg>
            </div>

            <span>Dashboard</span>
          </NavLink>
        </div>

        {/* MANAGEMENT */}
        <div className="mb-7">
          <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.15em] text-gray-400">
            Management
          </p>

          <NavLink to="/admin/banners" end className={navClass}>
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gray-100 group-aria-[current=page]:bg-[#ff5a1f] group-aria-[current=page]:text-white">
              <Image className="h-5 w-5" aria-hidden="true" />
            </div>
            <span>Banner Management</span>
          </NavLink>

          <NavLink to="/admin/concerns" className={navClass}>
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gray-100 group-aria-[current=page]:bg-[#ff5a1f] group-aria-[current=page]:text-white">
              <MessageSquare aria-hidden="true" className="size-5" />
            </div>
            <span>Customer Concerns</span>
          </NavLink>

          {/* USERS */}
          <NavLink
            to="/admin/users/view"
            end
            className={navClass}
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gray-100 group-aria-[current=page]:bg-[#ff5a1f] group-aria-[current=page]:text-white">
              <svg
                className="h-5 w-5"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth="1.8"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2"
                />
                <circle cx="9" cy="7" r="4" />
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M22 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75"
                />
              </svg>
            </div>

            <span>Users</span>
          </NavLink>

          {/* PRODUCTS */}
          <NavLink
            to="/admin/products"
            className={navClass}
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gray-100 group-aria-[current=page]:bg-[#ff5a1f] group-aria-[current=page]:text-white">
              <svg
                className="h-5 w-5"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth="1.8"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M21 8l-9-5-9 5 9 5 9-5z"
                />
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M3 8v9l9 5 9-5V8"
                />
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 13v9"
                />
              </svg>
            </div>

            <span>Products</span>
          </NavLink>

          {/* ORDERS */}
          <NavLink
            to="/admin/orders"
            end={Boolean(inReturns)}
            className={navClass}
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gray-100 group-aria-[current=page]:bg-[#ff5a1f] group-aria-[current=page]:text-white">
              <svg
                className="h-5 w-5"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth="1.8"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M6 2L3 6v14a2 2 0 002 2h14a2 2 0 002-2V6l-3-4H6z"
                />
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M3 6h18"
                />
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M16 10a4 4 0 01-8 0"
                />
              </svg>
            </div>

            <span>Orders</span>
          </NavLink>

          {/* RETURNS */}
          <NavLink
            to="/admin/orders/returns"
            className={navClass}
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gray-100 group-aria-[current=page]:bg-[#ff5a1f] group-aria-[current=page]:text-white">
              <svg
                className="h-5 w-5"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth="1.8"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M3 12a9 9 0 109-9 9.75 9.75 0 00-6.74 2.74L3 8"
                />
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M3 3v5h5"
                />
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 7v5l3 2"
                />
              </svg>
            </div>

            <span>Returns</span>
          </NavLink>

          {/* COUPONS */}
          <NavLink
            to="/admin/coupon"
            className={navClass}
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gray-100 group-aria-[current=page]:bg-[#ff5a1f] group-aria-[current=page]:text-white">
              <svg
                className="h-5 w-5"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth="1.8"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M3 8a2 2 0 002-2h14a2 2 0 002 2v2a2 2 0 000 4v2a2 2 0 00-2 2H5a2 2 0 00-2-2v-2a2 2 0 000-4V8z"
                />
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeDasharray="2 2"
                  d="M13 7v10"
                />
              </svg>
            </div>

            <span>Coupon</span>
          </NavLink>

          {/* CATEGORIES */}
          <NavLink
            to="/admin/category"
            className={navClass}
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gray-100 group-aria-[current=page]:bg-[#ff5a1f] group-aria-[current=page]:text-white">
              <svg
                className="h-5 w-5"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth="1.8"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M4 5a2 2 0 012-2h4l2 3h6a2 2 0 012 2v11a2 2 0 01-2 2H6a2 2 0 01-2-2V5z"
                />
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M8 10h8M8 14h5"
                />
              </svg>
            </div>

            <span>Categories</span>
          </NavLink>

          {/* SALES REPORT */}
          <NavLink
            to="/admin/sales"
            end
            className={navClass}
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gray-100 group-aria-[current=page]:bg-[#ff5a1f] group-aria-[current=page]:text-white">
              <svg
                className="h-5 w-5"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth="1.8"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M3 3v18h18"
                />
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M7 15l4-4 3 3 5-6"
                />
              </svg>
            </div>

            <span>Sales Report</span>
          </NavLink>
        </div>

        {/* SETTINGS */}
        <div>
          <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.15em] text-gray-400">
            Settings
          </p>

          <button
            type="button"
            className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm text-gray-500 transition hover:bg-gray-50 hover:text-gray-900"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gray-100">
              <svg
                className="h-5 w-5"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth="1.8"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 15.5a3.5 3.5 0 100-7 3.5 3.5 0 000 7z"
                />
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M19.4 15a1.7 1.7 0 00.34 1.88l.06.06-1.8 1.8-.06-.06a1.7 1.7 0 00-1.88-.34 1.7 1.7 0 00-1.03 1.56V20h-2.54v-.1a1.7 1.7 0 00-1.03-1.56 1.7 1.7 0 00-1.88.34l-.06.06-1.8-1.8.06-.06A1.7 1.7 0 009.4 15a1.7 1.7 0 00-1.56-1.03H7v-2.54h.84A1.7 1.7 0 009.4 10a1.7 1.7 0 00-.34-1.88L9 8.06l1.8-1.8.06.06a1.7 1.7 0 001.88.34A1.7 1.7 0 0013.77 5V4h2.54v1a1.7 1.7 0 001.03 1.56 1.7 1.7 0 001.88-.34l.06-.06 1.8 1.8-.06.06A1.7 1.7 0 0020.6 10c.17.62.73 1.03 1.37 1.03H23v2.54h-1.03A1.7 1.7 0 0020.4 15z"
                />
              </svg>
            </div>

            <span>Settings</span>
          </button>
        </div>
      </div>

      {/* SIDEBAR FOOTER */}
      <div className="mt-auto shrink-0 border-t border-gray-100 bg-white p-5">
        <div className="rounded-xl bg-[#fff8f5] p-4">
          <p className="text-xs font-semibold text-gray-900">
            Admin Panel
          </p>

          <p className="mt-1 text-xs leading-5 text-gray-400">
            Manage your store from one place.
          </p>
        </div>

        {/* LOGOUT */}
        <button
          type="button"
          onClick={handleLogout}
          className="mt-3 flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-semibold text-red-500 transition hover:bg-red-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-300"
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-red-50">
            <svg
              className="h-5 w-5"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth="1.8"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4"
              />
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M16 17l5-5-5-5"
              />
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M21 12H9"
              />
            </svg>
          </div>

          <span>Logout</span>
        </button>
      </div>
    </aside>
  )

  if (!compact) return sidebar
  return (
    <>
      <button type="button" aria-label="Open navigation" aria-haspopup="dialog"
        onClick={() => drawer.current?.showModal()}
        className="absolute left-2 top-2 z-30 rounded-lg border border-gray-200 bg-white p-2 text-gray-800 shadow-sm">
        <Menu size={22} />
      </button>
      <dialog ref={drawer} aria-label="Admin navigation"
        className="m-0 max-h-dvh bg-white p-0 backdrop:bg-black/40">
        {sidebar}
      </dialog>
    </>
  )
}

export default AdminSidebar