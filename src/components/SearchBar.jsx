import React, { useEffect, useRef } from 'react';
import { Search, X, ArrowUpDown, RotateCcw, ArrowRight, ImageOff } from 'lucide-react';
import { CATEGORIES, AVAILABILITY_OPTIONS } from '../data/products';
import { formatPrice } from '../utils/store';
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
  availabilityFilter,
  onAvailabilityChange,
  activeCategory,
  onSelectCategory,
  brandFilter = 'all',
  onBrandChange,
  availableBrands = [],
  sortBy,
  onSortChange,
  minPrice,
  maxPrice,
  onMinPriceChange,
  onMaxPriceChange,
  onResetFilters,
  totalResults,
  instantResults = [],
  onSelectProduct,
  onApplyAndScroll
}) {
  const inputRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return undefined;
    const focusTimer = setTimeout(() => {
      inputRef.current?.focus();
    }, 40);
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const trimmedQuery = searchQuery.trim();

  const handleApply = () => {
    haptic.medium();
    onClose?.();
    onApplyAndScroll?.();
  };

  const handleFormSubmit = (e) => {
    e.preventDefault();
    inputRef.current?.blur();
    handleApply();
  };

  return (
    <div className="fixed inset-0 z-50 pt-[65px] flex flex-col">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/82"
        onClick={() => {
          haptic.light();
          onClose();
        }}
      />

      {/* Slide-down Drawer Panel */}
      <div className="relative z-10 w-full bg-[#070707] border-b border-[#222222] shadow-2xl animate-[slideDown_0.2s_ease-out] max-h-[84dvh] flex flex-col overflow-hidden">
        <div className="overflow-y-auto flex-1">
          <div className="max-w-4xl mx-auto px-4 pt-5 pb-4 space-y-5">

            {/* Header row */}
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-white">
                Поиск и фильтры
              </span>
              <button
                type="button"
                onClick={() => {
                  haptic.light();
                  onClose();
                }}
                aria-label="Закрыть поиск"
                className="w-8 h-8 rounded-full border border-[#222222] flex items-center justify-center text-[#888888] hover:text-white hover:border-white transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Search Input Form */}
            <form onSubmit={handleFormSubmit} className="relative">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-[#666666] pointer-events-none" />
              <input
                ref={inputRef}
                type="search"
                enterKeyHint="search"
                autoFocus
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Название, бренд или тип (Rick Owens, худи, кроссовки...)"
                className="w-full bg-black border border-[#222222] focus:border-white text-white text-xs pl-10 pr-10 py-3 rounded-full outline-none placeholder-[#555555] transition-colors [&::-webkit-search-cancel-button]:hidden"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    haptic.light();
                    onSearchChange('');
                    inputRef.current?.focus();
                  }}
                  aria-label="Очистить поиск"
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#666666] hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </form>

            {/* Quick Suggestion Chips when query is empty */}
            {!trimmedQuery && (
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[10px] uppercase tracking-wider text-[#666666] mr-1">
                  Часто ищут:
                </span>
                {QUICK_SEARCH_CHIPS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => {
                      haptic.select();
                      onSearchChange(chip);
                    }}
                    className="px-2.5 py-1 rounded-full bg-[#0e0e11] border border-[#222226] hover:border-white/60 text-[11px] text-[#bbbbbb] hover:text-white transition-colors cursor-pointer"
                  >
                    {chip}
                  </button>
                ))}
              </div>
            )}

            {/* Instant Live Results while typing */}
            {trimmedQuery && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] uppercase tracking-wider text-[#888888]">
                    Результаты ({totalResults})
                  </span>
                  {totalResults > 0 && (
                    <button
                      type="button"
                      onClick={handleApply}
                      className="text-[11px] font-semibold text-white hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <span>Открыть в каталоге</span>
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  )}
                </div>

                {instantResults.length === 0 ? (
                  <div className="p-4 rounded-2xl bg-black border border-[#1a1a1f] text-center space-y-2">
                    <p className="text-xs text-[#888888]">
                      По запросу «{trimmedQuery}» ничего не найдено.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        haptic.light();
                        onResetFilters();
                        inputRef.current?.focus();
                      }}
                      className="text-[11px] text-white underline cursor-pointer"
                    >
                      Сбросить запрос и фильтры
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {instantResults.map((p) => {
                      const img = Array.isArray(p.images) && p.images.length > 0 ? p.images[0] : null;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            haptic.light();
                            onClose?.();
                            onSelectProduct?.(p);
                          }}
                          className="w-full p-2.5 rounded-xl bg-black border border-[#1b1b20] hover:border-white/50 flex items-center gap-3 text-left transition-colors cursor-pointer group"
                        >
                          <div className="w-12 h-12 rounded-lg overflow-hidden bg-[#111114] shrink-0 flex items-center justify-center">
                            {img ? (
                              <img
                                src={img}
                                alt={p.name}
                                loading="lazy"
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <ImageOff className="w-4 h-4 text-[#555555]" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            {p.brand && (
                              <div className="text-[10px] uppercase tracking-wider text-[#777777] truncate">
                                {p.brand}
                              </div>
                            )}
                            <div className="text-xs font-medium text-white truncate group-hover:underline">
                              {p.name}
                            </div>
                            <div className="flex items-center gap-2 mt-0.5">
                              <span className="text-xs font-bold text-white">
                                {formatPrice(p.price)}
                              </span>
                              <span className="text-[10px] text-[#777777]">
                                {p.availability === 'in_stock' ? 'В наличии' : 'Под заказ'}
                              </span>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Availability: В наличии / Под заказ */}
            <div className="space-y-2">
              <span className="text-[11px] uppercase tracking-wider text-[#777777] block">
                Наличие
              </span>
              <div className="flex flex-wrap gap-2">
                {AVAILABILITY_OPTIONS.map((opt) => {
                  const isActive = availabilityFilter === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        haptic.select();
                        onAvailabilityChange(opt.id);
                      }}
                      className={`px-4 py-2 rounded-full text-xs border transition-all cursor-pointer ${
                        isActive
                          ? 'bg-white text-black font-semibold border-white'
                          : 'bg-black text-[#888888] border-[#222222] hover:border-[#444444] hover:text-white'
                      }`}
                    >
                      {opt.name}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Category */}
            <div className="space-y-2">
              <span className="text-[11px] uppercase tracking-wider text-[#777777] block">
                Категория
              </span>
              <div className="flex flex-wrap gap-2">
                {CATEGORIES.map((cat) => {
                  const isActive = activeCategory === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        haptic.select();
                        onSelectCategory(cat.id);
                      }}
                      className={`px-3.5 py-1.5 rounded-full text-xs border transition-all cursor-pointer ${
                        isActive
                          ? 'bg-white text-black font-semibold border-white'
                          : 'bg-black text-[#888888] border-[#222222] hover:border-[#444444] hover:text-white'
                      }`}
                    >
                      {cat.name}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Brand Filter */}
            {Array.isArray(availableBrands) && availableBrands.length > 0 && typeof onBrandChange === 'function' && (
              <div className="space-y-2">
                <span className="text-[11px] uppercase tracking-wider text-[#777777] block">
                  Бренд
                </span>
                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      haptic.select();
                      onBrandChange('all');
                    }}
                    className={`px-3.5 py-1.5 rounded-full text-xs border shrink-0 transition-all cursor-pointer ${
                      brandFilter === 'all'
                        ? 'bg-white text-black font-semibold border-white'
                        : 'bg-black text-[#888888] border-[#222222] hover:border-[#444444] hover:text-white'
                    }`}
                  >
                    Все бренды
                  </button>
                  {availableBrands.map((brandItem) => {
                    const isActive = brandFilter === brandItem.name;
                    return (
                      <button
                        key={brandItem.name}
                        type="button"
                        onClick={() => {
                          haptic.select();
                          onBrandChange(brandItem.name);
                        }}
                        className={`px-3.5 py-1.5 rounded-full text-xs border shrink-0 transition-all cursor-pointer ${
                          isActive
                            ? 'bg-white text-black font-semibold border-white'
                            : 'bg-black text-[#888888] border-[#222222] hover:border-[#444444] hover:text-white'
                        }`}
                      >
                        {brandItem.name} ({brandItem.count})
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Price Range & Sort */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div className="space-y-1.5">
                <span className="text-[11px] uppercase tracking-wider text-[#777777] block">
                  Цена (₽)
                </span>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min="0"
                    value={minPrice}
                    onChange={(e) => onMinPriceChange(e.target.value)}
                    placeholder="От"
                    className="w-full bg-black border border-[#222222] focus:border-white text-white text-xs px-3.5 py-2 rounded-full outline-none placeholder-[#555555]"
                  />
                  <span className="text-[#555555] text-xs">—</span>
                  <input
                    type="number"
                    min="0"
                    value={maxPrice}
                    onChange={(e) => onMaxPriceChange(e.target.value)}
                    placeholder="До"
                    className="w-full bg-black border border-[#222222] focus:border-white text-white text-xs px-3.5 py-2 rounded-full outline-none placeholder-[#555555]"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="text-[11px] uppercase tracking-wider text-[#777777] block">
                  Сортировка
                </span>
                <div className="flex items-center gap-2 border border-[#222222] bg-black px-3.5 py-2 rounded-full">
                  <ArrowUpDown className="w-3.5 h-3.5 text-[#666666] shrink-0" />
                  <select
                    value={sortBy}
                    onChange={(e) => {
                      haptic.select();
                      onSortChange(e.target.value);
                    }}
                    className="w-full bg-black text-white text-xs outline-none cursor-pointer"
                  >
                    <option value="newest">Сначала новые</option>
                    <option value="price-asc">Сначала дешевле</option>
                    <option value="price-desc">Сначала дороже</option>
                  </select>
                </div>
              </div>
            </div>

          </div>
        </div>

        {/* Sticky Bottom Actions (always reachable on mobile without scrolling) */}
        <div className="shrink-0 bg-[#070707]/95 border-t border-[#181818] px-4 py-3 safe-pb">
          <div className="max-w-4xl mx-auto flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                haptic.light();
                onResetFilters();
              }}
              className="px-4 py-2.5 rounded-full border border-[#222222] text-[#aaaaaa] hover:text-white hover:border-white text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Сбросить</span>
            </button>

            <button
              type="button"
              onClick={handleApply}
              className="flex-1 py-2.5 rounded-full bg-white text-black hover:bg-[#dddddd] text-xs font-semibold uppercase tracking-wider transition-colors cursor-pointer"
            >
              Показать товары ({totalResults})
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
