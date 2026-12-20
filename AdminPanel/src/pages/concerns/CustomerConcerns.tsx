
import { isAxiosError } from "axios";
import {
  Mail,
  MailOpen,
  Search,
  MessageSquare,
  Clock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Eye,
  X,
  AlertCircle,
  Inbox,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Navigate } from "react-router-dom";
import { toast } from "react-toastify";

import { Skeleton, TableRowsSkeleton } from "../../loading/skeleton";
import { clearAdminSession } from "../../redux/features/adminSlice";
import { useAppDispatch } from "../../redux/hooks";
import ConcernReplyForm from "./ConcernReplyForm";
import { ConcernApi } from "../../utils/api";

import type {
  ConcernDetail,
  ConcernList,
  ConcernQuery,
  ConcernStatus,
} from "../../utils/apiTypes";

const types = [
  "General Inquiry",
  "Order Related",
  "Payment Issue",
  "Delivery Issue",
  "Return and Refund",
  "Product Inquiry",
  "Account Issue",
  "Technical Issue",
  "Other",
];

const statuses: Record<ConcernStatus, string> = {
  pending: "Pending",
  in_progress: "In Progress",
  resolved: "Resolved",
};

const statusStyles: Record<ConcernStatus, string> = {
  pending: "bg-orange-50 text-orange-700",
  in_progress: "bg-blue-50 text-blue-700",
  resolved: "bg-emerald-50 text-emerald-700",
};

const initialQuery: ConcernQuery = {
  page: 1,
  search: "",
  sort: "newest",
};

const summaryCards = [
  {
    key: "total",
    label: "Total Concerns",
    icon: MessageSquare,
    style: "bg-orange-50 text-orange-600",
  },
  {
    key: "unread",
    label: "Unread Concerns",
    icon: Mail,
    style: "bg-blue-50 text-blue-600",
  },
  {
    key: "pending",
    label: "Pending Concerns",
    icon: Clock,
    style: "bg-amber-50 text-amber-600",
  },
  {
    key: "resolved",
    label: "Resolved Concerns",
    icon: CheckCircle2,
    style: "bg-emerald-50 text-emerald-600",
  },
] as const;

const control =
  "h-11 w-full cursor-pointer rounded-xl border border-slate-200 bg-slate-50 px-4 text-sm text-slate-700 outline-none transition focus:border-orange-400 focus:bg-white focus:ring-4 focus:ring-orange-100 disabled:cursor-not-allowed disabled:opacity-50";

const labelStyle =
  "mb-2 block text-xs font-semibold text-slate-600";

const secondaryButton =
  "inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-600 transition hover:border-orange-300 hover:text-orange-600 disabled:cursor-not-allowed disabled:opacity-40";

const primaryButton =
  "inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-orange-500 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-orange-600 focus:outline-none focus:ring-4 focus:ring-orange-100 disabled:cursor-not-allowed disabled:opacity-40";

const date = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});

const errorMessage = (error: unknown, fallback: string) =>
  isAxiosError(error)
    ? error.response?.data?.error?.message ?? fallback
    : fallback;

const CustomerConcerns = () => {
  const dispatch = useAppDispatch();

  const [query, setQuery] =
    useState<ConcernQuery>(initialQuery);

  const [search, setSearch] = useState("");

  const [result, setResult] =
    useState<ConcernList>();

  const [completed, setCompleted] = useState<{
    query: ConcernQuery;
    revision: number;
    error?: string;
  }>();

  const [revision, reload] = useState(0);

  const [denied, setDenied] = useState(false);

  const [selected, select] = useState<string>();

  const [detail, setDetail] =
    useState<ConcernDetail>();

  const [detailError, setDetailError] =
    useState("");

  const [status, setStatus] =
    useState<ConcernStatus>("pending");

  const [saving, setSaving] = useState(false);
  const [replying, setReplying] = useState(false);
  const replyButton = useRef<HTMLButtonElement>(null);

  const dialog = useRef<HTMLDialogElement>(null);

  const updating = useRef(false);

  const loading =
    search.trim() !== query.search ||
    completed?.query !== query ||
    completed?.revision !== revision;

  const listError = !loading
    ? completed?.error
    : undefined;

  // Change filters and reset pagination
  const changeFilters = (
    values: Partial<ConcernQuery>
  ) => {
    setQuery((current) => ({
      ...current,
      ...values,
      page: 1,
    }));
  };

  // Reset all search filters
  const resetFilters = () => {
    setSearch("");
    setQuery({ ...initialQuery });
  };

  // Debounced search
  useEffect(() => {
    const trimmed = search.trim();

    if (trimmed === query.search) return;

    const timer = window.setTimeout(() => {
      setQuery((current) => ({
        ...current,
        search: trimmed,
        page: 1,
      }));
    }, 300);

    return () => window.clearTimeout(timer);
  }, [search, query.search]);

  // Fetch customer concerns
  useEffect(() => {
    const controller = new AbortController();

    void ConcernApi.list(
      query,
      controller.signal
    ).then(
      (data) => {
        if (controller.signal.aborted) return;

        setResult(data);

        setCompleted({
          query,
          revision,
        });

        const lastPage = Math.max(
          1,
          data.totalPages
        );

        if (query.page > lastPage) {
          setQuery((current) => ({
            ...current,
            page: lastPage,
          }));
        }
      },
      (error) => {
        if (controller.signal.aborted) return;

        if (
          isAxiosError(error) &&
          error.response?.status === 401
        ) {
          dispatch(clearAdminSession());
          setDenied(true);
        } else {
          setCompleted({
            query,
            revision,
            error: errorMessage(
              error,
              "Couldn’t load customer concerns."
            ),
          });
        }
      }
    );

    return () => controller.abort();
  }, [dispatch, query, revision]);

  // Fetch selected concern and mark it as read
  useEffect(() => {
    if (!selected) return;

    const controller = new AbortController();

    void (async () => {
      try {
        const record = await ConcernApi.details(
          selected,
          controller.signal
        );

        const current = record.isRead
          ? record
          : await ConcernApi.markRead(
              selected,
              controller.signal
            );

        if (controller.signal.aborted) return;

        setDetail(current);
        setStatus(current.status);

        if (!record.isRead) {
          reload((value) => value + 1);
        }
      } catch (error) {
        if (controller.signal.aborted) return;

        if (
          isAxiosError(error) &&
          error.response?.status === 401
        ) {
          dispatch(clearAdminSession());
          setDenied(true);
        } else {
          setDetailError(
            errorMessage(
              error,
              "Couldn’t open this concern."
            )
          );
        }
      }
    })();

    return () => controller.abort();
  }, [dispatch, selected]);

  // Dialog management
  useEffect(() => {
    const element = dialog.current;

    if (!element) return;

    if (selected && !element.open) {
      element.showModal();
    }

    if (!selected && element.open) {
      element.close();
    }
  }, [selected]);

  useEffect(() => {
    if (!replying) replyButton.current?.focus();
  }, [replying]);

  const cancelReply = () => {
    if (!updating.current) setReplying(false);
  };

  // Open concern details
  const view = (id: string) => {
    setDetail(undefined);
    setDetailError("");
    select(id);
  };

  // Close concern details
  const closeDialog = () => {
    if (updating.current) return;

    select(undefined);
    setDetail(undefined);
    setDetailError("");
  };

  // Update concern status
  const saveStatus = async () => {
    if (
      !detail ||
      detail.status === status ||
      updating.current
    ) {
      return;
    }

    updating.current = true;
    setSaving(true);
    setDetailError("");

    try {
      const updated =
        await ConcernApi.updateStatus(
          detail._id,
          status
        );

      setDetail(updated);
      setStatus(updated.status);

      reload((value) => value + 1);

      toast.success("Concern status updated");
    } catch (error) {
      if (
        isAxiosError(error) &&
        error.response?.status === 401
      ) {
        dispatch(clearAdminSession());
        setDenied(true);
      } else {
        setDetailError(
          errorMessage(
            error,
            "Couldn’t update the concern status."
          )
        );
      }
    } finally {
      updating.current = false;
      setSaving(false);
    }
  };

  // Unauthorized admin
  if (denied) {
    return <Navigate to="/" replace />;
  }

  return (
    <div className="flex min-h-screen w-full bg-[#f8f9fc] text-slate-800">

      {/* Main content */}
      <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-10 lg:py-9">
        <div className="mx-auto w-full max-w-[1700px] space-y-7">

          {/* Page header */}
          <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
            <div>
              <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-orange-600">
                <span className="h-2 w-2 rounded-full bg-orange-500" />
                Nexora / Customer Support
              </div>

              <h1 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
                Customer Concerns
              </h1>

              <p className="mt-2 text-sm leading-6 text-slate-500 sm:text-base">
                Review customer inquiries and manage
                support requests.
              </p>
            </div>

            <button
              type="button"
              disabled={loading}
              onClick={() =>
                reload((value) => value + 1)
              }
              className={`${primaryButton} self-start px-5 py-3 shadow-sm sm:self-auto`}
            >
              <RefreshCw
                className={`h-4 w-4 ${
                  loading ? "animate-spin" : ""
                }`}
              />
              Refresh concerns
            </button>
          </div>

          {/* Summary cards */}
          <section
            aria-label="Concern summary"
            className="grid grid-cols-2 gap-4 xl:grid-cols-4"
          >
            {summaryCards.map((card) => {
              const Icon = card.icon;

              return (
                <div
                  key={card.key}
                  className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-500 sm:text-sm">
                        {card.label}
                      </p>

                      <div className="mt-3 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                        {loading ? <Skeleton width={60} height={32} /> :
                          listError ? "—" : result?.summary[card.key] ?? "—"}
                      </div>
                    </div>

                    <div
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl sm:h-12 sm:w-12 ${card.style}`}
                    >
                      <Icon className="h-5 w-5" />
                    </div>
                  </div>
                </div>
              );
            })}
          </section>

          {/* Search and filter section */}
          <section className="w-full rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
            <div className="mb-5">
              <h2 className="text-sm font-bold text-slate-800">
                Find customer concerns
              </h2>

              <p className="mt-1 text-xs text-slate-500">
                Search customer inquiries and filter
                by concern type, status and read state.
              </p>
            </div>

            <form
              className="grid grid-cols-1 items-end gap-4 sm:grid-cols-2 xl:grid-cols-5"
              onSubmit={(event) => {
                event.preventDefault();

                changeFilters({
                  search: search.trim(),
                });
              }}
            >
              {/* Search */}
              <div className="sm:col-span-2 xl:col-span-1">
                <label
                  htmlFor="concern-search"
                  className={labelStyle}
                >
                  Search concerns
                </label>

                <div className="relative">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />

                  <input
                    id="concern-search"
                    type="search"
                    maxLength={120}
                    placeholder="Name, email or concern..."
                    value={search}
                    onChange={(event) =>
                      setSearch(event.target.value)
                    }
                    className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 pl-10 pr-4 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-orange-400 focus:bg-white focus:ring-4 focus:ring-orange-100"
                  />
                </div>
              </div>

              {/* Concern type */}
              <div>
                <label
                  htmlFor="concern-type"
                  className={labelStyle}
                >
                  Concern type
                </label>

                <select
                  id="concern-type"
                  className={control}
                  value={query.concernType ?? ""}
                  onChange={(event) =>
                    changeFilters({
                      concernType:
                        event.target.value ||
                        undefined,
                    })
                  }
                >
                  <option value="">All types</option>

                  {types.map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>
              </div>

              {/* Status filter */}
              <div>
                <label
                  htmlFor="concern-status"
                  className={labelStyle}
                >
                  Status
                </label>

                <select
                  id="concern-status"
                  className={control}
                  value={query.status ?? ""}
                  onChange={(event) =>
                    changeFilters({
                      status:
                        (event.target
                          .value as ConcernStatus) ||
                        undefined,
                    })
                  }
                >
                  <option value="">
                    All statuses
                  </option>

                  {Object.entries(statuses).map(
                    ([value, label]) => (
                      <option
                        key={value}
                        value={value}
                      >
                        {label}
                      </option>
                    )
                  )}
                </select>
              </div>

              {/* Read filter */}
              <div>
                <label
                  htmlFor="concern-read"
                  className={labelStyle}
                >
                  Read state
                </label>

                <select
                  id="concern-read"
                  className={control}
                  value={query.read ?? ""}
                  onChange={(event) =>
                    changeFilters({
                      read:
                        (event.target
                          .value as ConcernQuery["read"]) ||
                        undefined,
                    })
                  }
                >
                  <option value="">
                    All concerns
                  </option>

                  <option value="unread">
                    Unread
                  </option>

                  <option value="read">
                    Read
                  </option>
                </select>
              </div>

              {/* Sort filter */}
              <div>
                <label
                  htmlFor="concern-sort"
                  className={labelStyle}
                >
                  Sort by
                </label>

                <select
                  id="concern-sort"
                  className={control}
                  value={query.sort}
                  onChange={(event) =>
                    changeFilters({
                      sort:
                        event.target.value ===
                        "oldest"
                          ? "oldest"
                          : "newest",
                    })
                  }
                >
                  <option value="newest">
                    Newest first
                  </option>

                  <option value="oldest">
                    Oldest first
                  </option>
                </select>
              </div>

              {/* Search and reset actions */}
              <div className="flex items-center justify-end gap-2 sm:col-span-2 xl:col-span-5">
                <button
                  type="submit"
                  className={`${primaryButton} h-11 px-6`}
                >
                  <Search className="h-4 w-4" />
                  Search
                </button>

                <button
                  type="button"
                  onClick={resetFilters}
                  className={`${secondaryButton} h-11 px-6`}
                >
                  Reset
                </button>
              </div>
            </form>
          </section>

          {/* Customer concerns table */}
          <section className="w-full overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">

            {/* Table header */}
            <div className="flex flex-col justify-between gap-3 border-b border-slate-100 px-5 py-5 sm:flex-row sm:items-center sm:px-6">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Concern inventory
                </h2>

                <p className="mt-1 text-sm text-slate-500">
                  Review and respond to customer
                  concerns.
                </p>
              </div>

              <span className="inline-flex w-fit items-center gap-2 rounded-lg bg-orange-50 px-3 py-2 text-xs font-semibold text-orange-700">
                <span className="h-1.5 w-1.5 rounded-full bg-orange-500" />

                Page{" "}
                {loading
                  ? query.page
                  : result?.page ?? query.page}
              </span>
            </div>

            {/* Table */}
            <div
              className="w-full overflow-x-auto"
              role="region"
              aria-label="Customer concerns table"
              tabIndex={0}
            >
              <table className="w-full min-w-[1050px] text-left">
                <thead className="bg-slate-50">
                  <tr className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <th
                      scope="col"
                      className="px-5 py-4"
                    >
                      Customer
                    </th>

                    <th
                      scope="col"
                      className="px-5 py-4"
                    >
                      Concern type
                    </th>

                    <th
                      scope="col"
                      className="px-5 py-4"
                    >
                      Concern preview
                    </th>

                    <th
                      scope="col"
                      className="px-5 py-4"
                    >
                      Status
                    </th>

                    <th
                      scope="col"
                      className="px-5 py-4"
                    >
                      Read state
                    </th>

                    <th
                      scope="col"
                      className="px-5 py-4"
                    >
                      Submitted date
                    </th>

                    <th
                      scope="col"
                      className="px-5 py-4"
                    >
                      Actions
                    </th>
                  </tr>
                </thead>

                <tbody aria-busy={loading}>
                  {/* Skeleton loading */}
                  {loading && (
                    <TableRowsSkeleton columns={7} />
                  )}

                  {/* Error state */}
                  {!loading && listError && (
                    <tr>
                      <td
                        colSpan={7}
                        className="px-5 py-12"
                      >
                        <div className="flex flex-col items-center text-center">
                          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-red-50 text-red-500">
                            <AlertCircle className="h-6 w-6" />
                          </div>

                          <p
                            role="alert"
                            className="text-sm font-semibold text-red-600"
                          >
                            Unable to load records. <span>{listError}</span>
                          </p>

                          <button
                            type="button"
                            onClick={() =>
                              reload(
                                (value) => value + 1
                              )
                            }
                            className={`${secondaryButton} mt-4`}
                          >
                            Try again
                          </button>
                        </div>
                      </td>
                    </tr>
                  )}

                  {/* Concern rows */}
                  {!loading &&
                    !listError &&
                    result?.concerns.map((row) => (
                      <tr
                        key={row._id}
                        className={`border-b border-slate-100 transition-colors hover:bg-orange-50/40 ${
                          !row.isRead
                            ? "bg-orange-50/20"
                            : ""
                        }`}
                      >
                        {/* Customer information */}
                        <td className="px-5 py-4">
                          <div className="flex items-center gap-3">
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-sm font-bold text-orange-600">
                              {row.username
                                .charAt(0)
                                .toUpperCase() || "?"}
                            </div>

                            <div className="min-w-0">
                              <p className="max-w-[180px] break-words text-sm font-semibold text-slate-800">
                                {row.username}
                              </p>

                              <p className="mt-1 max-w-[220px] break-all text-xs text-slate-500">
                                {row.email}
                              </p>
                            </div>
                          </div>
                        </td>

                        {/* Concern type */}
                        <td className="px-5 py-4">
                          <span className="inline-flex rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-600">
                            {row.concernType}
                          </span>
                        </td>

                        {/* Concern preview */}
                        <td className="px-5 py-4">
                          <p className="line-clamp-2 max-w-[250px] break-words text-sm leading-6 text-slate-600">
                            {row.preview}
                          </p>
                        </td>

                        {/* Status */}
                        <td className="px-5 py-4">
                          <span
                            className={`inline-flex whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold ${
                              statusStyles[row.status]
                            }`}
                          >
                            {statuses[row.status]}
                          </span>
                        </td>

                        {/* Read state */}
                        <td className="px-5 py-4">
                          {row.isRead ? (
                            <span className="inline-flex items-center gap-2 text-xs font-medium text-slate-400">
                              <MailOpen className="h-4 w-4" />
                              Read
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-2 text-xs font-semibold text-orange-600">
                              <span className="h-2 w-2 rounded-full bg-orange-500" />
                              Unread
                            </span>
                          )}
                        </td>

                        {/* Submitted date */}
                        <td className="px-5 py-4">
                          <p className="whitespace-nowrap text-xs font-medium text-slate-500">
                            {date.format(
                              new Date(row.createdAt)
                            )}
                          </p>
                        </td>

                        {/* Actions */}
                        <td className="px-5 py-4">
                          <button
                            type="button"
                            onClick={() =>
                              view(row._id)
                            }
                            aria-label={`View concern from ${row.username}`}
                            className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-orange-50 px-4 py-2 text-xs font-semibold text-orange-700 transition hover:bg-orange-100"
                          >
                            <Eye className="h-4 w-4" />
                            View
                          </button>
                        </td>
                      </tr>
                    ))}

                  {/* Empty state */}
                  {!loading &&
                    !listError &&
                    result?.concerns.length === 0 && (
                      <tr>
                        <td
                          colSpan={7}
                          className="px-5 py-16 text-center"
                        >
                          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-400">
                            <Inbox className="h-6 w-6" />
                          </div>

                          <p className="font-semibold text-slate-700">
                            {query.search || query.status || query.concernType || query.read
                              ? "No matching results." : "No records available."}
                          </p>

                          <p className="mt-1 text-sm text-slate-400">
                            {query.search ||
                            query.status ||
                            query.concernType ||
                            query.read
                              ? "Try changing your search or filters."
                              : "Customer concerns will appear here when submitted."}
                          </p>
                        </td>
                      </tr>
                    )}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            <nav
              aria-label="Concern pagination"
              className="flex flex-col justify-between gap-4 border-t border-slate-100 bg-slate-50/60 px-5 py-4 sm:flex-row sm:items-center sm:px-6"
            >
              <p className="text-sm text-slate-500">
                Page{" "}
                <span className="font-bold text-slate-800">
                  {loading
                    ? query.page
                    : result?.page ?? query.page}
                </span>

                {!!result?.totalPages &&
                  !loading &&
                  !listError && (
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
                  disabled={
                    loading ||
                    Boolean(listError) ||
                    !result ||
                    query.page <= 1
                  }
                  onClick={() =>
                    setQuery((current) => ({
                      ...current,
                      page: current.page - 1,
                    }))
                  }
                  className={secondaryButton}
                >
                  <ChevronLeft className="h-4 w-4" />
                  Previous
                </button>

                <button
                  type="button"
                  disabled={
                    loading ||
                    Boolean(listError) ||
                    !result ||
                    query.page >= result.totalPages
                  }
                  onClick={() =>
                    setQuery((current) => ({
                      ...current,
                      page: current.page + 1,
                    }))
                  }
                  className={primaryButton}
                >
                  Next
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </nav>
          </section>
        </div>

        {/* Concern details dialog */}
        <dialog
          ref={dialog}
          aria-labelledby="concern-details-title"
          onCancel={(event) => {
            event.preventDefault();
            if (replying) cancelReply();
            else closeDialog();
          }}
          className="m-auto max-h-[90dvh] w-[calc(100%-1.5rem)] max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-0 text-slate-800 shadow-2xl backdrop:bg-slate-950/50 backdrop:backdrop-blur-sm"
        >
          {replying && detail ? (
            <ConcernReplyForm
              concern={detail}
              onCancel={cancelReply}
              onSending={sending => { updating.current = sending; }}
              onSent={() => setReplying(false)}
            />
          ) : (
          <>
          {/* Dialog header */}
          <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-5 py-5 sm:px-6">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-orange-600">
                <MessageSquare className="h-6 w-6" />
              </div>

              <div>
                <h2
                  id="concern-details-title"
                  className="text-xl font-bold text-slate-900"
                >
                  Concern details
                </h2>

                <p className="mt-1 text-xs text-slate-500">
                  Review and manage customer concern.
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={saving}
              onClick={closeDialog}
              aria-label="Close concern details"
              className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Dialog content */}
          <div className="space-y-6 p-5 sm:p-6">
            {/* Error message */}
            {detailError && (
              <div
                role="alert"
                className="flex items-start gap-3 rounded-xl border border-red-100 bg-red-50 p-4 text-sm text-red-700"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />

                <p>{detailError}</p>
              </div>
            )}

            {detail ? (
              <>
                {/* Customer profile */}
                <div className="flex flex-wrap items-center gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-orange-100 text-xl font-bold text-orange-600">
                    {detail.username
                      .charAt(0)
                      .toUpperCase() || "?"}
                  </div>

                  <div className="min-w-0 flex-1">
                    <h3 className="break-words font-bold text-slate-900">
                      {detail.username}
                    </h3>

                    <p className="mt-1 break-all text-sm text-slate-500">
                      {detail.email}
                    </p>
                  </div>

                  <span
                    className={`inline-flex rounded-lg px-3 py-1.5 text-xs font-semibold ${
                      statusStyles[detail.status]
                    }`}
                  >
                    {statuses[detail.status]}
                  </span>
                </div>

                {/* Concern information */}
                <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="rounded-xl border border-slate-200 p-4">
                    <dt className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                      Concern type
                    </dt>

                    <dd className="mt-2 break-words text-sm font-semibold text-slate-800">
                      {detail.concernType}
                    </dd>
                  </div>

                  <div className="rounded-xl border border-slate-200 p-4">
                    <dt className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                      Submitted date
                    </dt>

                    <dd className="mt-2 text-sm font-semibold text-slate-800">
                      {date.format(
                        new Date(detail.createdAt)
                      )}
                    </dd>
                  </div>
                </dl>

                {/* Customer message */}
                <div>
                  <h3 className="mb-3 text-sm font-bold text-slate-800">
                    Customer message
                  </h3>

                  <div className="min-h-28 rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <p className="whitespace-pre-wrap break-words text-sm leading-7 text-slate-600">
                      {detail.message}
                    </p>
                  </div>
                </div>

                {/* Update status */}
                <div>
                  <label
                    htmlFor="update-concern-status"
                    className={labelStyle}
                  >
                    Current status
                  </label>

                  <select
                    id="update-concern-status"
                    className={control}
                    value={status}
                    disabled={saving}
                    onChange={(event) =>
                      setStatus(
                        event.target
                          .value as ConcernStatus
                      )
                    }
                  >
                    {Object.entries(statuses).map(
                      ([value, label]) => (
                        <option
                          key={value}
                          value={value}
                        >
                          {label}
                        </option>
                      )
                    )}
                  </select>

                  <p className="mt-2 text-xs text-slate-400">
                    Update the status as the concern
                    progresses.
                  </p>
                </div>
              </>
            ) : (
              !detailError && (
                <div
                  role="status"
                  className="space-y-5"
                >
                  <span className="sr-only">
                    Loading concern…
                  </span>

                  <div className="flex animate-pulse items-center gap-4 rounded-xl bg-slate-50 p-4">
                    <div className="h-14 w-14 shrink-0 rounded-xl bg-slate-200" />

                    <div className="flex-1 space-y-3">
                      <div className="h-4 w-32 rounded bg-slate-200" />
                      <div className="h-3 w-44 max-w-full rounded bg-slate-200" />
                    </div>
                  </div>

                  <div className="grid animate-pulse grid-cols-2 gap-4">
                    <div className="h-20 rounded-xl bg-slate-100" />
                    <div className="h-20 rounded-xl bg-slate-100" />
                  </div>

                  <div className="h-32 animate-pulse rounded-xl bg-slate-100" />
                </div>
              )
            )}
          </div>

          {/* Dialog footer */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/60 px-5 py-4 sm:px-6">
            {detail && (
              <button
                ref={replyButton}
                type="button"
                disabled={saving}
                onClick={() => setReplying(true)}
                className={secondaryButton}
              >
                <Mail aria-hidden="true" className="h-4 w-4" />
                Reply
              </button>
            )}

            <div className="ml-auto flex items-center gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={closeDialog}
                className={secondaryButton}
              >
                Close
              </button>

              {detail && (
                <button
                  type="button"
                  disabled={
                    saving ||
                    status === detail.status
                  }
                  onClick={() => void saveStatus()}
                  className={primaryButton}
                >
                  {saving ? (
                    <>
                      <RefreshCw className="h-4 w-4 animate-spin" />
                      Saving...
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="h-4 w-4" />
                      Save status
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
          </>
          )}
        </dialog>
      </main>
    </div>
  );
};

export default CustomerConcerns;
