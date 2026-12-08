const Skeleton = ({ className = "" }: { className?: string }) => (
  <div className={`rounded-md bg-gray-200 ${className}`} />
);

const SalesSkeleton = () => {
  const barHeights = [35, 60, 45, 80, 55, 90, 40, 70, 50, 85, 65, 45];

  return (
    <div
      className="motion-safe:animate-pulse"
      role="status"
      aria-label="Loading sales report"
      aria-busy="true"
    >
      {/* KPI Cards */}
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div
            key={i}
            className="rounded-2xl border border-gray-200 bg-white px-5 py-4"
          >
            <Skeleton className="h-3 w-24 max-w-full" />
            <Skeleton className="mt-3 h-8 w-28 max-w-full" />
            <Skeleton className="mt-3 h-3 w-20 max-w-full" />
          </div>
        ))}
      </div>

      {/* Revenue Trend */}
      <div className="mb-6 rounded-2xl border border-gray-200 bg-white p-5 sm:p-6">
        <div className="mb-5 flex flex-wrap justify-between gap-4">
          <div>
            <Skeleton className="h-5 w-32" />
            <Skeleton className="mt-2 h-3 w-24" />
          </div>

          <div className="flex gap-6">
            {[1, 2].map((item) => (
              <div key={item}>
                <Skeleton className="h-3 w-16" />
                <Skeleton className="mt-2 h-5 w-20" />
              </div>
            ))}
          </div>
        </div>

        <div className="flex h-56 items-end gap-2">
          {barHeights.map((height, i) => (
            <div
              key={i}
              className="flex h-full flex-1 flex-col justify-end"
            >
              <div
                className="w-full rounded-t-md bg-gray-200"
                style={{ height: `${height}%` }}
              />
              <Skeleton className="mx-auto mt-2 h-3 w-3/4" />
            </div>
          ))}
        </div>
      </div>

      {/* Order Health and Payment Mix */}
      <div className="mb-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
        {[1, 2].map((item) => (
          <div
            key={item}
            className="rounded-2xl border border-gray-200 bg-white p-5 sm:p-6"
          >
            <Skeleton className="mb-5 h-4 w-32" />

            <div className="space-y-5">
              {[1, 2, 3].map((row) => (
                <div key={row}>
                  <div className="mb-2 flex justify-between">
                    <Skeleton className="h-3 w-20" />
                    <Skeleton className="h-3 w-14" />
                  </div>
                  <Skeleton className="h-2 w-full rounded-full" />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* Weekday Sales and Top Customers */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Weekday Sales */}
        <div className="rounded-2xl border border-gray-200 bg-white p-5 sm:p-6">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="mb-4 mt-2 h-3 w-48 max-w-full" />

          <div className="flex h-40 items-end gap-2">
            {[45, 75, 35, 90, 60, 80, 50].map((height, i) => (
              <div
                key={i}
                className="flex h-full flex-1 flex-col justify-end"
              >
                <div
                  className="w-full rounded-t-md bg-gray-200"
                  style={{ height: `${height}%` }}
                />
                <Skeleton className="mx-auto mt-2 h-3 w-6" />
              </div>
            ))}
          </div>
        </div>

        {/* Top Customers */}
        <div className="rounded-2xl border border-gray-200 bg-white p-5 sm:p-6">
          <Skeleton className="mb-4 h-4 w-32" />

          <div className="divide-y divide-gray-100">
            {Array.from({ length: 5 }, (_, i) => (
              <div key={i} className="flex items-center gap-3 py-3">
                <Skeleton className="h-8 w-8 shrink-0 rounded-full" />

                <div className="min-w-0 flex-1 space-y-2">
                  <Skeleton className="h-3 w-28 max-w-full" />
                  <Skeleton className="h-2.5 w-36 max-w-full" />
                </div>

                <div className="space-y-2">
                  <Skeleton className="h-3 w-16" />
                  <Skeleton className="ml-auto h-2.5 w-12" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export default SalesSkeleton;