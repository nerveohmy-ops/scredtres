import React, { memo } from 'react';
import { LayoutGrid, Heart, ShoppingBag, User, Shield, MessageSquareText } from 'lucide-react';
import { haptic } from '../utils/telegram';
import { ROLES } from '../utils/roles';

function BottomNav({
  activeTab,
  onSelectTab,
  cartCount,
  favoritesCount,
  role = ROLES.USER
}) {
  const isStaff = role === ROLES.ADMIN || role === ROLES.SUPPORT;

  const tabs = [
    { id: 'catalog', label: 'Каталог', shortLabel: 'Каталог', icon: LayoutGrid },
    { id: 'favorites', label: 'Избранное', shortLabel: 'Избр.', icon: Heart, hasBadge: favoritesCount > 0 },
    { id: 'cart', label: 'Корзина', shortLabel: 'Корзина', icon: ShoppingBag, badgeText: cartCount > 0 ? `${cartCount}` : null },
    { id: 'reviews', label: 'Отзывы', shortLabel: 'Отзывы', icon: MessageSquareText },
    { id: 'profile', label: 'Профиль', shortLabel: 'Профиль', icon: User },
    ...(isStaff ? [{ id: 'admin', label: role === ROLES.ADMIN ? 'Админ' : 'Панель', shortLabel: role === ROLES.ADMIN ? 'Админ' : 'Панель', icon: Shield }] : [])
  ];

  const activeIndex = tabs.findIndex((t) => t.id === activeTab);

  return (
    <div
      className="fixed bottom-0 left-0 right-0 z-40 pointer-events-none px-3 sm:px-4 pt-3 bg-gradient-to-t from-black via-black/75 to-transparent"
      style={{ paddingBottom: 'max(10px, env(safe-area-inset-bottom))' }}
    >
      <nav
        aria-label="Основная навигация"
        className="pointer-events-auto max-w-[340px] sm:max-w-[380px] mx-auto rounded-full bg-[#0a0a0d]/[0.97] border border-white/[0.12] p-1.5 shadow-[0_10px_26px_rgba(0,0,0,0.88),inset_0_1px_0_rgba(255,255,255,0.1)]"
      >
        <div
          className="relative grid items-center"
          style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}
        >
          {/* Smooth gliding monochrome active capsule */}
          {activeIndex >= 0 && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-0 bottom-0 left-0 rounded-full bg-white transition-transform duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform"
              style={{
                width: `${100 / tabs.length}%`,
                transform: `translate3d(${activeIndex * 100}%, 0, 0)`
              }}
            />
          )}

          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;

            return (
              <button
                key={tab.id}
                type="button"
                aria-label={tab.label}
                title={tab.label}
                onClick={() => {
                  haptic.select();
                  onSelectTab(tab.id);
                }}
                className={`relative z-10 flex items-center justify-center h-11 min-w-0 rounded-full transition-[color,transform] duration-150 active:scale-90 cursor-pointer ${
                  isActive
                    ? 'text-black'
                    : 'text-[#84848c] hover:text-white'
                }`}
              >
                <div className="relative flex items-center justify-center">
                  <Icon
                    className={`w-[21px] h-[21px] sm:w-[22px] sm:h-[22px] shrink-0 transition-transform duration-150 ${
                      isActive ? 'scale-105' : ''
                    }`}
                    strokeWidth={isActive ? 2.25 : 1.85}
                  />
                  {tab.hasBadge && (
                    <span
                      className={`absolute -top-0.5 -right-1 w-2 h-2 rounded-full ${
                        isActive
                          ? 'bg-black'
                          : 'bg-white'
                      }`}
                    />
                  )}
                  {tab.badgeText && (
                    <span className="animate-badge-pop absolute -top-1.5 -right-2.5 min-w-[16px] h-[16px] bg-white text-black text-[9.5px] font-bold rounded-full flex items-center justify-center px-1 shadow-sm border border-black/20 tabular-nums">
                      {tab.badgeText}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

export default memo(BottomNav);
