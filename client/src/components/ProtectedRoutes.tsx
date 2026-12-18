import { Navigate, Outlet, useLocation, useSearchParams } from "react-router-dom";
import { useAppSelector } from "../redux/hooks";

export const ProtectedRoutes = () => {
  const { logged } = useAppSelector(
    (state) => state.userData
  );

  if (logged) {
    return <Navigate to="/" replace />;
  }

  return <Outlet />;
};




export const PaymentRoutes = () => {
  const { orderId, orderDetails } = useAppSelector(state => state.orderData);
  const [params] = useSearchParams();
  const { pathname } = useLocation();
  const confirming = pathname.toLowerCase().replace(/\/$/, "") === "/users/payment/sucess";
  const allowed = confirming ? Boolean(orderDetails) : Boolean(orderId || params.get("orderId"));
  return allowed ? <Outlet /> : <Navigate to="/" replace />;
};

export const CustomerRoutes = () => {
  const { logged, isStale, loggingOut, sessionVersion } = useAppSelector(state => state.userData);
  if (loggingOut || (!logged && isStale)) return <p role="status">Checking your session…</p>;
  if (!logged) return <Navigate to="/auth/login" replace />;
  return <Outlet key={sessionVersion} />;
};
