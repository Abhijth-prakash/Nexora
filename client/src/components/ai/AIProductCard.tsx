import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, ImageOff, Star } from "lucide-react";
import type { AIProductCardData } from "../../utils/baseTypes";

const formatPrice = (price: number) => new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2,
  minimumFractionDigits: 0,
}).format(price);

const AIProductCard = ({ product }: { product: AIProductCardData }) => {
  const [failedImage, setFailedImage] = useState<string | null>(null);
  const image = product.image;
  // Build the internal route from a server-supplied ID, not model-generated text.
  const productPath = `/product/${product.productId}`;

  return (
    <article className="flex w-[180px] sm:w-[195px] shrink-0 snap-start flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#18181b] transition hover:border-violet-500/40">
      <Link to={productPath} className="block" aria-label={`View ${product.name}`}>
        <div className="aspect-square w-full overflow-hidden bg-white">
          {image && failedImage !== image ? (
            <img
              src={image}
              alt={product.name}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              onError={() => setFailedImage(image)}
              className="h-full w-full object-contain p-3"
            />
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-2 bg-zinc-800 text-zinc-400">
              <ImageOff size={26} />
              <span className="text-xs">Image unavailable</span>
            </div>
          )}
        </div>
      </Link>

      <div className="flex flex-1 flex-col gap-2 p-3">
        <p className="truncate text-xs text-gray-400">{product.brand}</p>
        <Link to={productPath} className="line-clamp-2 min-h-[2.5rem] text-sm font-semibold leading-5 text-white hover:text-violet-300" title={product.name}>
          {product.name}
        </Link>

        <div className="flex flex-wrap items-baseline gap-1">
          {product.priceFrom && <span className="text-xs text-gray-400">From</span>}
          <span className="text-base font-bold text-white">{formatPrice(product.price)}</span>
        </div>

        <div className="flex min-h-5 items-center gap-1.5 text-xs">
          {product.reviewCount > 0 ? (
            <>
              <Star size={13} className="fill-amber-400 text-amber-400" />
              <span className="text-gray-200">{product.rating.toFixed(1)}</span>
              <span className="text-gray-500">({product.reviewCount})</span>
            </>
          ) : (
            <span className="text-gray-500">No reviews yet</span>
          )}
        </div>

        <span className={`text-xs font-medium ${product.available ? 'text-emerald-400' : 'text-gray-400'}`}>
          {product.available ? 'In stock' : 'Out of stock'}
        </span>

        <Link
          to={productPath}
          className="mt-auto flex items-center justify-center gap-1.5 rounded-lg bg-violet-600 px-2 py-2 text-xs font-semibold text-white transition hover:bg-violet-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-400"
        >
          View product <ArrowUpRight size={13} />
        </Link>
      </div>
    </article>
  );
};

export default AIProductCard;
