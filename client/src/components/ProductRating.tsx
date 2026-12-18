export default function ProductRating({ rating, count }: { rating: number; count: number }) {
  if (!(count > 0)) return <span className="text-xs text-gray-500">No reviews yet</span>;
  const average = Math.min(5, Math.max(0, rating || 0));
  const filled = Math.round(average);
  return (
    <span className="inline-flex items-center gap-1 text-xs text-red-500" aria-label={`Rated ${average.toFixed(1)} out of 5 from ${count} reviews`}>
      <span aria-hidden="true">{'★'.repeat(filled)}<span className="text-gray-300">{'★'.repeat(5 - filled)}</span></span>
      <span className="text-gray-500">({count})</span>
    </span>
  );
}
