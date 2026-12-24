import { ProfileSkeleton } from "../loading/skeleton/ProfileSkeleton";
import { Navigate, Outlet, useLocation, useSearchParams } from "react-router-dom";
import { useAppSelector } from "../redux/hooks";

export const ProtectedRoutes = () => {
  const { state } = useLocation();
  const { logged } = useAppSelector(
    (state) => state.userData
  );

  if (logged) {
    return <Navigate to={state?.afterLogin === "/users/orders" ? "/users/orders" : "/"} replace />;
  }

  return <Outlet />;
};




export const PaymentRoutes = () => {
  const { orderId, orderDetails } = useAppSelector(state => state.orderData);
  const [params] = useSearchParams();
  const { pathname } = useLocation();
  const confirming = ["/users/payment/success", "/users/payment/sucess"].includes(pathname.toLowerCase().replace(/\/$/, ""));
  const allowed = confirming ? Boolean(orderDetails) : Boolean(orderId || params.get("orderId"));
  return allowed ? <Outlet /> : <Navigate to="/" replace />;
};

export const CustomerRoutes = () => {
  const { pathname } = useLocation();
  const { logged, isStale, loggingOut, sessionVersion } = useAppSelector(state => state.userData);
  if (loggingOut || (!logged && isStale)) {
    const path = pathname.toLowerCase().replace(/\/+$/, "");
    if (/^\/(myprofile|profile\/|users\/(wallet|wishlist|orders))/.test(path)) {
      return <ProfileSkeleton path={path} />;
    }
    return <p role="status">Checking your session…</p>;
  }
  if (!logged) return <Navigate to="/auth/login" state={pathname === "/users/orders" ? { afterLogin: pathname } : undefined} replace />;
  return <Outlet key={sessionVersion} />;
};
