import React from 'react';
import { LayoutGrid, Heart, ShoppingBag, User, Shield, MessageSquareText } from 'lucide-react';
import { haptic } from '../utils/telegram';
import { ROLES } from '../utils/roles';

export default function BottomNav({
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
        className="pointer-events-auto max-w-md mx-auto rounded-[26px] bg-[#0b0b0e]/90 backdrop-blur-xl border border-white/[0.12] p-1.5 shadow-[0_14px_38px_rgba(0,0,0,0.9),inset_0_1px_0_rgba(255,255,255,0.12)]"
      >
        <div
          className="relative grid items-center"
          style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}
        >
          {/* Smooth gliding monochrome active capsule */}
          {activeIndex >= 0 && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-0 bottom-0 left-0 rounded-[20px] bg-white shadow-[0_4px_18px_rgba(255,255,255,0.24)] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
              style={{
                width: `${100 / tabs.length}%`,
                transform: `translateX(${activeIndex * 100}%)`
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
                onClick={() => {
                  haptic.select();
                  onSelectTab(tab.id);
                }}
                className={`relative z-10 flex flex-col items-center justify-center min-w-0 py-1.5 px-0.5 rounded-[20px] transition-colors duration-200 active:scale-90 cursor-pointer ${
                  isActive
                    ? 'text-black'
                    : 'text-[#84848c] hover:text-white'
                }`}
              >
                <div className="relative">
                  <Icon
                    className={`w-[17px] h-[17px] shrink-0 transition-transform duration-200 ${
                      isActive ? 'scale-105' : ''
                    }`}
                    strokeWidth={isActive ? 2.25 : 1.85}
                  />
                  {tab.hasBadge && (
                    <span
                      className={`absolute -top-0.5 -right-1 w-1.5 h-1.5 rounded-full ${
                        isActive
                          ? 'bg-black'
                          : 'bg-white shadow-[0_0_6px_rgba(255,255,255,0.9)]'
                      }`}
                    />
                  )}
                  {tab.badgeText && (
                    <span className="absolute -top-1.5 -right-2.5 min-w-[15px] h-[15px] bg-white text-black text-[9px] font-bold rounded-full flex items-center justify-center px-1 shadow-sm border border-black/20">
                      {tab.badgeText}
                    </span>
                  )}
                </div>

                <span
                  className={`text-[9px] sm:text-[9.5px] mt-0.5 tracking-tight leading-none truncate max-w-full transition-colors ${
                    isActive ? 'font-bold text-black' : 'font-medium text-inherit'
                  }`}
                >
                  <span className="sm:hidden">{isStaff ? tab.shortLabel : tab.label}</span>
                  <span className="hidden sm:inline">{tab.label}</span>
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
