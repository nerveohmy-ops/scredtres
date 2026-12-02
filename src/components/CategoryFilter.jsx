import React, { memo, useState, useEffect, useMemo } from 'react';
import { ArrowUpDown, ChevronDown, Tag, Check, X, Search } from 'lucide-react';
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
  onOpenSearch,
  onClearSearch,
  onClearPrice,
  totalResults
}) {
  const [brandSheetOpen, setBrandSheetOpen] = useState(false);
  const [sortMenuOpen, setSortMenuOpen] = useState(false);
  const [brandQuery, setBrandQuery] = useState('');

  const activeSortLabel = SORT_LABELS[sortBy] || SORT_LABELS.newest;
  const isBrandActive = brandFilter !== 'all';
  const isSortActive = sortBy !== 'newest';
  const activeCategoryName =
    activeCategory !== 'all'
      ? CATEGORIES.find((c) => c.id === activeCategory)?.name || ''
      : '';

  useEffect(() => {
    if (!brandSheetOpen && !sortMenuOpen) return undefined;
    const unregister = registerBackHandler(() => {
      setBrandSheetOpen(false);
      setSortMenuOpen(false);
    });
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setBrandSheetOpen(false);
        setSortMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      unregister();
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [brandSheetOpen, sortMenuOpen]);

  useEffect(() => {
    if (brandSheetOpen) {
      setBrandQuery('');
    }
  }, [brandSheetOpen]);

  const filteredBrands = useMemo(() => {
    const q = brandQuery.trim();
    if (!q) return availableBrands;
    return availableBrands.filter((b) => matchesBrandSearch(b.name, q));
  }, [availableBrands, brandQuery]);

  return (
    <div className="border-b border-[#141414] bg-black">
      {/* Category Pills */}
      <nav className="w-full overflow-x-auto no-scrollbar border-b border-[#111111]">
        <div className="max-w-6xl mx-auto px-4 flex items-center gap-2 min-w-max py-3 text-xs tracking-wider uppercase">
          {CATEGORIES.map((cat) => {
            const isActive = activeCategory === cat.id;

            return (
              <button
                key={cat.id}
                onClick={() => {
                  haptic.select();
                  onSelectCategory(cat.id);
                }}
                className={`px-4 py-2 rounded-full border transition-[transform,background-color,border-color,color] duration-150 active:scale-95 cursor-pointer ${
                  isActive
                    ? 'bg-white text-black font-semibold border-white pill-active-glow'
                    : 'bg-[#0a0a0b] text-[#888888] border-[#202022] hover:border-white/40 hover:text-white card-specular'
                }`}
              >
                <span>{cat.name}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Availability Quick Filter: Все / В наличии / Под заказ */}
      <div className="max-w-6xl mx-auto px-4 pt-2.5 pb-2 flex items-center gap-2 overflow-x-auto no-scrollbar">
        <span className="text-[10px] uppercase tracking-wider text-[#666666] mr-1 shrink-0">
          Статус:
        </span>
        {AVAILABILITY_OPTIONS.map((opt) => {
          const isActive = availabilityFilter === opt.id;
          return (
            <button
              key={opt.id}
              onClick={() => {
                haptic.select();
                onAvailabilityChange(opt.id);
              }}
              className={`px-3.5 py-1 rounded-full text-[11px] border transition-[background-color,border-color,color] duration-150 shrink-0 cursor-pointer ${
                isActive
                  ? 'bg-white text-black font-medium border-white'
                  : 'bg-black text-[#888888] border-[#1f1f1f] hover:border-[#444444] hover:text-white'
              }`}
            >
              {opt.name}
            </button>
          );
        })}
      </div>

      {/* Compact Brand, Search & Sort Controls */}
      <div className="max-w-6xl mx-auto px-4 pb-2.5 flex items-center gap-2">
        {typeof onBrandChange === 'function' && availableBrands.length > 0 && (
          <div className="flex items-center gap-1 min-w-0 max-w-[44%] sm:max-w-[54%]">
            <button
              type="button"
              onClick={() => {
                haptic.light();
                setSortMenuOpen(false);
                setBrandSheetOpen(true);
              }}
              aria-label="Выбрать бренд"
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] border transition-[background-color,border-color,color,transform] duration-150 active:scale-95 min-w-0 cursor-pointer ${
                isBrandActive
                  ? 'bg-white text-black font-semibold border-white pill-active-glow'
                  : 'bg-[#0a0a0b] text-[#cccccc] border-[#202022] hover:border-[#444444] hover:text-white card-specular'
              }`}
            >
              <Tag className="w-3 h-3 shrink-0 opacity-80" />
              <span className="truncate">
                {isBrandActive ? brandFilter : 'Бренд'}
              </span>
              <ChevronDown className="w-3 h-3 shrink-0 opacity-70" />
            </button>
            {isBrandActive && (
              <button
                type="button"
                onClick={() => {
                  haptic.light();
                  onBrandChange('all');
                }}
                aria-label="Сбросить бренд"
                className="w-7 h-7 rounded-full border border-[#242428] bg-[#0d0d10] text-[#888888] hover:text-white hover:border-white flex items-center justify-center shrink-0 cursor-pointer transition-colors"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        )}

        {typeof onOpenSearch === 'function' && (
          <button
            type="button"
            onClick={() => {
              haptic.light();
              setBrandSheetOpen(false);
              setSortMenuOpen(false);
              onOpenSearch();
            }}
            aria-label={searchOpen ? 'Скрыть поиск' : 'Открыть поиск'}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] border transition-[background-color,border-color,color,transform] duration-150 active:scale-95 shrink-0 cursor-pointer ${
              searchOpen || searchQuery.trim()
                ? 'bg-white text-black font-semibold border-white'
                : 'bg-[#0a0a0b] text-[#cccccc] border-[#202022] hover:border-[#444444] hover:text-white card-specular'
            }`}
          >
            <Search className="w-3 h-3 shrink-0 opacity-80" />
            <span>Поиск</span>
          </button>
        )}

        {typeof onSortChange === 'function' && (
          <div className="relative ml-auto">
            <button
              type="button"
              onClick={() => {
                haptic.light();
                setBrandSheetOpen(false);
                setSortMenuOpen((prev) => !prev);
              }}
              aria-expanded={sortMenuOpen}
              aria-label="Сортировка товаров"
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] border transition-[background-color,border-color,color,transform] duration-150 active:scale-95 cursor-pointer ${
                isSortActive || sortMenuOpen
                  ? 'bg-[#141417] text-white font-medium border-white/50'
                  : 'bg-[#0a0a0b] text-[#cccccc] border-[#202022] hover:border-[#444444] hover:text-white card-specular'
              }`}
            >
              <ArrowUpDown className="w-3 h-3 shrink-0 opacity-80" />
              <span className="truncate">{activeSortLabel}</span>
              <ChevronDown
                className={`w-3 h-3 shrink-0 opacity-70 transition-transform duration-150 ${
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
                <div className="absolute right-0 mt-2 w-48 z-50 rounded-2xl bg-[#0b0b0e] border border-[#26262a] card-specular shadow-[0_14px_35px_rgba(0,0,0,0.9)] p-1.5 space-y-1 animate-[slideDown_0.15s_ease-out]">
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
                            : 'text-[#cccccc] hover:bg-[#16161a] hover:text-white'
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

      {/* Active Search / Price Pills (smoothly expands when inline search bar is collapsed) */}
      <div
        className={`grid transition-[grid-template-rows,opacity] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          !searchOpen && (searchQuery.trim() || minPrice || maxPrice)
            ? 'grid-rows-[1fr] opacity-100 pointer-events-auto'
            : 'grid-rows-[0fr] opacity-0 pointer-events-none'
        }`}
      >
        <div className="overflow-hidden">
          <div className="max-w-6xl mx-auto px-4 pb-2.5 flex items-center flex-wrap gap-2">
            {searchQuery.trim() && (
              <div className="flex items-center gap-1 min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    haptic.light();
                    onOpenSearch?.();
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#141418] border border-white/25 text-white text-[11px] min-w-0 cursor-pointer hover:border-white/50 transition-colors"
                >
                  <Search className="w-3 h-3 shrink-0 text-[#999999]" />
                  <span className="truncate">«{searchQuery.trim()}»</span>
                  {typeof totalResults === 'number' && (
                    <span className="text-[#888888] shrink-0">({totalResults})</span>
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
                    className="w-6 h-6 rounded-full border border-[#242428] bg-[#0d0d10] text-[#888888] hover:text-white hover:border-white flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            )}

            {(minPrice || maxPrice) && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    haptic.light();
                    onOpenSearch?.();
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#141418] border border-white/25 text-white text-[11px] cursor-pointer hover:border-white/50 transition-colors"
                >
                  <span>
                    {minPrice && maxPrice
                      ? `Цена: ${minPrice}–${maxPrice} ₽`
                      : minPrice
                      ? `Цена: от ${minPrice} ₽`
                      : `Цена: до ${maxPrice} ₽`}
                  </span>
                </button>
                {typeof onClearPrice === 'function' && (
                  <button
                    type="button"
                    onClick={() => {
                      haptic.light();
                      onClearPrice();
                    }}
                    aria-label="Сбросить цену"
                    className="w-6 h-6 rounded-full border border-[#242428] bg-[#0d0d10] text-[#888888] hover:text-white hover:border-white flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Custom Brand Picker Bottom Sheet */}
      {brandSheetOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div
            className="fixed inset-0 touch-none bg-black/85 animate-backdrop-in"
            onClick={() => {
              haptic.light();
              setBrandSheetOpen(false);
            }}
          />
          <div className="relative z-10 w-full max-w-md bg-[#08080a] border border-[#222226] card-specular rounded-t-2xl sm:rounded-2xl max-h-[78dvh] flex flex-col overflow-hidden shadow-2xl animate-sheet-up">
            {/* Sheet Header */}
            <div className="flex items-center justify-between px-4 py-3.5 border-b border-[#151518] bg-black">
              <div className="flex items-center gap-2 min-w-0">
                <Tag className="w-3.5 h-3.5 text-white shrink-0" />
                <span className="text-xs font-semibold uppercase tracking-wider text-white truncate">
                  {activeCategoryName ? `Бренды · ${activeCategoryName}` : 'Выбор бренда'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  haptic.light();
                  setBrandSheetOpen(false);
                }}
                aria-label="Закрыть выбор бренда"
                className="w-8 h-8 rounded-full border border-[#222226] flex items-center justify-center text-[#888888] hover:text-white hover:border-white transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Quick Brand Search */}
            <div className="px-4 pt-3 pb-2 border-b border-[#121215]">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#666666] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={brandQuery}
                  onChange={(e) => setBrandQuery(e.target.value)}
                  placeholder="Найти бренд..."
                  className="w-full bg-black border border-[#222226] focus:border-white text-white text-xs pl-9 pr-8 py-2 rounded-full outline-none placeholder-[#555555] transition-colors"
                />
                {brandQuery && (
                  <button
                    type="button"
                    onClick={() => setBrandQuery('')}
                    aria-label="Очистить"
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#666666] hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Brand List */}
            <div className="overflow-y-auto overscroll-contain p-3.5 space-y-1.5 safe-pb">
              {!brandQuery.trim() && (
                <button
                  type="button"
                  onClick={() => {
                    haptic.select();
                    onBrandChange('all');
                    setBrandSheetOpen(false);
                  }}
                  className={`w-full px-3.5 py-2.5 rounded-xl border text-xs flex items-center justify-between transition-colors cursor-pointer ${
                    brandFilter === 'all'
                      ? 'bg-white text-black border-white font-semibold'
                      : 'bg-black text-[#cccccc] border-[#1a1a1f] hover:border-[#333338] hover:text-white'
                  }`}
                >
                  <span>Все бренды</span>
                  {brandFilter === 'all' && <Check className="w-3.5 h-3.5 shrink-0" />}
                </button>
              )}

              {filteredBrands.length === 0 ? (
                <p className="text-xs text-[#666666] text-center py-6">
                  Бренд не найден
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-1.5">
                  {filteredBrands.map((b) => {
                    const active = brandFilter === b.name;
                    return (
                      <button
                        key={b.name}
                        type="button"
                        onClick={() => {
                          haptic.select();
                          onBrandChange(b.name);
                          setBrandSheetOpen(false);
                        }}
                        className={`w-full px-3.5 py-2.5 rounded-xl border text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                          active
                            ? 'bg-white text-black border-white font-semibold'
                            : 'bg-black text-[#cccccc] border-[#1a1a1f] hover:border-[#333338] hover:text-white'
                        }`}
                      >
                        <span className="truncate">{b.name}</span>
                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={`text-[10.5px] px-2 py-0.5 rounded-full ${
                              active
                                ? 'bg-black/15 text-black'
                                : 'bg-[#141418] text-[#777777]'
                            }`}
                          >
                            {b.count}
                          </span>
                          {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default memo(CategoryFilter);
