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

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-40 bg-[#050505]/92 backdrop-blur-md border-t border-[#161616] safe-pb">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/15 to-transparent"
      />
      <div className="max-w-lg mx-auto flex items-center justify-around py-1.5 sm:py-2 px-1 sm:px-2">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;

          return (
            <button
              key={tab.id}
              onClick={() => {
                haptic.select();
                onSelectTab(tab.id);
              }}
              className={`relative flex flex-col items-center justify-center flex-1 min-w-0 px-0.5 py-1 transition-all duration-200 active:scale-90 cursor-pointer ${
                isActive ? 'text-white' : 'text-[#666666] hover:text-[#a0a0a0]'
              }`}
            >
              {/* Active top spotlight indicator */}
              <span
                aria-hidden="true"
                className={`absolute -top-1.5 h-[2px] rounded-full bg-white transition-all duration-250 ${
                  isActive
                    ? 'w-5 opacity-100 shadow-[0_0_10px_rgba(255,255,255,0.85)]'
                    : 'w-0 opacity-0'
                }`}
              />
              <div
                className={`relative px-2.5 py-1 rounded-full transition-colors duration-200 ${
                  isActive ? 'bg-white/10' : 'bg-transparent'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {tab.hasBadge && (
                  <span className="absolute top-0.5 right-1.5 w-1.5 h-1.5 bg-white rounded-full shadow-[0_0_6px_rgba(255,255,255,0.9)]"></span>
                )}
                {tab.badgeText && (
                  <span className="absolute -top-0.5 right-0.5 min-w-[14px] h-[14px] bg-white text-black text-[9px] font-bold rounded-full flex items-center justify-center px-0.5 shadow-sm">
                    {tab.badgeText}
                  </span>
                )}
              </div>
              <span className={`text-[9px] sm:text-[10px] mt-0.5 tracking-tighter sm:tracking-tight leading-none truncate max-w-full transition-colors ${
                isActive ? 'font-semibold text-white' : 'text-[#666666]'
              }`}>
                <span className="sm:hidden">{isStaff ? tab.shortLabel : tab.label}</span>
                <span className="hidden sm:inline">{tab.label}</span>
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
