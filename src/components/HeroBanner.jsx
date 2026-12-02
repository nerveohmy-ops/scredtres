import React, { memo } from 'react';
import { ArrowDown } from 'lucide-react';
import logoImg from '../assets/logo.png';
import { haptic } from '../utils/telegram';

function HeroBanner({ onExploreCatalog }) {
  return (
    <section className="relative overflow-hidden border-b border-[#161616] bg-black min-h-[230px] sm:min-h-[300px] flex items-center justify-center">
      {/* Subtle studio radial glow + crisp SCRED logo watermark */}
      <div
        aria-hidden="true"
        className="pointer-events-none select-none absolute inset-0 flex items-center justify-center overflow-hidden"
      >
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 68% 58% at 50% 48%, rgba(255,255,255,0.08) 0%, rgba(255,255,255,0.015) 45%, rgba(0,0,0,0) 75%)'
          }}
        />
        <img
          src={logoImg}
          alt=""
          width={512}
          height={324}
          decoding="async"
          className="w-[300px] sm:w-[420px] max-w-[85vw] h-auto object-contain opacity-[0.28] animate-hero-logo"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-black/65 via-black/15 to-black/85" />
        <div className="absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-white/15 to-transparent" />
      </div>

      {/* Catalog CTA */}
      <div className="relative z-10 max-w-4xl mx-auto px-4 py-12 sm:py-16 text-center flex flex-col items-center justify-center animate-fade-up">
        <button
          type="button"
          onClick={() => {
            haptic.medium();
            onExploreCatalog();
          }}
          className="group btn-sheen px-8 py-3.5 rounded-full bg-white text-black text-xs font-semibold tracking-[0.14em] uppercase hover:bg-[#ececec] active:scale-[0.96] transition-[transform,background-color] duration-150 flex items-center gap-2 cursor-pointer shadow-[0_8px_24px_rgba(0,0,0,0.85)]"
        >
          <span>В каталог</span>
          <ArrowDown className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-y-0.5" />
        </button>
      </div>
    </section>
  );
}

export default memo(HeroBanner);
