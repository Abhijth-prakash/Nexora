import { useEffect } from "react"
import { Navigate, Outlet, useLocation } from "react-router-dom"
import { adminSessionEvent, checkAdminSession, clearAdminSession } from "../redux/features/adminSlice"
import { useAppDispatch, useAppSelector } from "../redux/hooks"
import ClientApi from "../utils/api"

const ProtectedRoute = () => {
  const dispatch = useAppDispatch()
  const { key } = useLocation()
  const { Authenticated, sessionEnded, verifiedKey, expiresAt } = useAppSelector(state => state.AdminData)

  useEffect(() => {
    if (sessionEnded) return
    const request = dispatch(checkAdminSession(key))
    return () => request.abort()
  }, [dispatch, key, sessionEnded])

  useEffect(() => {
    let active = true
    const expire = () => {
      if (active) dispatch(clearAdminSession())
    }
    const interceptor = ClientApi.interceptors.response.use(undefined, error => {
      if (error.response?.status === 401 || error.response?.status === 403) expire()
      return Promise.reject(error)
    })
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) expire()
    }
    const sessionChanged = (event: StorageEvent) => {
      if (event.key === adminSessionEvent) expire()
    }
    window.addEventListener("storage", sessionChanged)
    window.addEventListener("pageshow", restore)
    return () => {
      active = false
      window.removeEventListener("storage", sessionChanged)
      ClientApi.interceptors.response.eject(interceptor)
      window.removeEventListener("pageshow", restore)
    }
  }, [dispatch])

  useEffect(() => {
    if (!expiresAt) return
    const timer = window.setTimeout(() => dispatch(clearAdminSession()), expiresAt - Date.now())
    return () => window.clearTimeout(timer)
  }, [dispatch, expiresAt])

  if (sessionEnded) return <Navigate to="/" replace />
  if (!Authenticated || verifiedKey !== key) return <p role="status">Checking admin session…</p>
  return <Outlet />
}

export default ProtectedRoute
