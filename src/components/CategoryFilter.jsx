import React, { memo } from 'react';
import { ArrowUpDown, ChevronDown, Tag } from 'lucide-react';
import { CATEGORIES, AVAILABILITY_OPTIONS } from '../data/products';
import { haptic } from '../utils/telegram';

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
  onSortChange
}) {
  const activeSortLabel = SORT_LABELS[sortBy] || SORT_LABELS.newest;
  const isBrandActive = brandFilter !== 'all';
  const isSortActive = sortBy !== 'newest';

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

      {/* Compact Brand & Sort Dropdown Row */}
      <div className="max-w-6xl mx-auto px-4 pb-2.5 flex items-center gap-2">
        {typeof onBrandChange === 'function' && availableBrands.length > 0 && (
          <div
            className={`relative inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] border transition-colors min-w-0 max-w-[52%] ${
              isBrandActive
                ? 'bg-white text-black font-semibold border-white'
                : 'bg-[#0a0a0b] text-[#cccccc] border-[#202022] hover:border-[#444444]'
            }`}
          >
            <Tag className="w-3 h-3 shrink-0 opacity-80" />
            <span className="truncate">
              {isBrandActive ? brandFilter : 'Бренд: Все'}
            </span>
            <ChevronDown className="w-3 h-3 shrink-0 opacity-70" />
            <select
              value={brandFilter}
              onChange={(e) => {
                haptic.select();
                onBrandChange(e.target.value);
              }}
              aria-label="Фильтр по бренду"
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer bg-black text-white"
            >
              <option value="all">Все бренды</option>
              {availableBrands.map((b) => (
                <option key={b.name} value={b.name}>
                  {b.name} ({b.count})
                </option>
              ))}
            </select>
          </div>
        )}

        {typeof onSortChange === 'function' && (
          <div
            className={`relative inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] border transition-colors min-w-0 ml-auto ${
              isSortActive
                ? 'bg-[#141417] text-white font-medium border-white/50'
                : 'bg-[#0a0a0b] text-[#cccccc] border-[#202022] hover:border-[#444444]'
            }`}
          >
            <ArrowUpDown className="w-3 h-3 shrink-0 opacity-80" />
            <span className="truncate">{activeSortLabel}</span>
            <ChevronDown className="w-3 h-3 shrink-0 opacity-70" />
            <select
              value={sortBy}
              onChange={(e) => {
                haptic.select();
                onSortChange(e.target.value);
              }}
              aria-label="Сортировка товаров"
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer bg-black text-white"
            >
              <option value="newest">Сначала новые</option>
              <option value="price-asc">Сначала дешевле</option>
              <option value="price-desc">Сначала дороже</option>
            </select>
          </div>
        )}
      </div>
    </div>
  );
}

export default memo(CategoryFilter);
