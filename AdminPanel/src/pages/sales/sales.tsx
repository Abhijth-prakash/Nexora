import { useState } from "react";
import { inr, useReport } from "../../utils/useReport";
import { SalesSkeleton } from "../../loading/skeleton";
import { Download, RefreshCw, TrendingDown, TrendingUp } from "lucide-react";

const RANGES = [
  { key: "1", label: "Today", days: 1 },
  { key: "7", label: "7 days", days: 7 },
  { key: "30", label: "30 days", days: 30 },
  { key: "90", label: "90 days", days: 90 },
  { key: "365", label: "365 days", days: 365 },
  { key: "all", label: "All time", days: 0 },
];

const Sales = () => {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  const [rangeKey, setRangeKey] = useState("30");
  const [customStart, setStartDate] = useState("");
  const [customEnd, setEndDate] = useState("");
  const days = RANGES.find(r => r.key === rangeKey)?.days;
  const startDate = days ? new Date(Date.parse(today) - (days - 1) * 86400000).toISOString().slice(0, 10) : customStart;
  const endDate = days ? today : customEnd;
  const all = rangeKey === "all";
  const { data, loading, error, refresh } = useReport("sales", all ? undefined : startDate, all ? undefined : endDate);
  const cur = data?.cur;
  const prev = data?.prev;
  const weekdays = data?.weekdays ?? [];
  const paymentMix = data?.paymentMix ?? [];
  const topCustomers = data?.topCustomers ?? [];
  const repeatCustomers = data?.repeatCustomers ?? { total: 0, pct: 0 };
  const trend = {
    unit: data?.trend.unit,
    buckets: (data?.trend.buckets ?? []).map(b => ({
      ...b,
      label: new Date(b.key).toLocaleDateString("en-IN", {
        timeZone: "UTC", month: "short", ...(b.key.length === 7 ? { year: "2-digit" } : { day: "2-digit" }),
      }),
    })),
  };
  const bestBucket = [...trend.buckets].sort((a, b) => b.revenue - a.revenue)[0];
  const maxBucket = bestBucket?.revenue || 1;
  const maxWeekday = Math.max(1, ...weekdays.map(w => w.revenue));
  const { delivered = 0, cancelled = 0, returned = 0 } = data?.statuses ?? {};
  const pct = (count: number) => data?.totalOrders ? count * 100 / data.totalOrders : 0;
  const rates = { delivered, cancelled, returned, deliveredPct: pct(delivered),
    cancelledPct: pct(cancelled), returnedPct: pct(returned) };

  /* ---- export ---- */
  const exportCSV = () => {
    const header = ["Period (IST)", "Net revenue (INR)", "Retained orders"];
    const rows = trend.buckets.map((b) => [b.key, b.revenue.toFixed(2), b.orders]);
    const csv = [header, ...rows].map((r) => r.join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `sales-report-${rangeKey === "custom" ? `${startDate}_to_${endDate}` : rangeKey}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  /* ---- small UI pieces ---- */
  const Delta = ({ now, before }: { now: number; before?: number }) => {
    if (before === undefined || before === 0) return null;
    const pct = ((now - before) / before) * 100;
    const up = pct >= 0;
    return (
      <span
        className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
          up ? "text-emerald-600" : "text-red-500"
        }`}
      >
        {up ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
        {Math.abs(pct).toFixed(1)}% vs previous
      </span>
    );
  };

  const kpiCards = !cur ? [] : [
    {
      label: "Net Revenue",
      value: inr(cur.net),
      now: cur.net,
      before: prev?.net,
      highlight: true,
    },
    {
      label: "Retained orders",
      value: cur.orders.toLocaleString("en-IN"),
      now: cur.orders,
      before: prev?.orders,
    },
    {
      label: "Avg. Order Value",
      value: inr(cur.aov),
      now: cur.aov,
      before: prev?.aov,
    },
    {
      label: "Items Sold",
      value: cur.units.toLocaleString("en-IN"),
      now: cur.units,
      before: prev?.units,
    },
  ];


  return (
    <div className="flex min-h-screen bg-white">

      <main className="min-w-0 flex-1 px-4 py-8 sm:px-8 lg:px-10">
        {/* HEADER */}
        <div className="mb-7 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-3xl font-extrabold tracking-tight text-black">
              Sales Report
            </h1>
            <p className="mt-1.5 text-sm text-[#8a7568]">
              Order dates in IST · Net revenue includes delivery and excludes refunds and unresolved balances.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap rounded-xl border border-gray-200 bg-white p-1">
              {RANGES.map((r) => (
                <button
                  key={r.key}
                  onClick={() => {
                    if (rangeKey === r.key) return;
                    setRangeKey(r.key);
                  }}
                  className={`h-8 rounded-lg px-3 text-xs font-semibold transition ${
                    rangeKey === r.key
                      ? "bg-[#ff5a1f] text-white"
                      : "text-gray-600 hover:text-[#ff5a1f]"
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>

            <button
              onClick={refresh}
              disabled={loading}
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-gray-200 bg-white px-4 text-xs font-semibold text-gray-700 transition hover:border-[#ff5a1f] hover:text-[#ff5a1f] disabled:opacity-50"
            >
              <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
              Refresh
            </button>

            <button
              onClick={exportCSV}
              disabled={loading || trend.buckets.length === 0}
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-gray-900 px-4 text-xs font-semibold text-white transition hover:bg-[#ff5a1f] disabled:opacity-40"
            >
              <Download size={14} />
              Export
            </button>
          </div>
        </div>

        {/* CUSTOM DATE RANGE */}
        <div className="mb-6 flex flex-wrap items-end gap-4 rounded-2xl border border-gray-200 bg-white p-4">
          <div className="flex flex-col gap-1">
            <label htmlFor="sales-start" className="text-xs font-semibold text-gray-700">Start date</label>
            <input
              id="sales-start"
              type="date"
              value={all ? "" : startDate}
              max={today}
              onChange={(e) => {
                setStartDate(e.target.value);
                setEndDate(all ? today : endDate);
                setRangeKey("custom");
              }}
              className="h-10 rounded-xl border border-gray-200 bg-white px-3 text-sm text-gray-700 outline-none focus:border-[#ff5a1f]"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="sales-end" className="text-xs font-semibold text-gray-700">End date</label>
            <input
              id="sales-end"
              type="date"
              value={all ? "" : endDate}
              min={all ? undefined : startDate}
              max={today}
              onChange={(e) => {
                setStartDate(all ? e.target.value : startDate);
                setEndDate(e.target.value);
                setRangeKey("custom");
              }}
              className="h-10 rounded-xl border border-gray-200 bg-white px-3 text-sm text-gray-700 outline-none focus:border-[#ff5a1f]"
            />
          </div>
          <button
            type="button"
            onClick={() => {
              setStartDate(startDate || today);
              setEndDate(all ? today : endDate);
              setRangeKey("custom");
            }}
            className={`h-10 rounded-xl px-4 text-xs font-semibold ${rangeKey === "custom" ? "bg-[#ff5a1f] text-white" : "border border-gray-200 text-gray-700 hover:text-[#ff5a1f]"}`}
          >
            Custom range
          </button>
        </div>

        {loading && <SalesSkeleton />}

        {!loading && error && (
          <div className="rounded-2xl border border-gray-200 py-16 text-center">
            <p className="text-sm font-semibold text-gray-800">
              Couldn't load sales data
            </p>
            <p className="mt-1 text-xs text-gray-400">{error}</p>
            <button
              onClick={refresh}
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-gray-900 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#ff5a1f]"
            >
              <RefreshCw size={14} />
              Try again
            </button>
          </div>
        )}

        {data && cur && (
          <>
            {/* KPI CARDS */}
            <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
              {kpiCards.map((c) => (
                <div
                  key={c.label}
                  className={`rounded-2xl border px-5 py-4 ${
                    c.highlight
                      ? "border-orange-100 bg-[#fff8f5]"
                      : "border-gray-200 bg-white"
                  }`}
                >
                  <p className="text-xs text-[#8a7568]">{c.label}</p>
                  <p className="mt-1 text-3xl font-extrabold tracking-tight text-black">
                    {c.value}
                  </p>
                  <div className="mt-1 min-h-[16px]">
                    <Delta now={c.now} before={c.before} />
                  </div>
                </div>
              ))}
            </div>

            {data.issues.length > 0 && (
              <details className="mb-6 text-sm text-gray-700">
                <summary className="cursor-pointer font-semibold">Orders needing reconciliation</summary>
                {data.issues.map(issue => (
                  <p key={issue.reason} className="mt-2 break-words">
                    {issue.reason} · {issue.count} · Example #{issue.example}
                  </p>
                ))}
              </details>
            )}
            {/* REVENUE TREND */}
            <div className="mb-6 rounded-2xl border border-gray-200 bg-white p-5 sm:p-6">
              <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-extrabold text-black">
                    Revenue trend
                  </h2>
                  <p className="text-xs text-[#8a7568]">
                    Net revenue per {trend.unit}
                  </p>
                </div>

                <div className="flex flex-wrap gap-6 text-right">
                  {Object.entries({
                    "Gross sales": cur.gross,
                    "Coupon discounts": cur.discounts,
                    "Delivery charged": cur.delivery,
                    "Collected before refunds": cur.collected,
                    Refunds: cur.refunds,
                    ...(cur.excluded ? { "Excluded pending review": cur.excluded } : {}),
                    "Net sales excl. delivery": cur.netSales,
                  }).map(([label, amount]) => (
                    <div key={label}>
                      <p className="text-[11px] text-[#8a7568]">{label}</p>
                      <p className="text-sm font-extrabold text-black">{inr(amount)}</p>
                    </div>
                  ))}
                  {bestBucket && bestBucket.revenue > 0 && (
                    <div>
                      <p className="text-[11px] text-[#8a7568]">Best {trend.unit}</p>
                      <p className="text-sm font-extrabold text-emerald-600">
                        {bestBucket.label} · {inr(bestBucket.revenue)}
                      </p>
                    </div>
                  )}
                </div>
              </div>

              <div className="overflow-x-auto">
                <div
                  className="flex h-56 items-end gap-1.5"
                  style={{ minWidth: Math.max(trend.buckets.length * 22, 320) }}
                >
                  {trend.buckets.map((b, i) => {
                    const h = (b.revenue / maxBucket) * 100;
                    const showLabel =
                      trend.buckets.length <= 12 ||
                      i % Math.ceil(trend.buckets.length / 10) === 0;
                    return (
                      <div
                        key={b.key}
                        className="group relative flex h-full flex-1 flex-col justify-end"
                      >
                        <div className="pointer-events-none absolute -top-1 left-1/2 z-10 hidden -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-lg bg-gray-900 px-2.5 py-1.5 text-[11px] text-white shadow group-hover:block">
                          <p className="font-bold">{b.label}</p>
                          <p>
                            {inr(b.revenue)} · {b.orders} orders
                          </p>
                        </div>
                        <div
                          className={`w-full rounded-t-md transition ${b.revenue > 0 ? "bg-[#ff5a1f]/80 group-hover:bg-[#ff5a1f]" : "bg-gray-200"}`}
                          style={{
                            height: b.revenue > 0 ? `${Math.max(h, 2)}%` : "2px",
                          }}
                        />
                        <p className="mt-2 h-4 truncate text-center text-[10px] text-[#8a7568]">
                          {showLabel ? b.label : ""}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* HEALTH + PAYMENT */}
            <div className="mb-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="rounded-2xl border border-gray-200 bg-white p-5 sm:p-6">
                <h2 className="mb-4 text-sm font-extrabold text-black">
                  Order health
                </h2>
                <p className="mb-4 text-xs text-gray-600">
                  <span className="block">Placed orders by order date · {data.pendingPayments ?? 0} pending payments excluded</span>
                  {data.returnRequests.total} return requests filed in this period · {data.returnRequests.completed} completed
                </p>

                <div className="space-y-4">
                  {[
                    {
                      label: "Delivered",
                      pct: rates.deliveredPct,
                      count: rates.delivered,
                      bar: "bg-emerald-500",
                    },
                    {
                      label: "Cancelled",
                      pct: rates.cancelledPct,
                      count: rates.cancelled,
                      bar: "bg-red-500",
                    },
                    {
                      label: "Returned orders by order date",
                      pct: rates.returnedPct,
                      count: rates.returned,
                      bar: "bg-amber-500",
                    },
                  ].map((r) => (
                    <div key={r.label}>
                      <div className="mb-1 flex justify-between text-xs">
                        <span className="font-medium text-gray-700">
                          {r.label}
                        </span>
                        <span className="font-bold text-black">
                          {r.pct.toFixed(1)}%{" "}
                          <span className="font-normal text-[#8a7568]">
                            ({r.count})
                          </span>
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-gray-100">
                        <div
                          className={`h-2 rounded-full ${r.bar}`}
                          style={{ width: `${Math.min(r.pct, 100)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>

              </div>

              <div className="rounded-2xl border border-gray-200 bg-white p-5 sm:p-6">
                <h2 className="mb-4 text-sm font-extrabold text-black">
                  Net revenue by payment method
                </h2>

                <div className="space-y-4">
                  {paymentMix.map((p) => {
                    const pct = cur.net ? (p.revenue / cur.net) * 100 : 0;
                    return (
                      <div key={p.name}>
                        <div className="mb-1 flex justify-between text-xs">
                          <span className="font-medium text-gray-700">
                            {p.name}
                          </span>
                          <span className="font-bold text-black">
                            {inr(p.revenue)}{" "}
                            <span className="font-normal text-[#8a7568]">
                              ({pct.toFixed(0)}% · {p.orders} order{p.orders === 1 ? "" : "s"})
                            </span>
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-gray-100">
                          <div
                            className="h-2 rounded-full bg-gray-900"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="mt-5 grid grid-cols-2 gap-3">
                  <div className="rounded-xl bg-[#f6f4f2] px-4 py-3">
                    <p className="text-[11px] text-[#8a7568]">Unique customers</p>
                    <p className="text-lg font-extrabold text-black">
                      {repeatCustomers.total}
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#f6f4f2] px-4 py-3">
                    <p className="text-[11px] text-[#8a7568]">Repeat buyers</p>
                    <p className="text-lg font-extrabold text-black">
                      {repeatCustomers.pct.toFixed(0)}%
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* WEEKDAYS + TOP CUSTOMERS */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="rounded-2xl border border-gray-200 bg-white p-5 sm:p-6">
                <h2 className="mb-1 text-sm font-extrabold text-black">
                  Sales by day of week
                </h2>
                <p className="mb-4 text-xs text-[#8a7568]">
                  See which days bring in the most revenue.
                </p>

                <div className="flex h-40 items-end gap-2">
                  {weekdays.map((w) => (
                    <div
                      key={w.d}
                      className="group relative flex h-full flex-1 flex-col justify-end"
                    >
                      <div className="pointer-events-none absolute -top-1 left-1/2 z-10 hidden -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-lg bg-gray-900 px-2.5 py-1.5 text-[11px] text-white shadow group-hover:block">
                        {inr(w.revenue)} · {w.orders} orders
                      </div>
                      <div
                        className={`w-full rounded-t-md transition ${
                          w.revenue === maxWeekday
                            ? "bg-[#ff5a1f]"
                            : "bg-gray-300 group-hover:bg-[#ff5a1f]/70"
                        }`}
                        style={{
                          height: w.revenue > 0 ? `${Math.max((w.revenue / maxWeekday) * 100, 3)}%` : "2px",
                        }}
                      />
                      <p className="mt-2 text-center text-[10px] font-medium text-[#8a7568]">
                        {w.d}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl border border-gray-200 bg-white p-5 sm:p-6">
                <h2 className="mb-4 text-sm font-extrabold text-black">
                  Top customers
                </h2>

                {topCustomers.length === 0 ? (
                  <p className="text-xs text-gray-400">0 customers in this period.</p>
                ) : (
                  <ul className="divide-y divide-gray-100">
                    {topCustomers.map((c, i) => (
                      <li
                        key={(c.email || c.name) + i}
                        className="flex items-center gap-3 py-3"
                      >
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#fff1eb] text-xs font-bold text-[#ff5a1f]">
                          {i + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-semibold text-black">
                            {c.name}
                          </p>
                          {c.email && (
                            <p className="truncate text-[11px] text-[#8a7568]">
                              {c.email}
                            </p>
                          )}
                        </div>
                        <div className="text-right">
                          <p className="text-xs font-extrabold text-black">
                            {inr(c.revenue)}
                          </p>
                          <p className="text-[11px] text-[#8a7568]">
                            {c.orders} order{c.orders > 1 ? "s" : ""}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  );
};

export default Sales;