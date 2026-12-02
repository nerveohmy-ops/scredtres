import React, { useState, useEffect } from 'react';
import { X, Trash2, Plus, Minus, ShoppingBag, ImageOff, AlertCircle, Tag } from 'lucide-react';
import { haptic, openTelegramLink } from '../utils/telegram';
import { formatPrice, getItemStockLimit } from '../utils/store';
import { validatePromoCodeServer } from '../utils/api';

export default function CartDrawer({
  isOpen,
  onClose,
  items,
  promos = [],
  appliedPromo = null,
  onAppliedPromoChange,
  usedPromoCodes = [],
  hasPromos = false,
  dbConfigured = false,
  isBrowserGuest = false,
  cartNotice = '',
  onDismissCartNotice,
  settings,
  onUpdateQuantity,
  onChangeSize,
  onRemoveItem,
  onProceedToCheckout
}) {
  const [promoInput, setPromoInput] = useState('');
  const [promoError, setPromoError] = useState('');
  const [checkingPromo, setCheckingPromo] = useState(false);

  const setAppliedPromo = (next) => {
    onAppliedPromoChange?.(next);
  };

  useEffect(() => {
    if (items.length === 0) {
      onAppliedPromoChange?.(null);
      setPromoError('');
      setPromoInput('');
    }
  }, [items.length, onAppliedPromoChange]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const STANDARD_SHIPPING_COST = settings?.standardShippingCost ?? 490;

  const subtotal = items.reduce((sum, item) => sum + item.product.price * item.quantity, 0);
  const totalQuantity = items.reduce((sum, item) => sum + item.quantity, 0);

  const usedPromoSet = new Set(
    (Array.isArray(usedPromoCodes) ? usedPromoCodes : []).map((c) => String(c || '').trim().toUpperCase())
  );

  const handleApplyPromo = async (e) => {
    e.preventDefault();
    haptic.medium();
    const code = promoInput.trim().toUpperCase();
    if (!code) return;

    if (usedPromoSet.has(code)) {
      setPromoError('Вы уже использовали этот промокод ранее');
      haptic.error();
      return;
    }

    if (dbConfigured) {
      setCheckingPromo(true);
      const res = await validatePromoCodeServer(code);
      setCheckingPromo(false);
      if (res.ok && res.promo) {
        setAppliedPromo(res.promo);
        setPromoError('');
        haptic.success();
      } else {
        setPromoError(res.error || 'Промокод не найден');
        haptic.error();
      }
      return;
    }

    const match = promos.find((p) => p.code.toUpperCase() === code);
    if (match) {
      if (match.expiresAt && Date.parse(match.expiresAt) < Date.now()) {
        setPromoError('Срок действия промокода истёк');
        haptic.error();
        return;
      }
      if (match.maxUses && Number(match.usedCount || 0) >= Number(match.maxUses)) {
        setPromoError('Лимит использований промокода исчерпан');
        haptic.error();
        return;
      }
      setAppliedPromo(match);
      setPromoError('');
      haptic.success();
    } else {
      setPromoError('Промокод не найден');
      haptic.error();
    }
  };

  const missingItems =
    appliedPromo?.minItems && totalQuantity < Number(appliedPromo.minItems)
      ? Number(appliedPromo.minItems) - totalQuantity
      : 0;
  const missingSubtotal =
    appliedPromo?.minSubtotal && subtotal < Number(appliedPromo.minSubtotal)
      ? Number(appliedPromo.minSubtotal) - subtotal
      : 0;
  const isPromoActive = Boolean(appliedPromo && missingItems === 0 && missingSubtotal === 0);

  const discountAmount = isPromoActive
    ? Math.round((subtotal * Number(appliedPromo.discountPercent)) / 100)
    : 0;

  const shippingCost = items.length === 0 ? 0 : STANDARD_SHIPPING_COST;

  const total = Math.max(0, subtotal - discountAmount + shippingCost);

  return (
    <div
      aria-hidden={!isOpen}
      className={`fixed inset-0 z-50 flex justify-end transition-[visibility] duration-300 ${
        isOpen ? 'visible pointer-events-auto' : 'invisible pointer-events-none'
      }`}
    >
      {/* Backdrop */}
      <div
        onClick={() => {
          haptic.light();
          onClose();
        }}
        className={`fixed inset-0 touch-none bg-black/82 transition-opacity duration-300 ease-out ${
          isOpen ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* Slide-in Drawer Panel */}
      <div
        className={`relative w-full max-w-md bg-[#050506] border-l border-[#1a1a1f] h-full flex flex-col z-10 shadow-2xl transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform ${
          isOpen ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        {/* Header */}
        <div className="px-4 py-3.5 border-b border-[#141418] bg-black flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <ShoppingBag className="w-4 h-4 text-white" />
            <span className="text-xs font-semibold tracking-wider text-white uppercase">
              Корзина ({totalQuantity})
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              haptic.light();
              onClose();
            }}
            aria-label="Закрыть корзину"
            className="w-8 h-8 rounded-full border border-[#222226] bg-[#0b0b0d] flex items-center justify-center text-[#888888] hover:text-white hover:border-white/60 active:scale-90 transition-all cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Items List */}
        <div className="flex-1 overflow-y-auto overscroll-contain px-3.5 py-3.5 space-y-3">
          {cartNotice && (
            <div className="p-3 rounded-2xl bg-[#111114] border border-[#28282f] text-xs text-[#e5e5e5] flex items-start justify-between gap-2 animate-fade-up">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-white shrink-0 mt-0.5" />
                <span>{cartNotice}</span>
              </div>
              {onDismissCartNotice && (
                <button
                  type="button"
                  onClick={onDismissCartNotice}
                  className="text-[#777777] hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}

          {isBrowserGuest && items.length > 0 && (
            <div className="p-3 rounded-2xl bg-[#101013] border border-[#26262c] text-xs text-[#cccccc] flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-white shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p>
                  Вы просматриваете магазин в браузере. Для оформления заказа откройте приложение в Telegram.
                </p>
                <button
                  type="button"
                  onClick={() => openTelegramLink('https://t.me/dybriansik')}
                  className="text-white underline underline-offset-4 cursor-pointer"
                >
                  Связаться с @dybriansik
                </button>
              </div>
            </div>
          )}

          {items.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center p-6 space-y-4 animate-fade-up">
              <div className="w-14 h-14 rounded-full bg-[#0e0e11] border border-[#1f1f24] flex items-center justify-center">
                <ShoppingBag className="w-6 h-6 text-[#55555d]" />
              </div>
              <div className="space-y-1">
                <div className="text-xs font-semibold text-white uppercase tracking-wider">
                  Корзина пуста
                </div>
                <p className="text-xs text-[#777777] font-light max-w-xs">
                  Добавьте позиции из каталога в наличии или под заказ из Китая
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  haptic.medium();
                  onClose();
                }}
                className="btn-sheen px-6 py-3 rounded-full bg-white text-black text-xs font-semibold uppercase tracking-wider hover:bg-[#dddddd] active:scale-95 transition-all cursor-pointer"
              >
                В каталог
              </button>
            </div>
          ) : (
            (() => {
              const productOccurrences = new Map();
              return items.map((item) => {
                const occ = productOccurrences.get(item.product.id) || 0;
                productOccurrences.set(item.product.id, occ + 1);
                const stableKey = `${item.product.id}#${occ}`;
                const thumb = item.product.images && item.product.images[0];
                const isPreOrder = item.product.availability === 'pre_order';
                const stockLimit = getItemStockLimit(item.product, item.size);
                const maxQty = stockLimit !== null ? Math.max(1, stockLimit) : 99;
                const sizes =
                  Array.isArray(item.product.sizes) && item.product.sizes.length > 0
                    ? item.product.sizes
                    : [item.size];

                return (
                  <div
                    key={stableKey}
                    className="p-3.5 bg-[#0a0a0c] border border-[#1b1b21] hover:border-[#2a2a33] card-specular rounded-2xl transition-colors duration-200"
                  >
                    {/* Top Product Row */}
                    <div className="flex gap-3.5 items-stretch">
                      {/* Photo */}
                      <div className="w-[84px] h-[98px] bg-[#111115] border border-[#1f1f25] rounded-xl overflow-hidden shrink-0 flex items-center justify-center">
                        {thumb ? (
                          <img
                            src={thumb}
                            alt={item.product.name}
                            decoding="sync"
                            className="w-full h-full object-cover object-center"
                          />
                        ) : (
                          <ImageOff className="w-4 h-4 text-[#444444]" />
                        )}
                      </div>

                      {/* Details + Inline Size Selector */}
                      <div className="flex-1 min-w-0 flex flex-col justify-between">
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              {item.product.brand && (
                                <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#77777e] truncate leading-tight">
                                  {item.product.brand}
                                </div>
                              )}
                              <h4 className="text-[13px] font-semibold text-white leading-snug line-clamp-2 mt-0.5">
                                {item.product.name}
                              </h4>
                            </div>

                            <button
                              type="button"
                              onClick={() => {
                                haptic.light();
                                onRemoveItem(item.product.id, item.size);
                              }}
                              aria-label="Удалить"
                              className="w-7 h-7 rounded-full border border-[#1e1e24] bg-[#0f0f13] text-[#77777e] hover:text-white hover:border-white/40 active:scale-90 flex items-center justify-center shrink-0 transition-all cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <div className="flex items-center flex-wrap gap-1.5 mt-1.5 text-[10.5px] text-[#808088]">
                            <span
                              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                isPreOrder ? 'bg-[#777780]' : 'bg-emerald-400'
                              }`}
                            />
                            <span>{isPreOrder ? 'Под заказ' : 'В наличии'}</span>
                            {stockLimit !== null && (
                              <>
                                <span className="text-[#44444c]">·</span>
                                <span className="text-[#a8a8b0]">ост. {stockLimit} шт.</span>
                              </>
                            )}
                          </div>
                        </div>

                        {/* Size Pills (no duplicate text label above) */}
                        <div className="mt-2.5 flex items-center flex-wrap gap-1">
                          <span className="text-[10px] uppercase tracking-wider text-[#66666e] mr-0.5">
                            Размер:
                          </span>
                          {typeof onChangeSize === 'function' && sizes.length > 1 ? (
                            sizes.map((sz) => {
                              const szLimit = getItemStockLimit(item.product, sz);
                              const outOfStock = szLimit !== null && szLimit <= 0;
                              const isSelected = sz === item.size;
                              return (
                                <button
                                  key={sz}
                                  type="button"
                                  disabled={outOfStock}
                                  onClick={() => {
                                    if (isSelected || outOfStock) return;
                                    haptic.select();
                                    onChangeSize(item.product.id, item.size, sz);
                                  }}
                                  aria-label={`Выбрать размер ${sz}`}
                                  className={`h-6 min-w-[26px] px-2 rounded-lg text-[10.5px] font-medium border transition-colors duration-150 ${
                                    isSelected
                                      ? 'bg-white text-black border-white font-semibold shadow-sm cursor-default'
                                      : outOfStock
                                      ? 'bg-black text-[#44444c] border-[#18181e] line-through cursor-not-allowed'
                                      : 'bg-[#111115] text-[#aaaaaa] border-[#24242b] hover:border-white/60 hover:text-white cursor-pointer'
                                  }`}
                                >
                                  {sz}
                                </button>
                              );
                            })
                          ) : (
                            <span className="px-2 py-0.5 rounded-lg bg-[#141419] border border-[#24242b] text-[10.5px] font-semibold text-white">
                              {item.size}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Bottom Stepper & Price Bar */}
                    <div className="mt-3 pt-2.5 border-t border-[#15151a] flex items-center justify-between gap-2">
                      <div className="inline-flex items-center gap-0.5 bg-black border border-[#222229] rounded-full h-8 px-1">
                        <button
                          type="button"
                          onClick={() => {
                            haptic.light();
                            onUpdateQuantity(item.product.id, item.size, item.quantity - 1);
                          }}
                          aria-label="Уменьшить количество"
                          className="w-7 h-7 rounded-full flex items-center justify-center text-[#888888] hover:text-white active:scale-90 transition-all cursor-pointer"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="w-6 text-center text-xs font-semibold text-white tabular-nums">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          disabled={item.quantity >= maxQty}
                          onClick={() => {
                            haptic.light();
                            onUpdateQuantity(item.product.id, item.size, item.quantity + 1);
                          }}
                          aria-label="Увеличить количество"
                          className="w-7 h-7 rounded-full flex items-center justify-center text-[#888888] hover:text-white disabled:opacity-30 disabled:cursor-not-allowed active:scale-90 transition-all cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="flex items-baseline gap-2 min-w-0">
                        {item.quantity > 1 && (
                          <span className="text-[10.5px] text-[#66666e] tabular-nums">
                            {item.quantity} × {formatPrice(item.product.price)}
                          </span>
                        )}
                        <span className="text-[14px] font-bold text-white tabular-nums tracking-tight">
                          {formatPrice(item.product.price * item.quantity)}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              });
            })()
          )}
        </div>

        {/* Footer */}
        {items.length > 0 && (
          <div className="p-4 border-t border-[#141418] bg-black space-y-3 safe-pb">
            {(hasPromos || promos.length > 0) && (
              <div className="space-y-2">
                <form onSubmit={handleApplyPromo} className="flex items-center gap-2 w-full">
                  <input
                    type="text"
                    value={promoInput}
                    onChange={(e) => {
                      setPromoInput(e.target.value);
                      if (promoError) setPromoError('');
                    }}
                    placeholder="Промокод"
                    className="flex-1 min-w-0 w-0 bg-[#0b0b0e] border border-[#222228] focus:border-white text-xs text-white px-3.5 py-2.5 rounded-full outline-none uppercase placeholder-[#55555d] transition-colors"
                  />
                  <button
                    type="submit"
                    disabled={checkingPromo}
                    className="shrink-0 px-3.5 sm:px-4 py-2.5 rounded-full border border-[#282830] hover:border-white bg-[#0d0d11] text-[11px] sm:text-xs font-medium text-white uppercase tracking-wider active:scale-95 transition-all cursor-pointer disabled:opacity-50"
                  >
                    {checkingPromo ? '...' : 'Применить'}
                  </button>
                </form>

                {appliedPromo && (
                  <div className="animate-fade-up rounded-xl bg-[#0e0e13] border border-[#26262f] px-3 py-2 space-y-1">
                    <div className="text-xs text-white flex justify-between items-center gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <Tag className="w-3.5 h-3.5 text-white shrink-0" />
                        <span className="truncate font-medium">
                          {appliedPromo.code} (-{appliedPromo.discountPercent}%)
                        </span>
                        {!isPromoActive && (
                          <span className="text-[#888888] text-[10.5px] shrink-0">· не активен</span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          haptic.light();
                          setAppliedPromo(null);
                        }}
                        aria-label="Убрать промокод"
                        className="text-[#888888] hover:text-white active:scale-90 transition-all cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    {!isPromoActive && (
                      <div className="text-[11px] text-[#aaaaaa]">
                        Для скидки добавьте ещё:{' '}
                        {[
                          missingItems > 0 ? `${missingItems} шт.` : null,
                          missingSubtotal > 0 ? `на ${formatPrice(missingSubtotal)}` : null
                        ]
                          .filter(Boolean)
                          .join(' и ')}
                        .
                      </div>
                    )}
                  </div>
                )}

                {promoError && (
                  <div className="animate-fade-up text-xs text-red-400/90 px-1">{promoError}</div>
                )}
              </div>
            )}

            {/* Calculations */}
            <div className="space-y-1 text-xs text-[#888888] px-0.5">
              <div className="flex justify-between">
                <span>Сумма:</span>
                <span className="text-white tabular-nums">{formatPrice(subtotal)}</span>
              </div>
              {isPromoActive && discountAmount > 0 && (
                <div className="flex justify-between text-emerald-400 animate-fade-up">
                  <span>Скидка:</span>
                  <span className="tabular-nums">-{formatPrice(discountAmount)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span>Доставка СДЭК:</span>
                <span className="tabular-nums">
                  {shippingCost === 0 ? '0 ₽' : formatPrice(shippingCost)}
                </span>
              </div>
              {shippingCost > 0 && (
                <div className="text-[10px] text-[#66666d]">
                  Самовывоз в Благовещенске — 0 ₽ (выбирается при оформлении)
                </div>
              )}
              <div className="flex justify-between pt-2 border-t border-[#141418] text-sm text-white font-semibold">
                <span>Итого к оплате:</span>
                <span className="tabular-nums">{formatPrice(total)}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                haptic.heavy();
                onProceedToCheckout({
                  items,
                  subtotal,
                  discountAmount,
                  shippingCost,
                  total,
                  appliedPromo
                });
              }}
              className="btn-sheen w-full py-3.5 rounded-full bg-white text-black hover:bg-[#e5e5e5] active:scale-[0.98] text-xs font-semibold tracking-wider uppercase transition-all cursor-pointer shadow-[0_0_24px_rgba(255,255,255,0.12)]"
            >
              Перейти к оформлению
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
