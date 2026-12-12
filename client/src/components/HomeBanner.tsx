import { useLayoutEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Link } from "react-router-dom";
import { useAppDispatch, useAppSelector } from "../redux/hooks";
import { getVisibleBanners } from "../redux/features/bannerSlice";

const FallbackHero = () => (
  <section className="w-full bg-white">
    <div className="grid w-full items-center gap-10 px-6 py-12 lg:grid-cols-2 lg:px-16 lg:py-16">
      <div className="flex h-64 flex-col justify-center">
        <p className="text-xs font-bold uppercase tracking-wider text-[#ff624d]">Trending Now</p>
        <h1 className="mt-3 text-4xl font-extrabold leading-tight text-gray-900 sm:text-5xl">Discover Products<br />You'll Love</h1>
        <p className="mt-4 max-w-sm text-sm text-gray-500">Shop the latest trending products curated for modern lifestyles.</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link to="/" className="rounded-md bg-[#ff624d] px-6 py-3 text-xs font-semibold text-white transition hover:bg-[#ed5744]">Shop Now →</Link>
          <Link to="/" className="rounded-md border border-gray-300 bg-white px-6 py-3 text-xs font-semibold text-gray-900 transition hover:bg-gray-50">Explore Collection</Link>
        </div>
        <p className="mt-6 text-xs text-gray-400">Loved by 50,000+ customers worldwide</p>
      </div>
      <div className="relative mx-auto flex h-80 w-full max-w-md items-center justify-center lg:h-96">
        <div className="absolute h-64 w-64 rounded-full bg-[#ffd9d1] lg:h-80 lg:w-80" />
        <div className="absolute h-52 w-52 rounded-full bg-[#ff8a75] lg:h-64 lg:w-64" />
        <div className="absolute left-0 top-6 rounded-lg bg-white px-3 py-2 shadow-md">
          <p className="text-xs font-semibold text-gray-900">Air Max 270</p><p className="text-[10px] text-gray-400">$129.99</p>
        </div>
        <div className="absolute right-0 top-10 rounded-lg bg-white px-3 py-2 shadow-md">
          <p className="text-xs font-semibold text-gray-900">Smart Watch</p><p className="text-[10px] text-gray-400">$199.99</p>
        </div>
        <div className="absolute bottom-10 left-2 rounded-lg bg-white px-3 py-2 shadow-md">
          <p className="text-xs font-semibold text-gray-900">Wireless Headphones</p><p className="text-[10px] text-gray-400">$99.99</p>
        </div>
        <div className="absolute bottom-4 right-2 rounded-lg bg-white px-3 py-2 shadow-md">
          <p className="text-xs font-semibold text-gray-900">Water Bottle</p><p className="text-[10px] text-gray-400">$24.99</p>
        </div>
      </div>
    </div>
  </section>
);

const HomeBanner = () => {
  const dispatch = useAppDispatch();
  const { items, status } = useAppSelector(state => state.banners);
  const [index, setIndex] = useState(0);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

  useLayoutEffect(() => {
    void dispatch(getVisibleBanners());
  }, [dispatch]);

  const banners = items.filter(item => !brokenImages[item.image.url]);
  const current = Math.min(index, banners.length - 1);
  const banner = status === "ready" ? banners[current] : undefined;

  if (!banner) {
    const loading = status === "idle" || status === "loading";
    return <div aria-busy={loading}>
      {loading && <p role="status" className="sr-only">Loading featured banners</p>}
      <FallbackHero />
    </div>;
  }

  const move = (direction: number) => {
    setIndex((current + direction + banners.length) % banners.length);
  };

  return (
    <section aria-label="Featured banners" aria-roledescription={banners.length > 1 ? "carousel" : undefined}
      className="grid w-full items-center gap-10 bg-white px-6 py-12 lg:grid-cols-2 lg:px-16 lg:py-16">
      <div className="flex h-64 min-w-0 flex-col justify-center">
        <h1 aria-live="polite" aria-atomic="true"
          className="wrap-break-word text-3xl font-extrabold leading-tight text-gray-900 sm:text-4xl lg:text-5xl">
          {banner.title}
        </h1>
        {banners.length > 1 && <div className="mt-5 flex items-center gap-3">
          <button type="button" aria-label="Previous banner" onClick={() => move(-1)}
            className="grid size-11 place-items-center rounded-full border border-gray-300 hover:bg-gray-100 focus-visible:outline-2">
            <ChevronLeft aria-hidden="true" />
          </button>
          <span aria-live="polite" className="text-sm text-gray-600">{current + 1} of {banners.length}</span>
          <button type="button" aria-label="Next banner" onClick={() => move(1)}
            className="grid size-11 place-items-center rounded-full border border-gray-300 hover:bg-gray-100 focus-visible:outline-2">
            <ChevronRight aria-hidden="true" />
          </button>
        </div>}
      </div>
      <div className="relative h-80 w-full overflow-hidden rounded-xl bg-[#fff0ed] lg:h-96">
        <img key={banner._id} src={banner.image.url} alt="" fetchPriority="high"
          onError={() => setBrokenImages(previous => ({ ...previous, [banner.image.url]: true }))}
          className="absolute inset-0 h-full w-full object-contain" />
      </div>
    </section>
  );
};

export default HomeBanner;
