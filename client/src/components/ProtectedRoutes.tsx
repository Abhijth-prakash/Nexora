import { Navigate, Outlet } from "react-router-dom";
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




export const PaymentRoutes = ()=>{
  const {orderId}= useAppSelector(state=> state.orderData)


  if(!orderId){
    return <Navigate to="/" replace />;
  }
  return <Outlet />;
}



export const CustomerRoutes = () => {
  const { logged, isStale, loggingOut, sessionVersion } = useAppSelector(state => state.userData);
  if (loggingOut || (!logged && isStale)) return <p role="status">Checking your session…</p>;
  if (!logged) return <Navigate to="/auth/login" replace />;
  return <Outlet key={sessionVersion} />;
};
