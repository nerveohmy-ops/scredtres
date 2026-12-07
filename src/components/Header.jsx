import React, { memo } from 'react';
import { Search, ShoppingBag, Heart } from 'lucide-react';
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
    <header className="sticky top-0 z-40 bg-black/95 backdrop-blur-md">
      <div className="max-w-6xl mx-auto px-4 py-3.5 flex items-center justify-between">
        {/* Brand identity - Click to go Home */}
        <button
          type="button"
          onClick={handleLogoClick}
          aria-label="Перейти на главный экран"
          className="flex items-center cursor-pointer select-none active:scale-[0.97] transition-transform duration-150 bg-transparent text-left"
        >
          <span className="text-[18px] sm:text-[19px] font-bold tracking-[0.22em] text-white leading-none font-cinzel hover:text-[#e5e5ea] transition-colors">
            SCREDTRES
          </span>
        </button>

        {/* Minimal Borderless Icon-Only Actions */}
        <div className="flex items-center gap-1.5">
          {/* Search Menu Toggle */}
          <button
            type="button"
            onClick={() => {
              haptic.light();
              onToggleSearch();
            }}
            aria-label="Поиск и фильтры"
            className={`w-9 h-9 rounded-full flex items-center justify-center transition-[transform,background-color,color] duration-150 active:scale-90 cursor-pointer ${
              searchOpen
                ? 'bg-white text-black'
                : 'bg-transparent text-white/90 hover:bg-[#1a1a1f] hover:text-white'
            }`}
          >
            <Search className="w-[19px] h-[19px]" strokeWidth={1.9} />
          </button>

          {/* Favorites */}
          <button
            type="button"
            onClick={() => {
              haptic.light();
              onOpenFavorites();
            }}
            aria-label="Избранное"
            className="relative w-9 h-9 rounded-full bg-transparent hover:bg-[#1a1a1f] flex items-center justify-center text-white/90 hover:text-white transition-[transform,background-color,color] duration-150 active:scale-90 cursor-pointer"
          >
            <Heart className="w-[19px] h-[19px]" strokeWidth={1.9} />
            {favoritesCount > 0 && (
              <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-white" />
            )}
          </button>

          {/* Cart - Icon Only */}
          <button
            type="button"
            onClick={() => {
              haptic.medium();
              onOpenCart();
            }}
            aria-label="Корзина"
            className="relative w-9 h-9 rounded-full bg-transparent hover:bg-[#1a1a1f] text-white/90 hover:text-white transition-[transform,background-color,color] duration-150 active:scale-90 flex items-center justify-center cursor-pointer"
          >
            <ShoppingBag className="w-[19px] h-[19px]" strokeWidth={1.9} />
            {cartCount > 0 && (
              <span className="animate-badge-pop absolute top-0.5 right-0.5 min-w-[16px] h-[16px] px-1 rounded-full bg-white text-black text-[9.5px] font-bold flex items-center justify-center leading-none tabular-nums">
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
