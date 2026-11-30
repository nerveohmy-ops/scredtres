import React, { memo } from 'react';
import { Search, ShoppingBag, Heart } from 'lucide-react';
import logoImg from '../assets/logo.png';
import { haptic } from '../utils/telegram';

function Header({ 
  cartCount, 
  favoritesCount, 
  onOpenCart, 
  onOpenFavorites, 
  onToggleSearch, 
  searchOpen,
  onGoHome
}) {
  const handleLogoClick = () => {
    haptic.light();
    if (onGoHome) {
      onGoHome();
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  return (
    <header className="sticky top-0 z-40 bg-[#050505]/[0.97] border-b border-[#161616]">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-white/15 to-transparent"
      />
      <div className="max-w-6xl mx-auto px-4 py-3.5 flex items-center justify-between">
        
        {/* Brand identity - Click to go Home */}
        <div 
          onClick={handleLogoClick}
          className="flex items-center gap-3 cursor-pointer group select-none active:scale-[0.97] transition-transform duration-150"
          role="button"
          tabIndex={0}
          aria-label="Перейти на главный экран"
        >
          <img 
            src={logoImg} 
            alt="SCREDTRES" 
            width={44}
            height={28}
            decoding="async"
            className="h-7 w-auto object-contain select-none transition-transform duration-200 sm:group-hover:scale-105"
          />
          <span className="text-base font-black tracking-[0.22em] text-white leading-none font-cinzel group-hover:text-[#eeeeee] transition-colors">
            SCREDTRES
          </span>
        </div>

        {/* Rounded Icon-Only Actions */}
        <div className="flex items-center gap-2">
          {/* Search Menu Toggle */}
          <button 
            onClick={() => {
              haptic.light();
              onToggleSearch();
            }}
            aria-label="Поиск и фильтры"
            className={`w-9 h-9 rounded-full flex items-center justify-center border transition-[transform,background-color,border-color,color] duration-150 active:scale-90 cursor-pointer ${
              searchOpen 
                ? 'bg-white text-black border-white pill-active-glow' 
                : 'bg-[#0b0b0c] border-[#222224] text-[#999999] hover:text-white hover:border-white/60'
            }`}
          >
            <Search className="w-4 h-4" />
          </button>

          {/* Favorites */}
          <button 
            onClick={() => {
              haptic.light();
              onOpenFavorites();
            }}
            aria-label="Избранное"
            className="relative w-9 h-9 rounded-full bg-[#0b0b0c] flex items-center justify-center border border-[#222224] text-[#999999] hover:text-white hover:border-white/60 transition-[transform,background-color,border-color,color] duration-150 active:scale-90 cursor-pointer"
          >
            <Heart className="w-4 h-4" />
            {favoritesCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-white" />
            )}
          </button>

          {/* Cart - Icon Only (no text label) */}
          <button 
            onClick={() => {
              haptic.medium();
              onOpenCart();
            }}
            aria-label="Корзина"
            className="relative w-9 h-9 rounded-full bg-white text-black hover:bg-[#e8e8e8] transition-[transform,background-color] duration-150 active:scale-90 flex items-center justify-center cursor-pointer"
          >
            <ShoppingBag className="w-4 h-4" />
            {cartCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-1 rounded-full bg-black text-white border border-white text-[9px] font-bold flex items-center justify-center leading-none">
                {cartCount}
              </span>
            )}
          </button>
        </div>

      </div>
    </header>
  );
}

export default memo(Header);
