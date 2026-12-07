import React, { useEffect, useRef, useState } from 'react';
import { Search, X, RotateCcw, SlidersHorizontal, ChevronUp } from 'lucide-react';
import { haptic } from '../utils/telegram';

const QUICK_SEARCH_CHIPS = [
  'Rick Owens',
  'Balenciaga',
  'Maison Margiela',
  'Худи',
  'Обувь',
  'Джинсы',
  'Футболки'
];

export default function SearchBar({
  isOpen,
  onClose,
  searchQuery,
  onSearchChange,
  minPrice,
  maxPrice,
  onMinPriceChange,
  onMaxPriceChange,
  onResetFilters,
  hasActiveFilters,
  totalResults
}) {
  const inputRef = useRef(null);
  const [priceOpen, setPriceOpen] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      inputRef.current?.blur();
      return undefined;
    }

    const focusTimer = setTimeout(() => {
      inputRef.current?.focus({ preventScroll: true });
    }, 160);

    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        onClose?.();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, onClose]);

  const trimmedQuery = searchQuery.trim();
  const hasPriceFilter = Boolean(minPrice || maxPrice);
  const showPriceRow = isOpen && (priceOpen || hasPriceFilter);

  const handleFormSubmit = (e) => {
    e.preventDefault();
    haptic.light();
    inputRef.current?.blur();
  };

  return (
    <div
      aria-hidden={!isOpen}
      className={`sticky top-[65px] z-30 grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
        isOpen
          ? 'grid-rows-[1fr] opacity-100 pointer-events-auto'
          : 'grid-rows-[0fr] opacity-0 pointer-events-none'
      }`}
    >
      <div className="overflow-hidden">
        <div
          className={`bg-[#0b0b0e]/96 backdrop-blur-xl shadow-[0_14px_34px_rgba(0,0,0,0.75)] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            isOpen ? 'translate-y-0' : '-translate-y-2'
          }`}
        >
          <div className="max-w-6xl mx-auto px-3.5 sm:px-4 py-3 space-y-2.5">
            {/* Inline Search Input + Controls */}
            <div className="flex items-center gap-2">
              <form onSubmit={handleFormSubmit} className="relative flex-1 min-w-0">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#7c7c86] pointer-events-none" />
                <input
                  ref={inputRef}
                  type="search"
                  enterKeyHint="search"
                  tabIndex={isOpen ? 0 : -1}
                  value={searchQuery}
                  onChange={(e) => onSearchChange(e.target.value)}
                  placeholder="Поиск: бренд, худи, обувь, рик овенс..."
                  className="w-full bg-[#16161b] focus:bg-[#1d1d24] text-white text-xs pl-9 pr-9 py-2.5 rounded-full outline-none placeholder-[#63636e] transition-colors duration-200 [&::-webkit-search-cancel-button]:hidden"
                />
                <button
                  type="button"
                  tabIndex={isOpen && searchQuery ? 0 : -1}
                  onClick={() => {
                    haptic.light();
                    onSearchChange('');
                    inputRef.current?.focus({ preventScroll: true });
                  }}
                  aria-label="Очистить поиск"
                  className={`absolute right-3 top-1/2 -translate-y-1/2 text-[#7c7c86] hover:text-white transition-all duration-150 cursor-pointer ${
                    searchQuery ? 'opacity-100 scale-100' : 'opacity-0 scale-75 pointer-events-none'
                  }`}
                >
                  <X className="w-4 h-4" />
                </button>
              </form>

              {/* Price Range Toggle */}
              <button
                type="button"
                tabIndex={isOpen ? 0 : -1}
                onClick={() => {
                  haptic.light();
                  setPriceOpen((prev) => !prev);
                }}
                aria-label="Фильтр по цене"
                aria-expanded={priceOpen}
                className={`h-9 px-3.5 rounded-full text-[11px] font-medium inline-flex items-center gap-1.5 shrink-0 transition-all duration-200 active:scale-95 cursor-pointer ${
                  priceOpen || hasPriceFilter
                    ? 'bg-white text-black font-semibold'
                    : 'bg-[#18181d] hover:bg-[#222229] text-[#d0d0d8] hover:text-white'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Цена</span>
                {hasPriceFilter && <span className="sm:hidden">₽</span>}
              </button>

              {/* Collapse Inline Bar */}
              <button
                type="button"
                tabIndex={isOpen ? 0 : -1}
                onClick={() => {
                  haptic.light();
                  onClose?.();
                }}
                aria-label="Свернуть поиск"
                className="h-9 w-9 rounded-full bg-[#18181d] hover:bg-[#222229] text-[#9999a4] hover:text-white flex items-center justify-center shrink-0 transition-all duration-200 active:scale-90 cursor-pointer"
              >
                <ChevronUp className="w-4 h-4" />
              </button>
            </div>

            {/* Smooth Collapsible Price Range Row */}
            <div
              className={`grid transition-[grid-template-rows,opacity] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                showPriceRow
                  ? 'grid-rows-[1fr] opacity-100 pointer-events-auto'
                  : 'grid-rows-[0fr] opacity-0 pointer-events-none'
              }`}
            >
              <div className="overflow-hidden">
                <div className="flex items-center gap-2 pt-0.5 pb-0.5">
                  <span className="text-[11px] text-[#7c7c86] shrink-0">Цена ₽:</span>
                  <input
                    type="number"
                    min="0"
                    tabIndex={showPriceRow ? 0 : -1}
                    value={minPrice}
                    onChange={(e) => onMinPriceChange(e.target.value)}
                    placeholder="От"
                    className="w-full max-w-[130px] bg-[#16161b] focus:bg-[#1d1d24] text-white text-xs px-3 py-1.5 rounded-full outline-none placeholder-[#5e5e68] transition-colors"
                  />
                  <span className="text-[#55555e] text-xs">—</span>
                  <input
                    type="number"
                    min="0"
                    tabIndex={showPriceRow ? 0 : -1}
                    value={maxPrice}
                    onChange={(e) => onMaxPriceChange(e.target.value)}
                    placeholder="До"
                    className="w-full max-w-[130px] bg-[#16161b] focus:bg-[#1d1d24] text-white text-xs px-3 py-1.5 rounded-full outline-none placeholder-[#5e5e68] transition-colors"
                  />
                  {hasPriceFilter && (
                    <button
                      type="button"
                      tabIndex={showPriceRow ? 0 : -1}
                      onClick={() => {
                        haptic.light();
                        onMinPriceChange('');
                        onMaxPriceChange('');
                      }}
                      aria-label="Сбросить цену"
                      className="text-[11px] text-[#9999a4] hover:text-white px-2.5 py-1 rounded-full bg-[#18181d] transition-colors cursor-pointer shrink-0"
                    >
                      Сбросить
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Quick Suggestions OR Live Result Count Strip */}
            <div className="min-h-[28px] flex items-center">
              {!trimmedQuery && !hasActiveFilters ? (
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar w-full">
                  {QUICK_SEARCH_CHIPS.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      tabIndex={isOpen ? 0 : -1}
                      onClick={() => {
                        haptic.select();
                        onSearchChange(chip);
                      }}
                      className="px-3 py-1 rounded-full bg-[#18181d] hover:bg-[#23232a] text-[11px] text-[#c8c8d2] hover:text-white shrink-0 transition-all duration-150 active:scale-95 cursor-pointer"
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2 text-[11px] w-full animate-fade-up">
                  <span className="text-[#999999] truncate">
                    {trimmedQuery
                      ? `По запросу «${trimmedQuery}» найдено: ${totalResults}`
                      : `Найдено товаров: ${totalResults}`}
                  </span>
                  {hasActiveFilters && (
                    <button
                      type="button"
                      tabIndex={isOpen ? 0 : -1}
                      onClick={() => {
                        haptic.light();
                        onResetFilters?.();
                        inputRef.current?.focus({ preventScroll: true });
                      }}
                      className="inline-flex items-center gap-1 text-[#bbbbbb] hover:text-white shrink-0 transition-colors cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Сбросить всё</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
