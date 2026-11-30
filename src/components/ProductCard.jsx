import React, { useState, useRef, useEffect, memo } from 'react';
import { Heart, Check, ImageOff, ShoppingBag, Layers } from 'lucide-react';
import { haptic } from '../utils/telegram';
import { formatPrice } from '../utils/store';

function ProductCard({
  product,
  onSelectProduct,
  isFavorite,
  onToggleFavorite,
  onQuickAddToCart
}) {
  const [justAdded, setJustAdded] = useState(false);
  const [imgError, setImgError] = useState(false);
  const addedTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (addedTimerRef.current) clearTimeout(addedTimerRef.current);
    };
  }, []);

  const images = Array.isArray(product.images) ? product.images : [];
  const primaryImage = images.length > 0 ? images[0] : null;
  const isInStock = product.availability === 'in_stock';
  const sizes = Array.isArray(product.sizes) && product.sizes.length > 0 ? product.sizes : ['ONE SIZE'];
  const defaultSize = sizes[0];
  const visibleSizes = sizes.slice(0, 4);
  const extraSizesCount = Math.max(0, sizes.length - visibleSizes.length);

  const priceNum = Number(product.price) || 0;
  const oldPriceNum = Number(product.oldPrice) || 0;
  const hasDiscount = oldPriceNum > priceNum && priceNum > 0;
  const discountPercent = hasDiscount
    ? Math.round(((oldPriceNum - priceNum) / oldPriceNum) * 100)
    : 0;

  const handleQuickAdd = (e) => {
    e.stopPropagation();
    haptic.medium();
    onQuickAddToCart(product, defaultSize);
    setJustAdded(true);
    if (addedTimerRef.current) clearTimeout(addedTimerRef.current);
    addedTimerRef.current = setTimeout(() => setJustAdded(false), 1200);
  };

  const handleFavoriteClick = (e) => {
    e.stopPropagation();
    haptic.light();
    onToggleFavorite(product.id);
  };

  return (
    <article
      onClick={() => {
        haptic.light();
        onSelectProduct(product);
      }}
      className="product-card-opt card-specular group flex flex-col rounded-2xl bg-[#0a0a0c] border border-[#1c1c1f] hover:border-white/30 active:scale-[0.985] overflow-hidden transition-all duration-200 cursor-pointer"
    >
      {/* Full-bleed 4:5 Editorial Photo Stage */}
      <div className="relative aspect-[4/5] bg-[#111114] overflow-hidden">
        {primaryImage && !imgError ? (
          <img
            src={primaryImage}
            alt={product.name}
            width={400}
            height={500}
            decoding="async"
            loading="lazy"
            onError={() => setImgError(true)}
            className="w-full h-full object-cover object-center transition-transform duration-500 ease-out group-hover:scale-[1.04]"
          />
        ) : (
          <div className="w-full h-full studio-stage flex flex-col items-center justify-center text-[#3a3a3a] gap-1.5 p-3 text-center">
            <ImageOff className="w-5 h-5" />
            <span className="text-[10px] uppercase tracking-wider text-[#555555]">Нет фото</span>
          </div>
        )}

        {/* Seamless dark gradient fade into card body */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#0a0a0c] via-[#0a0a0c]/35 to-transparent"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-12 bg-gradient-to-b from-black/45 to-transparent"
        />

        {/* Top Left: Single clean availability pill */}
        <span
          className={`absolute top-2.5 left-2.5 px-2.5 py-1 rounded-full text-[9px] tracking-wide uppercase border leading-none ${
            isInStock
              ? 'bg-white text-black border-white font-bold shadow-sm'
              : 'bg-black/65 text-[#f0f0f0] border-white/15 font-medium'
          }`}
        >
          {isInStock ? 'В наличии' : 'Под заказ'}
        </span>

        {/* Top Right: Wishlist button */}
        <button
          type="button"
          onClick={handleFavoriteClick}
          aria-label="В избранное"
          className="absolute top-2 right-2 w-8 h-8 rounded-full bg-black/55 border border-white/15 flex items-center justify-center text-[#c5c5c5] hover:text-white hover:border-white/70 active:scale-90 transition-all cursor-pointer"
        >
          <Heart
            className={`w-3.5 h-3.5 transition-colors ${
              isFavorite ? 'fill-white text-white' : ''
            }`}
          />
        </button>

        {/* Bottom Left on photo: Discount & Multi-photo indicators */}
        {(hasDiscount || images.length > 1) && (
          <div className="absolute bottom-2 left-2.5 flex items-center gap-1.5">
            {hasDiscount && discountPercent >= 1 && (
              <span className="px-2 py-0.5 rounded-full bg-white text-black text-[9px] font-bold tracking-tight leading-none shadow-sm">
                -{discountPercent}%
              </span>
            )}
            {images.length > 1 && (
              <span className="px-1.5 py-0.5 rounded-full bg-black/70 border border-white/15 text-[9px] text-[#e0e0e0] inline-flex items-center gap-1 leading-none">
                <Layers className="w-2.5 h-2.5" />
                <span>{images.length}</span>
              </span>
            )}
          </div>
        )}
      </div>

      {/* Editorial Info & Price Footer */}
      <div className="px-3 pt-2 pb-3 flex-1 flex flex-col justify-between gap-2.5 bg-[#0a0a0c]">
        <div className="space-y-1">
          {product.brand && (
            <div className="text-[9px] font-medium uppercase tracking-[0.14em] text-[#777777] truncate">
              {product.brand}
            </div>
          )}

          <h3 className="text-[13px] font-medium text-white leading-[1.3] line-clamp-2 group-hover:text-[#ececec] transition-colors">
            {product.name}
          </h3>

          <div className="text-[10px] text-[#666666] truncate pt-0.5">
            {visibleSizes.join(' · ')}
            {extraSizesCount > 0 ? ` +${extraSizesCount}` : ''}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
          <div className="min-w-0 flex flex-col">
            {hasDiscount && (
              <span className="text-[10px] text-[#666666] line-through leading-tight">
                {formatPrice(oldPriceNum)}
              </span>
            )}
            <span className="text-[15px] font-bold tracking-tight text-white leading-tight">
              {formatPrice(priceNum)}
            </span>
          </div>

          <button
            type="button"
            onClick={handleQuickAdd}
            aria-label="Добавить в корзину"
            className={`h-8 px-2.5 rounded-full shrink-0 flex items-center justify-center gap-1 border text-[10px] font-semibold uppercase tracking-wider transition-all duration-200 active:scale-90 cursor-pointer ${
              justAdded
                ? 'bg-white text-black border-white scale-105 pill-active-glow'
                : 'bg-[#161619] border-white/15 text-white hover:bg-white hover:text-black hover:border-white'
            }`}
          >
            {justAdded ? (
              <Check className="w-3.5 h-3.5" />
            ) : (
              <ShoppingBag className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>
    </article>
  );
}

export default memo(ProductCard);
