import { TableRowsSkeleton } from "../../loading/skeleton"
import { useEffect, useRef, useState } from "react";
import { Navigate } from "react-router-dom";
import { toast } from "react-toastify";
import { clearAdminSession } from "../../redux/features/adminSlice";
import {
  deleteBanner,
  getBanners,
  saveBanner,
  setBannerVisibility,
} from "../../redux/features/bannerSlice";
import {
  useAppDispatch,
  useAppSelector,
} from "../../redux/hooks";
import type {
  AdminBanner,
  AdminBannerQuery,
} from "../../utils/apiTypes";
import BannerForm from "./BannerForm";

type BannerDialog =
  | { type: "form"; banner: AdminBanner | null }
  | { type: "visibility" | "delete"; banner: AdminBanner };

const initialQuery: AdminBannerQuery = {
  page: 1,
  search: "",
  filter: "",
};

const Banners = () => {
  const dispatch = useAppDispatch();

  const { error, requestId, result: response } =
    useAppSelector((state) => state.banners);

  const [query, setQuery] = useState(initialQuery);
  const [search, setSearch] = useState("");
  const [revision, reload] = useState(0);

  const [completed, setCompleted] = useState<{ query: AdminBannerQuery; revision: number }>();
  const [allowed, setAllowed] = useState(false);
  const [denied, setDenied] = useState(false);

  const [dialog, setDialog] =
    useState<BannerDialog | null>(null);

  const [busy, setBusy] = useState(false);

  const [brokenImages, setBrokenImages] = useState<
    Record<string, boolean>
  >({});

  const dialogRef = useRef<HTMLDialogElement>(null);
  const submitting = useRef(false);

  // Fetch banners
  useEffect(() => {
    let current = true;
    const request = dispatch(getBanners(query));

    void request.then((action) => {
      if (!current) return;
      setCompleted({ query, revision });
      if (getBanners.fulfilled.match(action)) {
        setAllowed(true);

        const lastPage = Math.max(
          1,
          action.payload.totalPages
        );

        if (query.page > lastPage) {
          setQuery((current) => ({
            ...current,
            page: lastPage,
          }));
        }
      }

      if (
        getBanners.rejected.match(action) &&
        action.payload?.unauthorized
      ) {
        dispatch(clearAdminSession());
        setDenied(true);
      }
    });

    return () => {
      current = false;
      request.abort();
    };
  }, [dispatch, query, revision]);

  // Dialog management
  useEffect(() => {
    const element = dialogRef.current;

    if (!element) return;

    if (dialog && !element.open) {
      element.showModal();
    } else if (!dialog && element.open) {
      element.close();
    }
  }, [dialog]);

  // Unauthorized admin
  if (denied) {
    return <Navigate to="/" replace />;
  }

  // Close dialog
  const closeDialog = () => {
    if (!submitting.current) {
      setDialog(null);
    }
  };

  // Add, edit and visibility management
  const mutate = async (form?: FormData) => {
    if (!dialog || submitting.current || !allowed) return;

    submitting.current = true;
    setBusy(true);

    try {
      const action =
        dialog.type === "form" && form
          ? await dispatch(
              saveBanner({
                form,
                id: dialog.banner?._id,
              })
            )
          : dialog.type === "visibility"
          ? await dispatch(
              setBannerVisibility({
                id: dialog.banner._id,
                isVisible: !dialog.banner.isVisible,
              })
            )
          : dialog.type === "delete"
          ? await dispatch(deleteBanner(dialog.banner._id))
          : null;

      if (!action) return;

      if (
        deleteBanner.rejected.match(action) ||
        saveBanner.rejected.match(action) ||
        setBannerVisibility.rejected.match(action)
      ) {
        if (action.payload?.unauthorized) {
          dispatch(clearAdminSession());
          setDenied(true);
        }

        toast.error(
          action.payload?.message ??
            "Could not update banner."
        );

        return;
      }

      if (deleteBanner.fulfilled.match(action) && action.payload.cleanupPending) {
        toast.warning("Banner deleted, but image cleanup needs attention.");
      } else toast.success(
        dialog.type === "delete" ? "Banner deleted" :
        dialog.type === "visibility"
          ? dialog.banner.isVisible
            ? "Banner hidden"
            : "Banner is now visible"
          : dialog.banner
          ? "Banner updated"
          : "Banner added"
      );

      setDialog(null);
      reload((value) => value + 1);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };

  const current = completed?.query === query && completed.revision === revision && !requestId;
  const result = current ? response : null;
  const listError = current ? error : null;

  const bannerAction = dialog?.type === "delete" ? "Delete" :
    dialog?.type === "visibility" &&
    dialog.banner.isVisible
      ? "Hide"
      : "Show";

  return (
    <div className="flex min-h-screen w-full bg-[#f8f9fc] text-slate-800">


      {/* Main content */}
      <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-10 lg:py-9">

        <div className="mx-auto w-full max-w-[1700px] space-y-7">

          {/* Header */}
          <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
            <div>
              <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-orange-600">
                <span className="h-2 w-2 rounded-full bg-orange-500" />
                Nexora / Marketing
              </div>

              <h1 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
                Banner Management
              </h1>

              <p className="mt-2 text-sm leading-6 text-slate-500 sm:text-base">
                Manage promotional banners and homepage visibility.
              </p>
            </div>

            <button
              type="button"
              disabled={!allowed}
              onClick={() =>
                setDialog({
                  type: "form",
                  banner: null,
                })
              }
              className="inline-flex cursor-pointer items-center justify-center gap-2 self-start rounded-xl bg-orange-500 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-orange-600 focus:outline-none focus:ring-4 focus:ring-orange-100 disabled:cursor-not-allowed disabled:opacity-50 sm:self-auto"
            >
              <span className="text-lg leading-none">+</span>
              Add banner
            </button>
          </div>

          {/* Search and filters - always rendered */}
          <section className="w-full rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
            <div className="mb-5">
              <h2 className="text-sm font-bold text-slate-800">
                Find banners
              </h2>

              <p className="mt-1 text-xs text-slate-500">
                Search your banners and filter by visibility.
              </p>
            </div>

            <form
              className="grid grid-cols-1 items-end gap-4 md:grid-cols-3"
              onSubmit={(event) => {
                event.preventDefault();

                setQuery((current) => ({
                  ...current,
                  page: 1,
                  search: search.trim(),
                }));
              }}
            >
              {/* Search */}
              <div>
                <label
                  htmlFor="banner-search"
                  className="mb-2 block text-xs font-semibold text-slate-600"
                >
                  Search banners
                </label>

                <div className="relative">
                  <svg
                    viewBox="0 0 24 24"
                    className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <circle cx="11" cy="11" r="7" />
                    <path d="m21 21-4.3-4.3" />
                  </svg>

                  <input
                    id="banner-search"
                    type="search"
                    maxLength={120}
                    placeholder="Search by banner title..."
                    value={search}
                    onChange={(event) =>
                      setSearch(event.target.value)
                    }
                    className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 pl-10 pr-4 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-orange-400 focus:bg-white focus:ring-4 focus:ring-orange-100"
                  />
                </div>
              </div>

              {/* Visibility filter */}
              <div>
                <label
                  htmlFor="banner-visibility"
                  className="mb-2 block text-xs font-semibold text-slate-600"
                >
                  Visibility
                </label>

                <select
                  id="banner-visibility"
                  value={query.filter}
                  onChange={(event) => {
                    const filter = event.target.value;

                    if (
                      filter === "" ||
                      filter === "visible" ||
                      filter === "notvisible"
                    ) {
                      setQuery((current) => ({
                        ...current,
                        page: 1,
                        filter,
                      }));
                    }
                  }}
                  className="h-11 w-full cursor-pointer rounded-xl border border-slate-200 bg-slate-50 px-4 text-sm text-slate-700 outline-none transition focus:border-orange-400 focus:bg-white focus:ring-4 focus:ring-orange-100"
                >
                  <option value="">All banners</option>
                  <option value="visible">Visible</option>
                  <option value="notvisible">Hidden</option>
                </select>
              </div>

              {/* Search and reset */}
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  className="h-11 flex-1 cursor-pointer rounded-xl bg-orange-500 px-5 text-sm font-semibold text-white transition hover:bg-orange-600"
                >
                  Search
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setSearch("");
                    setQuery({ ...initialQuery });
                  }}
                  className="h-11 cursor-pointer rounded-xl border border-slate-200 bg-white px-5 text-sm font-semibold text-slate-600 transition hover:border-orange-300 hover:text-orange-600"
                >
                  Reset
                </button>
              </div>
            </form>
          </section>

          {/* Banner table */}
          <section className="w-full overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">

            {/* Table header */}
            <div className="flex flex-col justify-between gap-3 border-b border-slate-100 px-5 py-5 sm:flex-row sm:items-center sm:px-6">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Banner inventory
                </h2>

                <p className="mt-1 text-sm text-slate-500">
                  Review and manage your promotional banners
                </p>
              </div>

              <span className="inline-flex w-fit items-center gap-2 rounded-lg bg-orange-50 px-3 py-2 text-xs font-semibold text-orange-700">
                <span className="h-1.5 w-1.5 rounded-full bg-orange-500" />
                Page {result?.page ?? query.page}
              </span>
            </div>

            {/* Table */}
            <div className="w-full overflow-x-auto">
              <table className="w-full min-w-[700px] text-left">
                <thead className="bg-slate-50">
                  <tr className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <th className="px-5 py-4">Banner</th>
                    <th className="px-5 py-4">Status</th>
                    <th className="px-5 py-4">Visibility</th>
                    <th className="px-5 py-4">Actions</th>
                  </tr>
                </thead>

                <tbody aria-busy={Boolean(requestId) || (!result && !listError)}>

                  {!result && !listError && <TableRowsSkeleton columns={4} image />}

                  {/* Error state */}
                  {listError && (
                    <tr>
                      <td colSpan={4} className="px-5 py-12">
                        <div className="flex flex-col items-center text-center">
                          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-red-50 text-xl font-bold text-red-500">
                            !
                          </div>

                          <p
                            role="alert"
                            className="text-sm font-semibold text-red-600"
                          >
                            Unable to load records. <span>{listError.message}</span>
                          </p>

                          <button
                            type="button"
                            onClick={() =>
                              reload((value) => value + 1)
                            }
                            className="mt-4 cursor-pointer rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-600 transition hover:border-orange-300 hover:text-orange-600"
                          >
                            Try again
                          </button>
                        </div>
                      </td>
                    </tr>
                  )}

                  {/* Banner rows */}
                  {result?.banners.map((banner) => (
                    <tr
                      key={banner._id}
                      className="border-b border-slate-100 transition-colors hover:bg-orange-50/40"
                    >
                      {/* Banner image and title */}
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-4">
                          {banner.image?.url &&
                          !brokenImages[banner.image.url] ? (
                            <img
                              src={banner.image.url}
                              alt={banner.title}
                              onError={() =>
                                setBrokenImages((current) => ({
                                  ...current,
                                  [banner.image.url]: true,
                                }))
                              }
                              className="h-16 w-32 shrink-0 rounded-xl border border-slate-200 bg-slate-50 object-cover"
                            />
                          ) : (
                            <div className="flex h-16 w-32 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-center text-[10px] font-medium text-slate-400">
                              Image unavailable
                            </div>
                          )}

                          <div className="min-w-0">
                            <p className="max-w-[260px] break-words font-semibold text-slate-800">
                              {banner.title}
                            </p>

                            <p className="mt-1 text-xs text-slate-400">
                              Homepage banner
                            </p>
                          </div>
                        </div>
                      </td>

                      {/* Status */}
                      <td className="px-5 py-4">
                        <span
                          className={`inline-flex rounded-lg px-3 py-1.5 text-xs font-semibold ${
                            banner.isVisible
                              ? "bg-orange-50 text-orange-700"
                              : "bg-slate-100 text-slate-500"
                          }`}
                        >
                          {banner.isVisible
                            ? "Visible"
                            : "Hidden"}
                        </span>
                      </td>

                      {/* Visibility toggle */}
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() =>
                              setDialog({
                                type: "visibility",
                                banner,
                              })
                            }
                            aria-label={
                              banner.isVisible
                                ? "Turn visibility off"
                                : "Turn visibility on"
                            }
                            aria-pressed={banner.isVisible}
                            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors duration-200 ${
                              banner.isVisible
                                ? "bg-orange-500"
                                : "bg-slate-300"
                            }`}
                          >
                            <span
                              className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform duration-200 ${
                                banner.isVisible
                                  ? "translate-x-6"
                                  : "translate-x-1"
                              }`}
                            />
                          </button>

                          <span
                            className={`text-[11px] font-bold ${
                              banner.isVisible
                                ? "text-orange-600"
                                : "text-slate-400"
                            }`}
                          >
                            {banner.isVisible ? "ON" : "OFF"}
                          </span>
                        </div>
                      </td>

                      {/* Actions */}
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setDialog({
                                type: "form",
                                banner,
                              })
                            }
                            className="cursor-pointer rounded-lg bg-orange-50 px-4 py-2 text-xs font-semibold text-orange-700 transition hover:bg-orange-100"
                          >
                            Edit
                          </button>
                          <button type="button" onClick={() => setDialog({ type: "delete", banner })}
                            className="cursor-pointer rounded-lg bg-red-50 px-4 py-2 text-xs font-semibold text-red-700 transition hover:bg-red-100">
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}

                  {/* Empty state */}
                  {result &&
                    !listError &&
                    result.banners.length === 0 && (
                      <tr>
                        <td
                          colSpan={4}
                          className="px-5 py-16 text-center"
                        >
                          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-400">
                            <svg
                              viewBox="0 0 24 24"
                              className="h-6 w-6"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="1.8"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            >
                              <rect
                                x="3"
                                y="3"
                                width="18"
                                height="18"
                                rx="2"
                              />

                              <circle
                                cx="8.5"
                                cy="8.5"
                                r="1.5"
                              />

                              <path d="m21 15-5-5L5 21" />
                            </svg>
                          </div>

                          <p className="font-semibold text-slate-700">
                            {query.search || query.filter ? "No matching results." : "No records available."}
                          </p>

                          <p className="mt-1 text-sm text-slate-400">
                            {query.search || query.filter
                              ? "Try changing your search or visibility filter."
                              : "Add a banner to get started."}
                          </p>
                        </td>
                      </tr>
                    )}
                </tbody>
              </table>
            </div>

            {/* Pagination - always rendered */}
            <div className="flex flex-col justify-between gap-4 border-t border-slate-100 bg-slate-50/60 px-5 py-4 sm:flex-row sm:items-center sm:px-6">

              <p className="text-sm text-slate-500">
                Page{" "}
                <span className="font-bold text-slate-800">
                  {result?.page ?? query.page}
                </span>

                {!!result?.totalPages && (
                  <>
                    {" "}of{" "}
                    <span className="font-bold text-slate-800">
                      {result.totalPages}
                    </span>
                  </>
                )}
              </p>

              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={!result || query.page <= 1}
                  onClick={() =>
                    setQuery((current) => ({
                      ...current,
                      page: current.page - 1,
                    }))
                  }
                  className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-600 transition hover:border-orange-300 hover:text-orange-600 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <svg
                    viewBox="0 0 24 24"
                    className="h-4 w-4"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="m15 18-6-6 6-6" />
                  </svg>

                  Previous
                </button>

                <button
                  type="button"
                  disabled={
                    !result ||
                    query.page >= result.totalPages ||
                    result.totalPages === 0
                  }
                  onClick={() =>
                    setQuery((current) => ({
                      ...current,
                      page: current.page + 1,
                    }))
                  }
                  className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-orange-500 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-orange-600 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Next

                  <svg
                    viewBox="0 0 24 24"
                    className="h-4 w-4"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="m9 18 6-6-6-6" />
                  </svg>
                </button>
              </div>
            </div>
          </section>
        </div>

        {/* Add, edit and visibility dialogs */}
        <dialog
          ref={dialogRef}
          onCancel={(event) => {
            event.preventDefault();
            closeDialog();
          }}
          aria-labelledby="banner-dialog-title"
          className={`m-auto max-h-[90dvh] w-[calc(100%-1.5rem)] rounded-2xl border border-slate-200 bg-white p-0 shadow-2xl backdrop:bg-slate-950/50 backdrop:backdrop-blur-sm ${
            dialog?.type === "form"
              ? "max-w-2xl overflow-hidden"
              : "max-w-md overflow-y-auto"
          }`}
        >

          {/* Add and edit banner */}
          {dialog?.type === "form" && (
            <BannerForm
              banner={dialog.banner}
              busy={busy}
              onCancel={closeDialog}
              onSave={mutate}
            />
          )}

          {dialog && dialog.type !== "form" && (
            <div className="p-6">
              <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-xl bg-orange-50 text-orange-600">
                <svg
                  viewBox="0 0 24 24"
                  className="h-6 w-6"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
                  <circle cx="12" cy="12" r="3" />

                  {dialog.banner.isVisible && (
                    <path d="m3 3 18 18" />
                  )}
                </svg>
              </div>

              <h2
                id="banner-dialog-title"
                className="text-xl font-bold text-slate-900"
              >
                {bannerAction} banner?
              </h2>

              <p className="mt-3 break-words text-sm leading-6 text-slate-500">
                <span className="font-semibold text-slate-800">
                  {dialog.banner.title}
                </span>{" "}
                {dialog.type === "delete"
                  ? "will be permanently deleted along with its image. This cannot be undone."
                  : `will be ${bannerAction === "Hide" ? "hidden from" : "shown on"} the customer homepage.`}
              </p>

              {/* Banner preview */}
              {dialog.banner.image?.url && (
                <div className="mt-5 overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                  <img
                    src={dialog.banner.image.url}
                    alt={dialog.banner.title}
                    className="max-h-40 w-full object-cover"
                  />
                </div>
              )}

              {/* Confirmation actions */}
              <div className="mt-7 flex justify-end gap-3">
                <button
                  type="button"
                  disabled={busy}
                  onClick={closeDialog}
                  className="cursor-pointer rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-600 transition hover:border-orange-300 hover:text-orange-600 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Cancel
                </button>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void mutate()}
                  className="cursor-pointer rounded-xl bg-orange-500 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-orange-600 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {busy
                    ? "Updating..."
                    : `${bannerAction} banner`}
                </button>
              </div>
            </div>
          )}
        </dialog>
      </main>
    </div>
  );
};

export default Banners;
