import { useEffect, useRef, useState } from "react"
import { Link, Navigate } from "react-router-dom"
import { toast } from "react-toastify"
import AdminSidebar from "../../components/Adminsidebar"
import { clearAdminSession } from "../../redux/features/adminSlice"
import { getBanners, saveBanner, setBannerVisibility } from "../../redux/features/bannerSlice"
import { useAppDispatch, useAppSelector } from "../../redux/hooks"
import type { AdminBanner, AdminBannerQuery } from "../../utils/apiTypes"
import BannerForm from "./BannerForm"

type BannerDialog = { type: "form"; banner: AdminBanner | null } | { type: "visibility"; banner: AdminBanner }

const initialQuery: AdminBannerQuery = { page: 1, search: "", filter: "" }
const buttonClass = "rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50"

const Banners = () => {
  const dispatch = useAppDispatch()
  const { result: listResult, error: listError } = useAppSelector(state => state.banners)
  const [query, setQuery] = useState(initialQuery)
  const [search, setSearch] = useState("")
  const [revision, reload] = useState(0)
  const [allowed, setAllowed] = useState(false)
  const [denied, setDenied] = useState(false)
  const [dialog, setDialog] = useState<BannerDialog | null>(null)
  const [busy, setBusy] = useState(false)
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({})
  const dialogRef = useRef<HTMLDialogElement>(null)
  const submitting = useRef(false)

  useEffect(() => {
    const request = dispatch(getBanners(query))
    void request.then(action => {
      if (getBanners.fulfilled.match(action)) {
        setAllowed(true)
        const lastPage = Math.max(1, action.payload.totalPages)
        if (query.page > lastPage) setQuery(current => ({ ...current, page: lastPage }))
      }
      if (getBanners.rejected.match(action) && action.payload?.unauthorized) {
        dispatch(clearAdminSession())
        setDenied(true)
      }
    })
    return () => request.abort()
  }, [dispatch, query, revision])

  useEffect(() => {
    if (dialog) dialogRef.current?.showModal()
    else dialogRef.current?.close()
  }, [dialog])

  if (denied) return <Navigate to="/" replace />

  const closeDialog = () => {
    if (!submitting.current) setDialog(null)
  }

  const mutate = async (form?: FormData) => {
    if (!dialog || submitting.current) return
    submitting.current = true
    setBusy(true)
    try {
      const action = dialog.type === "form" && form
        ? await dispatch(saveBanner({ form, id: dialog.banner?._id }))
        : dialog.type === "visibility"
          ? await dispatch(setBannerVisibility({ id: dialog.banner._id, isVisible: !dialog.banner.isVisible }))
          : null
      if (!action) return
      if (saveBanner.rejected.match(action) || setBannerVisibility.rejected.match(action)) {
        if (action.payload?.unauthorized) {
          dispatch(clearAdminSession())
          setDenied(true)
        }
        toast.error(action.payload?.message ?? "Could not update banner.")
        return
      }
      toast.success(dialog.type === "visibility"
        ? (dialog.banner.isVisible ? "Banner hidden" : "Banner is now visible")
        : (dialog.banner ? "Banner updated" : "Banner added"))
      setDialog(null)
      reload(value => value + 1)
    } finally {
      submitting.current = false
      setBusy(false)
    }
  }

  const result = allowed ? listResult : null
  const visibilityAction = dialog?.type === "visibility" && dialog.banner.isVisible ? "Hide" : "Show"

  return (
    <div className="flex min-h-screen bg-[#f8f9fc] text-slate-800">
      {allowed && <div className="hidden lg:block"><AdminSidebar /></div>}
      <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-10">
        {allowed && <Link to="/dashboard" className="mb-4 inline-block text-sm underline lg:hidden">Dashboard</Link>}
        <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-bold">Banner Management</h1>
          {allowed && <button onClick={() => setDialog({ type: "form", banner: null })}
            className="rounded-lg bg-[#ff624d] px-4 py-2 text-sm font-semibold text-gray-950">Add banner</button>}
        </header>

        {allowed && <form className="mb-4 flex flex-wrap items-end gap-3" onSubmit={event => {
          event.preventDefault()
          setQuery(current => ({ ...current, page: 1, search: search.trim() }))
        }}>
          <label className="min-w-0 grow text-sm font-semibold sm:grow-0">
            Search by title
            <input type="search" maxLength={120} value={search} onChange={event => setSearch(event.target.value)}
              className="mt-1 block w-full rounded-lg border border-slate-200 bg-white p-2 font-normal" />
          </label>
          <button className={buttonClass}>Search</button>
          <label className="text-sm font-semibold">
            Visibility
            <select value={query.filter} onChange={event => {
              const filter = event.target.value
              if (filter === "" || filter === "visible" || filter === "notvisible") {
                setQuery(current => ({ ...current, page: 1, filter }))
              }
            }} className="mt-1 block rounded-lg border border-slate-200 bg-white p-2 font-normal">
              <option value="">All banners</option>
              <option value="visible">Visible</option>
              <option value="notvisible">Hidden</option>
            </select>
          </label>
        </form>}

        {!result && !listError && <p role="status" className="rounded-xl bg-white p-6">Loading banners…</p>}
        {listError && <div className="rounded-xl bg-white p-6">
          <p role="alert" className="mb-3 text-red-700">{listError.message}</p>
          <button className={buttonClass} onClick={() => reload(value => value + 1)}>Try again</button>
        </div>}
        {result && result.banners.length === 0 && <p className="rounded-xl bg-white p-6">
          {query.search || query.filter ? "No banners match your filters." : "No banners yet. Add a banner to get started."}
        </p>}
        {!!result?.banners.length && <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
          {result.banners.map(banner => (
            <li key={banner._id} className="flex flex-wrap items-center gap-3 p-4 sm:flex-nowrap">
              {brokenImages[banner.image.url]
                ? <span className="grid h-14 w-24 shrink-0 place-items-center rounded-lg bg-slate-100 text-center text-xs">Image unavailable</span>
                : <img src={banner.image.url} alt="" onError={() => setBrokenImages(current => ({ ...current, [banner.image.url]: true }))}
                    className="h-14 w-24 shrink-0 rounded-lg bg-slate-100 object-cover" />}
              <p className="min-w-0 flex-1 wrap-break-word text-sm font-semibold">{banner.title}</p>
              <span className={`rounded-full px-3 py-1 text-xs font-semibold ${banner.isVisible ? "bg-green-50 text-green-800" : "bg-slate-100 text-slate-700"}`}>
                {banner.isVisible ? "Visible" : "Hidden"}
              </span>
              <button className={buttonClass} onClick={() => setDialog({ type: "form", banner })}>Edit</button>
              <button className={buttonClass} onClick={() => setDialog({ type: "visibility", banner })}>{banner.isVisible ? "Hide" : "Show"}</button>
            </li>
          ))}
        </ul>}
        {result && result.totalPages > 1 && <nav aria-label="Banner pages" className="mt-4 flex items-center gap-3">
          <button className={buttonClass} disabled={query.page <= 1}
            onClick={() => setQuery(current => ({ ...current, page: current.page - 1 }))}>Previous</button>
          <span className="text-sm">Page {result.page} of {result.totalPages}</span>
          <button className={buttonClass} disabled={query.page >= result.totalPages}
            onClick={() => setQuery(current => ({ ...current, page: current.page + 1 }))}>Next</button>
        </nav>}

        <dialog ref={dialogRef} onCancel={event => { event.preventDefault(); closeDialog() }}
          aria-labelledby="banner-dialog-title"
          className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md rounded-2xl bg-white p-6 shadow-xl backdrop:bg-black/40">
          {dialog?.type === "form" && <>
            <h2 id="banner-dialog-title" className="text-lg font-bold">{dialog.banner ? "Edit banner" : "Add banner"}</h2>
            <BannerForm banner={dialog.banner} busy={busy} onCancel={closeDialog} onSave={mutate} />
          </>}
          {dialog?.type === "visibility" && <>
            <h2 id="banner-dialog-title" className="text-lg font-bold">{visibilityAction} banner?</h2>
            <p className="mt-3 wrap-break-word text-sm text-slate-700">“{dialog.banner.title}” will be {visibilityAction === "Hide" ? "hidden from" : "shown on"} the customer homepage.</p>
            <div className="mt-6 flex justify-end gap-2">
              <button disabled={busy} className={buttonClass} onClick={closeDialog}>Cancel</button>
              <button disabled={busy} className="rounded-lg bg-[#ff624d] px-4 py-2 text-sm font-semibold text-gray-950 disabled:opacity-60"
                onClick={() => void mutate()}>{busy ? "Updating…" : `${visibilityAction} banner`}</button>
            </div>
          </>}
        </dialog>
      </main>
    </div>
  )
}

export default Banners
