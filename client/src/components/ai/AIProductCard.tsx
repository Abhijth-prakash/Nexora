import WishlistButton from "../WishlistButton";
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
    <article className="relative flex w-[155px] max-w-full sm:w-[175px] shrink-0 snap-start flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white transition hover:border-[#ff624d]">
      <div className="absolute right-2 top-2">
        <WishlistButton productId={product.productId} name={product.name} />
      </div>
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
            <div className="flex h-full flex-col items-center justify-center gap-2 bg-[#f7f6f5] text-gray-500">
              <ImageOff size={26} />
              <span className="text-xs">Image unavailable</span>
            </div>
          )}
        </div>
      </Link>

      <div className="flex flex-1 flex-col gap-2 p-3">
        <p className="truncate text-xs text-gray-500">{product.brand}</p>
        <Link to={productPath} className="line-clamp-2 min-h-[2.5rem] text-sm font-semibold leading-5 text-gray-900 hover:text-[#d64432]" title={product.name}>
          {product.name}
        </Link>

        <div className="flex flex-wrap items-baseline gap-1">
          {product.priceFrom && <span className="text-xs text-gray-500">From</span>}
          <span className="text-base font-bold text-gray-900">{formatPrice(product.price)}</span>
        </div>

        <div className="flex min-h-5 items-center gap-1.5 text-xs">
          {product.reviewCount > 0 ? (
            <>
              <Star size={13} className="fill-[#ff624d] text-[#ff624d]" />
              <span className="text-gray-700">{product.rating.toFixed(1)}</span>
              <span className="text-gray-500">({product.reviewCount})</span>
            </>
          ) : (
            <span className="text-gray-500">No reviews yet</span>
          )}
        </div>

        <span className={`text-xs font-medium ${product.available ? 'text-green-700' : 'text-gray-500'}`}>
          {product.available ? 'In stock' : 'Out of stock'}
        </span>

        <Link
          to={productPath}
          className="mt-auto flex items-center justify-center gap-1.5 rounded-lg bg-[#ff624d] px-2 py-2 text-xs font-semibold text-white transition hover:bg-[#ed5744] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ff624d]"
        >
          View product <ArrowUpRight size={13} />
        </Link>
      </div>
    </article>
  );
};

export default AIProductCard;
