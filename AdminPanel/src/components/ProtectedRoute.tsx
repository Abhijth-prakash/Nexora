import { useEffect, useId } from "react"
import { Navigate, Outlet } from "react-router-dom"
import { adminSessionEvent, checkAdminSession, clearAdminSession } from "../redux/features/adminSlice"
import { useAppDispatch, useAppSelector } from "../redux/hooks"
import { Skeleton } from "../loading/skeleton"
import ClientApi from "../utils/api"

const ProtectedRoute = () => {
  const dispatch = useAppDispatch()
  // Verify each entry into the protected route tree, including a fresh mount
  // with an existing Redux store. Child routes share this guard instance.
  const guardId = useId()
  const { Authenticated, sessionEnded, verifiedGuardId, expiresAt } = useAppSelector(state => state.AdminData)

  useEffect(() => {
    if (sessionEnded) return
    const request = dispatch(checkAdminSession(guardId))
    return () => request.abort()
  }, [dispatch, guardId, sessionEnded])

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
  if (!Authenticated || verifiedGuardId !== guardId || !expiresAt || expiresAt <= Date.now()) {
    return (
      <div role="status" aria-label="Checking admin session" className="flex min-h-screen gap-8 p-6">
        <Skeleton className="hidden w-56 lg:block" />
        <div className="flex-1 space-y-6">
          <Skeleton className="h-9 w-48" />
          <Skeleton className="h-32" />
        </div>
      </div>
    )
  }
  return <Outlet />
}

export default ProtectedRoute
