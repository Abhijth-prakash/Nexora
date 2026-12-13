
import { useEffect, useState } from "react";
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

const HomeBanner = () => {
  const dispatch = useAppDispatch();

  const { items, status } = useAppSelector(
    (state) => state.banners
  );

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
    return (
      <section
        aria-busy="true"
        aria-label="Loading banners"
        className="w-full bg-white"
      >
        <div className="aspect-[3/1] w-full animate-pulse bg-gray-100" />
      </section>
    );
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
        className="flex w-full motion-safe:transition-transform motion-safe:duration-700 motion-safe:ease-in-out"
        style={{
          transform: `translateX(-${currentIndex * 100}%)`,
        }}
      >
        {banners.map((banner, index) => (
          <div
            key={banner._id}
            aria-hidden={index !== currentIndex}
            className="w-full shrink-0"
          >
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
              className="aspect-[3/1] w-full select-none object-contain"
            />
          </div>
        ))}
      </div>

      {/* Navigation Controls */}
      {totalBanners > 1 && (
        <>
          {/* Previous */}
          <button
            type="button"
            aria-label="Previous banner"
            onClick={previousBanner}
            className="absolute left-3 top-1/2 z-10 flex h-9 w-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-white/60 bg-white/90 text-gray-800 shadow-md backdrop-blur-sm transition hover:scale-105 hover:bg-white focus-visible:outline-2 focus-visible:outline-orange-500 sm:left-6 sm:h-12 sm:w-12"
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
            className="absolute right-3 top-1/2 z-10 flex h-9 w-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-white/60 bg-white/90 text-gray-800 shadow-md backdrop-blur-sm transition hover:scale-105 hover:bg-white focus-visible:outline-2 focus-visible:outline-orange-500 sm:right-6 sm:h-12 sm:w-12"
          >
            <ChevronRight
              size={24}
              strokeWidth={1.8}
            />
          </button>

          {/* Carousel Indicators */}
          <div className="absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 items-center gap-2 rounded-full bg-black/20 px-3 py-2 backdrop-blur-sm sm:bottom-5">
            {banners.map((banner, index) => (
              <button
                key={banner._id}
                type="button"
                aria-label={`Go to banner ${index + 1}`}
                aria-current={
                  index === currentIndex
                    ? "true"
                    : undefined
                }
                onClick={() => setActiveIndex(index)}
                className={`h-2 cursor-pointer rounded-full transition-all duration-300 focus-visible:outline-2 focus-visible:outline-white ${
                  currentIndex === index
                    ? "w-7 bg-[#ff624d]"
                    : "w-2 bg-white/70 hover:bg-white"
                }`}
              />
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
            className="absolute bottom-3 right-3 z-10 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-black/25 text-white backdrop-blur-sm transition hover:bg-black/50 sm:bottom-5 sm:right-6"
          >
            {isPaused ? (
              <Play size={14} />
            ) : (
              <Pause size={14} />
            )}
          </button>
        </>
      )}
    </section>
  );
};

export default HomeBanner;
