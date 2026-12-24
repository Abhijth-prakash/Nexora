
import { useMobile } from "../../utils/useMobile";
import { ArrowLeft, BadgeCheck, ChevronRight, Heart, KeyRound, LogOut, MapPin, Package, PackageX, RotateCcw, UserRound, Wallet } from "lucide-react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { useAppDispatch, useAppSelector } from "../../redux/hooks";
import { toast } from "react-toastify";
import { logout } from "../../redux/features/userSlice";

export const getInitials = (name?: string) => {
  if (!name) return "?";

  const parts = name.trim().split(/\s+/);

  const initials =
    parts.length > 1
      ? `${parts[0][0]}${parts[parts.length - 1][0]}`
      : parts[0].slice(0, 2);

  return initials.toUpperCase();
};

const menuLink = ({ isActive }: { isActive: boolean }) =>
  `group flex [a+&]:mt-1 items-center gap-3 rounded-xl px-3 py-3 text-sm transition ${
    isActive
      ? "bg-[#fff1eb] font-semibold text-[#ff5a1f] hover:bg-[#ffe5d9]"
      : "text-gray-500 hover:bg-gray-50 hover:text-gray-900"
  }`;

const menuIcon = "flex h-9 w-9 items-center justify-center rounded-lg bg-gray-100 group-aria-[current=page]:bg-[#ff5a1f] group-aria-[current=page]:text-white";

const shoppingLinks = [
  { label: "My Orders", to: "/users/orders", icon: Package },
  { label: "My Wishlist", to: "/users/wishlist", icon: Heart },
  { label: "My Wallet", to: "/users/Wallet", icon: Wallet },
  { label: "Returns", to: "/users/orders/returns", icon: RotateCcw },
  { label: "Cancellations", to: "/users/orders/cancelled", icon: PackageX },
];

const accountLinks = [
  { label: "Manage Account", to: "/profile/editProfile", icon: UserRound },
  { label: "Address Book", to: "/profile/address", icon: MapPin },
];
const passwordLink = { label: "Change Password", to: "/profile/changePassword", icon: KeyRound };

type Verification = { onVerify: () => void; disabled: boolean };

const ProfileSidebar = ({ verification }: { verification?: Verification }) => {
  const mobile = useMobile();
  const dispatch = useAppDispatch();
  const navigate = useNavigate();

  const { user, google, error } = useAppSelector((state) => state.userData);

  const logoutHandle = async () => {
    try {
      await dispatch(logout()).unwrap();
    } catch {
      toast.error("Signed out on this device. The server could not confirm logout.");
    } finally {
      navigate("/auth/login", { replace: true });
    }
  };

  if (mobile && !verification) {
    return <Link to="/myprofile" className="flex h-11 items-center gap-2 text-sm font-semibold text-gray-700">
      <ArrowLeft size={18} aria-hidden /> My Profile
    </Link>;
  }

  if (mobile && verification) {
    const settings = !google && user?.verified ? [...accountLinks, passwordLink] : accountLinks;
    return <main className="min-w-0 space-y-4">
      <header className="flex items-center gap-3 rounded-2xl border border-orange-100 bg-gradient-to-br from-white to-[#fff1eb] p-4">
        <div className="grid size-14 shrink-0 place-items-center rounded-full bg-[#ff5a1f] text-lg font-bold text-white">
          {getInitials(user?.name)}
        </div>
        <div className="min-w-0 [overflow-wrap:anywhere]">
          <h1 className="text-lg font-bold tracking-tight">{user?.name || "My Profile"}</h1>
          <p className="text-sm text-gray-600">{user?.email}</p>
          {user?.verified && <p className="mt-1 flex items-center gap-1 text-xs font-medium text-emerald-700">
            <BadgeCheck aria-hidden size={15} /> Verified account
          </p>}
        </div>
      </header>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {!user?.verified && <button type="button" disabled={verification.disabled} onClick={verification.onVerify}
        className="min-h-11 w-full rounded-xl bg-orange-100 text-sm font-semibold text-orange-900 disabled:opacity-60">
        Verify your account
      </button>}
      {[shoppingLinks, settings].map((links, index) => (
        <nav key={links[0].to} aria-label={index ? "Account settings" : "Shopping"}
          className="divide-y divide-gray-100 overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
          {links.map(({ label, to, icon: Icon }) => (
            <Link key={to} to={to} className="flex min-h-14 items-center gap-3 px-4 text-sm font-semibold text-gray-800 active:bg-orange-50">
              <span className="grid size-8 place-items-center rounded-xl bg-[#fff1eb] text-[#df4510]"><Icon aria-hidden size={18} /></span>
              {label}
              <ChevronRight aria-hidden size={17} className="ml-auto text-gray-400" />
            </Link>
          ))}
        </nav>
      ))}
      <button type="button" onClick={logoutHandle} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white text-sm font-semibold text-red-700">
        <LogOut aria-hidden size={17} /> Logout
      </button>
    </main>;
  }

  return (
    <aside className="flex h-full min-h-[calc(100vh-105px)] flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm lg:sticky lg:top-5">

      {/* USER */}
      <div className="border-b border-gray-100 px-6 py-6">
        <div className="flex items-center gap-4">
          <div className="relative flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-[#ff5a1f] text-lg font-bold text-white shadow-sm">
            {getInitials(user?.name)}

            {user?.verified && (
              <div className="absolute -bottom-0.5 -right-0.5 flex h-5 w-5 items-center justify-center rounded-full border-2 border-white bg-green-500">
                <svg
                  className="h-3 w-3 text-white"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth="3"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M5 12l4 4L19 6"
                  />
                </svg>
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <p className="truncate text-base font-semibold text-gray-900">
                {user?.name || "My Account"}
              </p>
            </div>

            {!user?.verified && (
              <Link
                to="/veirification"
                className="mt-1.5 inline-flex items-center gap-1.5 rounded-full bg-orange-50 px-2.5 py-1 text-[11px] font-semibold text-[#ff5a1f] transition hover:bg-orange-100"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-[#ff5a1f]" />
                Verification required
              </Link>
            )}

            {user?.verified && (
              <div className="mt-1.5 inline-flex items-center gap-1.5 rounded-full bg-green-50 px-2.5 py-1 text-[11px] font-semibold text-green-600">
                <span className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-green-500 text-white">
                  <svg
                    className="h-2.5 w-2.5"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth="3"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M5 12l4 4L19 6"
                    />
                  </svg>
                </span>
                Verified account
              </div>
            )}

            <p className="mt-1 truncate text-xs text-gray-400">
              {user?.email || "Manage your account"}
            </p>
          </div>
        </div>
      </div>

      {/* NAVIGATION */}
      <div className="flex-1 p-5">

        {/* MANAGE ACCOUNT */}
        <div className="mb-7">
          <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.15em] text-gray-400">
            Manage Account
          </p>

          {/* Profile */}
          <NavLink end
            to="/myprofile"
            className={menuLink}
          >
            <div className={menuIcon}>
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
                  d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.5 20.25a8.25 8.25 0 0115 0"
                />
              </svg>
            </div>

            <span>My Profile</span>
          </NavLink>

          {/* Address */}
          <NavLink end
            to="/profile/address"
            aria-disabled={!user?.verified}
            tabIndex={user?.verified ? undefined : -1}
            title={
              user?.verified
                ? undefined
                : "Verify your account to manage addresses"
            }
            onClick={(e) => {
              if (!user?.verified) e.preventDefault();
            }}
            className={state => user?.verified
              ? menuLink(state)
              : "mt-1 flex cursor-not-allowed items-center gap-3 rounded-xl px-3 py-3 text-sm text-gray-400 opacity-50"
            }
          >
            <div className={menuIcon}>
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
                  d="M12 21s7-5.25 7-11a7 7 0 10-14 0c0 5.75 7 11 7 11z"
                />
                <circle cx="12" cy="10" r="2.2" />
              </svg>
            </div>

            <span>Address Book</span>
          </NavLink>

          {/* Wallet */}
          <NavLink end
            to="/users/Wallet"
            className={menuLink}
          >
            <div className={menuIcon}>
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
                  d="M3 7.5A2.5 2.5 0 015.5 5h13A2.5 2.5 0 0121 7.5v9a2.5 2.5 0 01-2.5 2.5h-13A2.5 2.5 0 013 16.5v-9z"
                />
                <path strokeLinecap="round" d="M16 13h2" />
              </svg>
            </div>

            <span>My Wallet</span>
          </NavLink>
        </div>

        {/* ORDERS */}
        <div className="mb-7">
          <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.15em] text-gray-400">
            Orders
          </p>

          {/* All Orders */}
          <NavLink end
            to="/users/orders"
            className={menuLink}
          >
            <div className={menuIcon}>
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
                  d="M6 3h12l1 4H5l1-4zM5 7h14v13H5V7z"
                />
                <path strokeLinecap="round" d="M9 11h6M9 15h4" />
              </svg>
            </div>

            <span>All Orders</span>
          </NavLink>

          {/* My Returns */}
       <NavLink end
  to="/users/orders/returns"
  className={menuLink}
>
  <div className={menuIcon}>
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
        d="M9 7H5m0 0l3-3M5 7a7 7 0 111.5 7.5"
      />
    </svg>
  </div>

  <span>My Returns</span>
</NavLink>

          {/* Cancellations */}
        
<NavLink end
  to="/users/orders/cancelled"
  className={menuLink}
>
  <div className={menuIcon}>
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
        d="M6 6l12 12M18 6L6 18"
      />
    </svg>
  </div>

  <span>Cancellations</span>
</NavLink>
        </div>

        {/* SETTINGS */}
        <div>
          <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.15em] text-gray-400">
            Settings
          </p>

          <NavLink end to="/users/wishlist" className={menuLink}>
            <div className={menuIcon}>
              <Heart size={20} strokeWidth={1.8} aria-hidden="true" />
            </div>
            <span>Wishlist</span>
          </NavLink>

          {/* Logout */}
          <button
            type="button"
            onClick={logoutHandle}
            className="mt-1 flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm text-gray-500 transition hover:bg-red-50 hover:text-red-500"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gray-100">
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
                  d="M10 17l5-5-5-5M15 12H3"
                />
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M21 19V5a2 2 0 00-2-2h-6"
                />
              </svg>
            </div>

            <span>Logout</span>
          </button>
        </div>
      </div>
    </aside>
  );
};

export default ProfileSidebar;
