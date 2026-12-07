import React, { memo, useState, useEffect, useMemo } from 'react';
import { SlidersHorizontal, ChevronDown, Check, X, Search } from 'lucide-react';
import { CATEGORIES, AVAILABILITY_OPTIONS } from '../data/products';
import { haptic, registerBackHandler } from '../utils/telegram';
import { matchesBrandSearch } from '../utils/search';

const SORT_OPTIONS = [
  { id: 'newest', label: 'Сначала новые' },
  { id: 'price-asc', label: 'Сначала дешевле' },
  { id: 'price-desc', label: 'Сначала дороже' }
];

const SORT_LABELS = {
  newest: 'Сначала новые',
  'price-asc': 'Сначала дешевле',
  'price-desc': 'Сначала дороже'
};

function CategoryFilter({
  activeCategory,
  onSelectCategory,
  availabilityFilter,
  onAvailabilityChange,
  brandFilter = 'all',
  onBrandChange,
  availableBrands = [],
  sortBy = 'newest',
  onSortChange,
  searchQuery = '',
  searchOpen = false,
  minPrice = '',
  maxPrice = '',
  onMinPriceChange,
  onMaxPriceChange,
  onOpenSearch,
  onClearSearch,
  onClearPrice,
  onResetFilters,
  totalResults
}) {
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [sortMenuOpen, setSortMenuOpen] = useState(false);
  const [brandQuery, setBrandQuery] = useState('');

  const activeSortLabel = SORT_LABELS[sortBy] || SORT_LABELS.newest;
  const isBrandActive = brandFilter !== 'all';
  const isAvailabilityActive = availabilityFilter !== 'all';
  const hasPriceFilter = Boolean(minPrice || maxPrice);
  const activeFilterCount =
    (isAvailabilityActive ? 1 : 0) + (isBrandActive ? 1 : 0) + (hasPriceFilter ? 1 : 0);
  const activeAvailabilityLabel =
    AVAILABILITY_OPTIONS.find((o) => o.id === availabilityFilter)?.name || '';

  useEffect(() => {
    if (!filterSheetOpen && !sortMenuOpen) return undefined;
    const unregister = registerBackHandler(() => {
      setFilterSheetOpen(false);
      setSortMenuOpen(false);
    });
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setFilterSheetOpen(false);
        setSortMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      unregister();
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [filterSheetOpen, sortMenuOpen]);

  useEffect(() => {
    if (filterSheetOpen) {
      setBrandQuery('');
    }
  }, [filterSheetOpen]);

  const filteredBrands = useMemo(() => {
    const q = brandQuery.trim();
    if (!q) return availableBrands;
    return availableBrands.filter((b) => matchesBrandSearch(b.name, q));
  }, [availableBrands, brandQuery]);

  const handleResetSheetFilters = () => {
    haptic.light();
    if (typeof onResetFilters === 'function') {
      onResetFilters();
    } else {
      onAvailabilityChange?.('all');
      onBrandChange?.('all');
      onClearPrice?.();
    }
  };

  return (
    <div className="bg-black">
      {/* Clean Underline Category Tabs */}
      <nav className="w-full overflow-x-auto no-scrollbar border-b border-[#16161b]">
        <div className="max-w-6xl mx-auto px-3.5 sm:px-4 flex items-center gap-5 sm:gap-7 min-w-max">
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
                className={`relative py-3 text-[13px] whitespace-nowrap transition-colors duration-150 cursor-pointer ${
                  isActive
                    ? 'text-white font-semibold'
                    : 'text-[#7c7c86] font-medium hover:text-[#d4d4dc]'
                }`}
              >
                <span>{cat.name}</span>
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-white"
                  />
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Borderless Filters Pill & Minimal Sort Row */}
      <div className="max-w-6xl mx-auto px-3.5 sm:px-4 pt-3 pb-2 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            haptic.light();
            setSortMenuOpen(false);
            setFilterSheetOpen(true);
          }}
          aria-label="Открыть фильтры"
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-full text-[12px] font-medium transition-all duration-150 active:scale-95 cursor-pointer ${
            activeFilterCount > 0
              ? 'bg-white text-black font-semibold'
              : 'bg-[#18181c] hover:bg-[#222228] text-white'
          }`}
        >
          <SlidersHorizontal
            className={`w-3.5 h-3.5 shrink-0 ${
              activeFilterCount > 0 ? 'text-black' : 'text-[#b5b5c0]'
            }`}
          />
          <span>Фильтры</span>
          {activeFilterCount > 0 && (
            <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-black text-white text-[10px] font-bold flex items-center justify-center leading-none tabular-nums">
              {activeFilterCount}
            </span>
          )}
        </button>

        {typeof onSortChange === 'function' && (
          <div className="relative ml-auto">
            <button
              type="button"
              onClick={() => {
                haptic.light();
                setFilterSheetOpen(false);
                setSortMenuOpen((prev) => !prev);
              }}
              aria-expanded={sortMenuOpen}
              aria-label="Сортировка товаров"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12px] font-medium text-[#d4d4dc] hover:text-white hover:bg-[#16161b] transition-colors duration-150 active:scale-95 cursor-pointer"
            >
              <span className="truncate">{activeSortLabel}</span>
              <ChevronDown
                className={`w-3.5 h-3.5 shrink-0 opacity-75 transition-transform duration-150 ${
                  sortMenuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {sortMenuOpen && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setSortMenuOpen(false)}
                />
                <div className="absolute right-0 mt-2 w-48 z-50 rounded-2xl bg-[#16161b] shadow-[0_16px_40px_rgba(0,0,0,0.92)] p-1.5 space-y-1 animate-[slideDown_0.15s_ease-out]">
                  {SORT_OPTIONS.map((opt) => {
                    const active = sortBy === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          haptic.select();
                          onSortChange(opt.id);
                          setSortMenuOpen(false);
                        }}
                        className={`w-full px-3 py-2 rounded-xl text-left text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                          active
                            ? 'bg-white text-black font-semibold'
                            : 'text-[#d4d4dc] hover:bg-[#222229] hover:text-white'
                        }`}
                      >
                        <span>{opt.label}</span>
                        {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* Removable Active Filter Chips (shown only when user selected filters/search) */}
      {(isAvailabilityActive ||
        isBrandActive ||
        (!searchOpen && (searchQuery.trim() || hasPriceFilter))) && (
        <div className="max-w-6xl mx-auto px-3.5 sm:px-4 pb-2 flex items-center flex-wrap gap-1.5">
          {isAvailabilityActive && (
            <button
              type="button"
              onClick={() => {
                haptic.light();
                onAvailabilityChange?.('all');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#18181d] hover:bg-[#23232a] text-white text-[11px] cursor-pointer transition-colors"
            >
              <span>{activeAvailabilityLabel}</span>
              <X className="w-3 h-3 text-[#888894]" />
            </button>
          )}

          {isBrandActive && typeof onBrandChange === 'function' && (
            <button
              type="button"
              onClick={() => {
                haptic.light();
                onBrandChange('all');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#18181d] hover:bg-[#23232a] text-white text-[11px] cursor-pointer transition-colors"
            >
              <span>{brandFilter}</span>
              <X className="w-3 h-3 text-[#888894]" />
            </button>
          )}

          {!searchOpen && searchQuery.trim() && (
            <div className="inline-flex items-center gap-1 min-w-0">
              <button
                type="button"
                onClick={() => {
                  haptic.light();
                  onOpenSearch?.();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#18181d] hover:bg-[#23232a] text-white text-[11px] min-w-0 cursor-pointer transition-colors"
              >
                <Search className="w-3 h-3 shrink-0 text-[#9999a4]" />
                <span className="truncate">«{searchQuery.trim()}»</span>
                {typeof totalResults === 'number' && (
                  <span className="text-[#888894] shrink-0">({totalResults})</span>
                )}
              </button>
              {typeof onClearSearch === 'function' && (
                <button
                  type="button"
                  onClick={() => {
                    haptic.light();
                    onClearSearch();
                  }}
                  aria-label="Сбросить поиск"
                  className="w-6 h-6 rounded-full bg-[#18181d] hover:bg-[#25252d] text-[#9999a4] hover:text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          )}

          {!searchOpen && hasPriceFilter && (
            <button
              type="button"
              onClick={() => {
                haptic.light();
                onClearPrice?.();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#18181d] hover:bg-[#23232a] text-white text-[11px] cursor-pointer transition-colors"
            >
              <span>
                {minPrice && maxPrice
                  ? `${minPrice}–${maxPrice} ₽`
                  : minPrice
                  ? `от ${minPrice} ₽`
                  : `до ${maxPrice} ₽`}
              </span>
              <X className="w-3 h-3 text-[#888894]" />
            </button>
          )}
        </div>
      )}

      {/* Unified Borderless Filters Bottom Sheet */}
      {filterSheetOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div
            className="fixed inset-0 touch-none bg-black/85 animate-backdrop-in"
            onClick={() => {
              haptic.light();
              setFilterSheetOpen(false);
            }}
          />
          <div className="relative z-10 w-full max-w-md bg-[#101014] rounded-t-3xl sm:rounded-3xl max-h-[84dvh] flex flex-col overflow-hidden shadow-2xl animate-sheet-up">
            {/* Sheet Header */}
            <div className="flex items-center justify-between px-5 py-4 bg-[#101014] border-b border-white/[0.06]">
              <div className="flex items-center gap-2 min-w-0">
                <SlidersHorizontal className="w-4 h-4 text-white shrink-0" />
                <span className="text-xs font-semibold uppercase tracking-wider text-white truncate">
                  Фильтры
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  haptic.light();
                  setFilterSheetOpen(false);
                }}
                aria-label="Закрыть фильтры"
                className="w-8 h-8 rounded-full bg-[#1b1b21] hover:bg-[#25252e] flex items-center justify-center text-[#9999a4] hover:text-white transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="overflow-y-auto overscroll-contain p-4 space-y-5 flex-1">
              {/* Availability */}
              {typeof onAvailabilityChange === 'function' && (
                <div className="space-y-2">
                  <span className="block text-[11px] uppercase tracking-wider text-[#7c7c86] font-medium">
                    Наличие
                  </span>
                  <div className="grid grid-cols-3 gap-2">
                    {AVAILABILITY_OPTIONS.map((opt) => {
                      const active = availabilityFilter === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            haptic.select();
                            onAvailabilityChange(opt.id);
                          }}
                          className={`py-2.5 px-3 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                            active
                              ? 'bg-white text-black font-semibold'
                              : 'bg-[#18181e] hover:bg-[#222229] text-[#b8b8c4] hover:text-white'
                          }`}
                        >
                          {opt.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Price Range */}
              {(typeof onMinPriceChange === 'function' || typeof onMaxPriceChange === 'function') && (
                <div className="space-y-2">
                  <span className="block text-[11px] uppercase tracking-wider text-[#7c7c86] font-medium">
                    Цена (₽)
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      min="0"
                      value={minPrice}
                      onChange={(e) => onMinPriceChange?.(e.target.value)}
                      placeholder="От"
                      className="w-full bg-[#18181e] focus:bg-[#1e1e26] text-white text-xs px-3.5 py-2.5 rounded-xl outline-none placeholder-[#5e5e68] transition-colors"
                    />
                    <input
                      type="number"
                      min="0"
                      value={maxPrice}
                      onChange={(e) => onMaxPriceChange?.(e.target.value)}
                      placeholder="До"
                      className="w-full bg-[#18181e] focus:bg-[#1e1e26] text-white text-xs px-3.5 py-2.5 rounded-xl outline-none placeholder-[#5e5e68] transition-colors"
                    />
                  </div>
                </div>
              )}

              {/* Brand Selector */}
              {typeof onBrandChange === 'function' && availableBrands.length > 0 && (
                <div className="space-y-2.5">
                  <span className="block text-[11px] uppercase tracking-wider text-[#7c7c86] font-medium">
                    Бренд
                  </span>

                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#666670] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={brandQuery}
                      onChange={(e) => setBrandQuery(e.target.value)}
                      placeholder="Найти бренд..."
                      className="w-full bg-[#18181e] focus:bg-[#1e1e26] text-white text-xs pl-9 pr-8 py-2.5 rounded-full outline-none placeholder-[#5e5e68] transition-colors"
                    />
                    {brandQuery && (
                      <button
                        type="button"
                        onClick={() => setBrandQuery('')}
                        aria-label="Очистить"
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-[#666670] hover:text-white cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="space-y-1.5 max-h-56 overflow-y-auto pr-0.5">
                    {!brandQuery.trim() && (
                      <button
                        type="button"
                        onClick={() => {
                          haptic.select();
                          onBrandChange('all');
                        }}
                        className={`w-full px-3.5 py-2.5 rounded-xl text-xs flex items-center justify-between transition-colors cursor-pointer ${
                          brandFilter === 'all'
                            ? 'bg-white text-black font-semibold'
                            : 'bg-[#18181e] text-[#c8c8d2] hover:bg-[#222229] hover:text-white'
                        }`}
                      >
                        <span>Все бренды</span>
                        {brandFilter === 'all' && <Check className="w-3.5 h-3.5 shrink-0" />}
                      </button>
                    )}

                    {filteredBrands.length === 0 ? (
                      <p className="text-xs text-[#666670] text-center py-4">Бренд не найден</p>
                    ) : (
                      filteredBrands.map((b) => {
                        const active = brandFilter === b.name;
                        return (
                          <button
                            key={b.name}
                            type="button"
                            onClick={() => {
                              haptic.select();
                              onBrandChange(b.name);
                            }}
                            className={`w-full px-3.5 py-2.5 rounded-xl text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                              active
                                ? 'bg-white text-black font-semibold'
                                : 'bg-[#18181e] text-[#c8c8d2] hover:bg-[#222229] hover:text-white'
                            }`}
                          >
                            <span className="truncate">{b.name}</span>
                            <div className="flex items-center gap-2 shrink-0">
                              <span
                                className={`text-[10.5px] px-2 py-0.5 rounded-full tabular-nums ${
                                  active
                                    ? 'bg-black/15 text-black'
                                    : 'bg-[#24242d] text-[#888894]'
                                }`}
                              >
                                {b.count}
                              </span>
                              {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Sticky Sheet Footer */}
            <div className="p-4 bg-[#101014] border-t border-white/[0.06] flex items-center gap-2 safe-pb">
              <button
                type="button"
                onClick={handleResetSheetFilters}
                className="px-5 py-3 rounded-full bg-[#1c1c23] hover:bg-[#262630] text-xs font-medium text-white transition-colors cursor-pointer"
              >
                Сбросить
              </button>
              <button
                type="button"
                onClick={() => {
                  haptic.medium();
                  setFilterSheetOpen(false);
                }}
                className="flex-1 py-3 px-5 rounded-full bg-white hover:bg-[#e8e8ee] text-black text-xs font-semibold uppercase tracking-wider transition-colors cursor-pointer"
              >
                {typeof totalResults === 'number' ? `Показать (${totalResults})` : 'Применить'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default memo(CategoryFilter);
