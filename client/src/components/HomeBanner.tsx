import { BannerSkeleton } from "../loading/skeleton"

import { useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
} from "lucide-react";

import {
  useAppDispatch,
  useAppSelector,
} from "../redux/hooks";

import { getVisibleBanners } from "../redux/features/bannerSlice";

const AUTO_SLIDE_INTERVAL = 4000;

const arrowStyle = "flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-gray-800 transition hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-orange-500 max-md:[&>svg]:size-4 md:absolute md:top-1/2 md:z-10 md:size-12 md:-translate-y-1/2 md:border md:border-white/60 md:bg-white/90 md:shadow-md md:backdrop-blur-sm md:hover:scale-105 md:hover:bg-white";

const HomeBanner = () => {
  const dispatch = useAppDispatch();

  const { items, status } = useAppSelector(
    (state) => state.banners
  );

  const currentDot = useRef<HTMLButtonElement>(null);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isHovered, setIsHovered] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const [isPaused, setIsPaused] = useState(false);

  const [brokenImages, setBrokenImages] = useState<
    Record<string, boolean>
  >({});

  // Fetch visible banners
  useEffect(() => {
    void dispatch(getVisibleBanners());
  }, [dispatch]);

  // Exclude broken images
  const banners = items.filter(
    (banner) =>
      banner.image?.url &&
      !brokenImages[banner.image.url]
  );

  const totalBanners = banners.length;

  const currentIndex = Math.min(
    activeIndex,
    Math.max(0, totalBanners - 1)
  );

  // Scroll only the indicator strip, never the document, during autoplay.
  useEffect(() => {
    const dot = currentDot.current;
    const strip = dot?.parentElement;
    if (!dot || !strip || strip.scrollWidth <= strip.clientWidth) return;
    strip.scrollLeft = dot.offsetLeft - (strip.clientWidth - dot.offsetWidth) / 2;
  }, [currentIndex, totalBanners]);

  // Automatic carousel
  useEffect(() => {
    if (
      totalBanners <= 1 ||
      status !== "ready" ||
      isHovered ||
      isFocused ||
      isPaused
    ) {
      return;
    }

    const interval = window.setInterval(() => {
      setActiveIndex(
        (previous) => (previous + 1) % totalBanners
      );
    }, AUTO_SLIDE_INTERVAL);

    return () => window.clearInterval(interval);
  }, [
    totalBanners,
    status,
    isHovered,
    isFocused,
    isPaused,
    activeIndex,
  ]);

  // Previous banner
  const previousBanner = () => {
    setActiveIndex(
      (currentIndex - 1 + totalBanners) % totalBanners
    );
  };

  // Next banner
  const nextBanner = () => {
    setActiveIndex(
      (currentIndex + 1) % totalBanners
    );
  };

  // Loading skeleton
  if (status === "idle" || status === "loading") {
    return <BannerSkeleton />;
  }

  // Do not show static content if banners are unavailable
  if (status === "error" || totalBanners === 0) {
    return null;
  }

  return (
    <section
      aria-label="Featured promotions"
      aria-roledescription="carousel"
      className="group relative w-full overflow-hidden bg-white"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onFocusCapture={() => setIsFocused(true)}
      onBlurCapture={(event) => {
        if (
          !event.currentTarget.contains(event.relatedTarget)
        ) {
          setIsFocused(false);
        }
      }}
      onKeyDown={(event) => {
        if (totalBanners <= 1) return;

        if (event.key === "ArrowLeft") {
          event.preventDefault();
          previousBanner();
        }

        if (event.key === "ArrowRight") {
          event.preventDefault();
          nextBanner();
        }
      }}
    >
      {/* Banner Slides */}
      <div
        onTouchStart={({ touches }) => {
          swipe.current = touches.length === 1
            ? { x: touches[0].clientX, y: touches[0].clientY }
            : null;
        }}
        onTouchCancel={() => { swipe.current = null; }}
        onTouchEnd={({ changedTouches }) => {
          const start = swipe.current;
          swipe.current = null;
          if (!start || totalBanners < 2) return;
          const dx = changedTouches[0].clientX - start.x;
          const dy = changedTouches[0].clientY - start.y;
          if (Math.abs(dx) < 40 || Math.abs(dx) <= Math.abs(dy)) return;
          if (dx < 0) nextBanner();
          else previousBanner();
        }}
        className="flex w-full touch-pan-y touch-pinch-zoom motion-safe:transition-transform motion-safe:duration-700 motion-safe:ease-in-out"
        style={{
          transform: `translateX(-${currentIndex * 100}%)`,
        }}
      >
        {banners.map((banner, index) => (
          <div
            key={banner._id}
            aria-hidden={index !== currentIndex}
            className="w-full shrink-0 max-md:relative max-md:overflow-hidden max-md:bg-neutral-100"
          >
            {/* Fill the taller phone frame without cropping the promotional artwork. */}
            <img
              aria-hidden="true"
              alt=""
              src={banner.image.url}
              loading="lazy"
              draggable={false}
              className="pointer-events-none absolute inset-0 size-full scale-110 object-cover opacity-50 blur-xl md:hidden"
            />
            <img
              src={banner.image.url}
              alt={banner.title}
              draggable={false}
              loading={index === 0 ? "eager" : "lazy"}
              fetchPriority={
                index === 0 ? "high" : "auto"
              }
              onError={() =>
                setBrokenImages((previous) => ({
                  ...previous,
                  [banner.image.url]: true,
                }))
              }
              className="w-full select-none object-contain max-md:relative max-md:h-[clamp(220px,62vw,280px)] md:aspect-[3/1]"
            />
          </div>
        ))}
      </div>

      {/* Navigation Controls */}
      {totalBanners > 1 && (
        <div className="flex items-center justify-center px-2 md:contents">
          {/* Previous */}
          <button
            type="button"
            aria-label="Previous banner"
            onClick={previousBanner}
            className={`${arrowStyle} order-1 md:left-6`}
          >
            <ChevronLeft
              size={24}
              strokeWidth={1.8}
            />
          </button>

          {/* Next */}
          <button
            type="button"
            aria-label="Next banner"
            onClick={nextBanner}
            className={`${arrowStyle} order-3 md:right-6`}
          >
            <ChevronRight
              size={24}
              strokeWidth={1.8}
            />
          </button>

          {/* Carousel Indicators */}
          <div className="relative order-2 flex min-w-0 items-center overflow-x-auto [scrollbar-width:none] md:absolute md:bottom-5 md:left-1/2 md:z-10 md:max-w-1/2 md:-translate-x-1/2 md:gap-2 md:rounded-full md:bg-black/20 md:px-3 md:py-2 md:backdrop-blur-sm">
            {banners.map((banner, index) => (
              <button
                key={banner._id}
                type="button"
                ref={index === currentIndex ? currentDot : null}
                aria-label={`Go to banner ${index + 1}`}
                aria-current={
                  index === currentIndex
                    ? "true"
                    : undefined
                }
                onClick={() => setActiveIndex(index)}
                className="flex h-11 w-7 shrink-0 cursor-pointer items-center justify-center focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-orange-500 md:size-auto"
              >
                <span className={`h-1.5 rounded-full transition-all duration-300 md:h-2 ${
                  currentIndex === index
                    ? "w-3 bg-[#ff624d] md:w-7"
                    : "w-1.5 bg-gray-400 md:w-2 md:bg-white/70 md:hover:bg-white"
                }`} />
              </button>
            ))}
          </div>

          {/* Pause / Play */}
          <button
            type="button"
            aria-label={
              isPaused
                ? "Play automatic slideshow"
                : "Pause automatic slideshow"
            }
            onClick={() =>
              setIsPaused((previous) => !previous)
            }
            className="order-4 flex size-11 max-md:[&>svg]:size-3 shrink-0 cursor-pointer items-center justify-center rounded-full text-gray-800 transition hover:bg-gray-100 md:absolute md:bottom-5 md:right-6 md:z-10 md:size-8 md:bg-black/25 md:text-white md:backdrop-blur-sm md:hover:bg-black/50"
          >
            {isPaused ? (
              <Play size={14} />
            ) : (
              <Pause size={14} />
            )}
          </button>
        </div>
      )}
    </section>
  );
};

export default HomeBanner;
