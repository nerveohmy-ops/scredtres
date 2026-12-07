import React, { useState, useEffect, useRef, memo } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import logoImg from '../assets/logo.png';
import { haptic } from '../utils/telegram';

function HeroBanner({ bannerImages = [], onExploreCatalog }) {
  const slides = Array.isArray(bannerImages)
    ? bannerImages.filter((src) => typeof src === 'string' && src.trim().length > 0)
    : [];

  const [activeIndex, setActiveIndex] = useState(0);
  const [brokenSlides, setBrokenSlides] = useState({});
  const touchStartXRef = useRef(null);

  useEffect(() => {
    setBrokenSlides({});
    setActiveIndex((prev) => (slides.length > 0 ? Math.min(prev, slides.length - 1) : 0));
  }, [slides.length]);

  useEffect(() => {
    if (slides.length <= 1) return undefined;
    const timer = setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % slides.length);
    }, 5000);
    return () => clearInterval(timer);
  }, [slides.length, activeIndex]);

  const stepSlide = (delta) => {
    if (slides.length <= 1) return;
    haptic.select();
    setActiveIndex((prev) => (prev + delta + slides.length) % slides.length);
  };

  const handleTouchStart = (e) => {
    touchStartXRef.current = e.touches?.[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e) => {
    if (touchStartXRef.current === null || slides.length <= 1) return;
    const endX = e.changedTouches?.[0]?.clientX;
    if (typeof endX !== 'number') return;
    const dx = endX - touchStartXRef.current;
    touchStartXRef.current = null;
    if (Math.abs(dx) >= 36) {
      stepSlide(dx < 0 ? 1 : -1);
    }
  };

  return (
    <section className="max-w-6xl mx-auto px-3.5 sm:px-4 pt-1.5 pb-1">
      <div
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className="relative w-full h-[184px] sm:h-[260px] md:h-[310px] rounded-[22px] sm:rounded-[26px] overflow-hidden bg-[#121215] group select-none"
      >
        {slides.length > 0 ? (
          <>
            <div
              className="flex h-full transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform"
              style={{ transform: `translate3d(-${activeIndex * 100}%, 0, 0)` }}
            >
              {slides.map((src, idx) => (
                <div key={`${idx}-${src.slice(0, 32)}`} className="w-full h-full shrink-0 bg-[#121215]">
                  {!brokenSlides[idx] ? (
                    <img
                      src={src}
                      alt={`Баннер ${idx + 1}`}
                      loading={idx === 0 ? 'eager' : 'lazy'}
                      decoding="async"
                      onError={() => setBrokenSlides((prev) => ({ ...prev, [idx]: true }))}
                      className="w-full h-full object-cover object-center block"
                    />
                  ) : (
                    <div className="w-full h-full studio-stage flex items-center justify-center">
                      <img
                        src={logoImg}
                        alt="SCREDTRES"
                        className="w-40 opacity-25 object-contain"
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>

            {slides.length > 1 && (
              <>
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/55 via-black/15 to-transparent"
                />

                <button
                  type="button"
                  onClick={() => stepSlide(-1)}
                  aria-label="Предыдущий баннер"
                  className="hidden sm:flex opacity-0 group-hover:opacity-100 absolute left-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/55 backdrop-blur-md hover:bg-black/80 text-white items-center justify-center transition-all cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => stepSlide(1)}
                  aria-label="Следующий баннер"
                  className="hidden sm:flex opacity-0 group-hover:opacity-100 absolute right-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/55 backdrop-blur-md hover:bg-black/80 text-white items-center justify-center transition-all cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>

                {/* Minimal Indicator Bars matching reference */}
                <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-1.5 z-10">
                  {slides.map((_, idx) => {
                    const active = idx === activeIndex;
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => {
                          haptic.select();
                          setActiveIndex(idx);
                        }}
                        aria-label={`Баннер ${idx + 1}`}
                        className={`h-[3px] rounded-full transition-all duration-300 cursor-pointer ${
                          active
                            ? 'w-6 bg-white'
                            : 'w-3.5 bg-white/35 hover:bg-white/60'
                        }`}
                      />
                    );
                  })}
                </div>
              </>
            )}
          </>
        ) : (
          <button
            type="button"
            onClick={() => {
              haptic.light();
              onExploreCatalog?.();
            }}
            aria-label="SCREDTRES"
            className="w-full h-full studio-stage flex items-center justify-center cursor-pointer"
          >
            <img
              src={logoImg}
              alt="SCREDTRES"
              width={512}
              height={324}
              decoding="async"
              className="w-[210px] sm:w-[290px] max-w-[70%] h-auto object-contain opacity-[0.3] animate-hero-logo"
            />
          </button>
        )}
      </div>
    </section>
  );
}

export default memo(HeroBanner);
