import React, { useState, useRef, useEffect, memo } from 'react';
import { Heart, Check, ImageOff, ShoppingBag, Layers } from 'lucide-react';
import { haptic } from '../utils/telegram';
import { formatPrice } from '../utils/store';

function ProductCard({
  product,
  onSelectProduct,
  isFavorite,
  likesCount = 0,
  onToggleFavorite,
  onQuickAddToCart,
  priority = false
}) {
  const [justAdded, setJustAdded] = useState(false);
  const [justLiked, setJustLiked] = useState(false);
  const [imgError, setImgError] = useState(false);
  const addedTimerRef = useRef(null);
  const likedTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (addedTimerRef.current) clearTimeout(addedTimerRef.current);
      if (likedTimerRef.current) clearTimeout(likedTimerRef.current);
    };
  }, []);

  const images = Array.isArray(product.images) ? product.images : [];
  const primaryImage = images.length > 0 ? images[0] : null;
  const isInStock = product.availability === 'in_stock';
  const sizes = Array.isArray(product.sizes) && product.sizes.length > 0 ? product.sizes : ['ONE SIZE'];
  const sizeStockMap =
    isInStock && product.sizeStock && typeof product.sizeStock === 'object' ? product.sizeStock : {};
  const availableSizes = sizes.filter((sz) => {
    const c = sizeStockMap[sz];
    return typeof c !== 'number' || c > 0;
  });
  const isSoldOutAll = isInStock && availableSizes.length === 0;
  const defaultSize = availableSizes[0] || sizes[0];

  const priceNum = Number(product.price) || 0;
  const oldPriceNum = Number(product.oldPrice) || 0;
  const hasDiscount = oldPriceNum > priceNum && priceNum > 0;
  const discountPercent = hasDiscount
    ? Math.round(((oldPriceNum - priceNum) / oldPriceNum) * 100)
    : 0;

  const handleQuickAdd = (e) => {
    e.stopPropagation();
    if (isSoldOutAll) return;
    haptic.medium();
    onQuickAddToCart(product, defaultSize);
    setJustAdded(true);
    if (addedTimerRef.current) clearTimeout(addedTimerRef.current);
    addedTimerRef.current = setTimeout(() => setJustAdded(false), 1200);
  };

  const handleFavoriteClick = (e) => {
    e.stopPropagation();
    haptic.light();
    if (!isFavorite) {
      setJustLiked(true);
      if (likedTimerRef.current) clearTimeout(likedTimerRef.current);
      likedTimerRef.current = setTimeout(() => setJustLiked(false), 380);
    }
    onToggleFavorite(product.id);
  };

  return (
    <article
      onClick={() => {
        haptic.light();
        onSelectProduct(product);
      }}
      className="product-card-opt animate-card-in card-specular group flex flex-col rounded-2xl bg-[#0a0a0c] border border-[#1c1c1f] hover:border-white/30 active:scale-[0.985] overflow-hidden transition-[transform,border-color] duration-200 cursor-pointer"
    >
      {/* Full-bleed 1:1 Compact Editorial Photo Stage */}
      <div className="relative aspect-square bg-[#111114] overflow-hidden">
        {primaryImage && !imgError ? (
          <img
            src={primaryImage}
            alt={product.name}
            width={400}
            height={400}
            decoding="async"
            loading={priority ? 'eager' : 'lazy'}
            fetchPriority={priority ? 'high' : 'auto'}
            onError={() => setImgError(true)}
            className="w-full h-full object-cover object-center transition-transform duration-300 ease-out sm:group-hover:scale-[1.03]"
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
          className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-[#0a0a0c] via-[#0a0a0c]/30 to-transparent"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-11 bg-gradient-to-b from-black/45 to-transparent"
        />

        {/* Top Left: Single clean availability pill */}
        <span
          className={`absolute top-2 left-2 px-2 py-0.5 rounded-full text-[9px] tracking-wide uppercase border leading-none ${
            isSoldOutAll
              ? 'bg-black/80 text-[#777777] border-[#333333] font-medium'
              : isInStock
              ? 'bg-white text-black border-white font-bold shadow-sm'
              : 'bg-black/65 text-[#f0f0f0] border-white/15 font-medium'
          }`}
        >
          {isSoldOutAll ? 'Распродано' : isInStock ? 'В наличии' : 'Под заказ'}
        </span>

        {/* Top Right: Wishlist button with live like counter */}
        <button
          type="button"
          onClick={handleFavoriteClick}
          aria-label="В избранное"
          className={`absolute top-1.5 right-1.5 h-8 rounded-full bg-black/65 border border-white/15 flex items-center justify-center text-[#c5c5c5] hover:text-white hover:border-white/70 active:scale-90 transition-[transform,border-color,color] duration-150 cursor-pointer ${
            likesCount > 0 ? 'px-2.5 gap-1' : 'w-8'
          }`}
        >
          <Heart
            className={`w-3.5 h-3.5 shrink-0 transition-colors ${
              isFavorite ? 'fill-white text-white' : ''
            } ${justLiked ? 'animate-heart-pop' : ''}`}
          />
          {likesCount > 0 && (
            <span className="text-[10.5px] font-semibold text-white leading-none tabular-nums">
              {likesCount}
            </span>
          )}
        </button>

        {/* Bottom Left on photo: Discount & Multi-photo indicators */}
        {(hasDiscount || images.length > 1) && (
          <div className="absolute bottom-2 left-2 flex items-center gap-1.5">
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

      {/* Compact Info & Price Footer */}
      <div className="px-2.5 pt-1.5 pb-2.5 flex-1 flex flex-col justify-between gap-2 bg-[#0a0a0c]">
        <div className="space-y-0.5">
          {product.brand && (
            <div className="text-[9px] font-medium uppercase tracking-[0.12em] text-[#777777] truncate leading-tight">
              {product.brand}
            </div>
          )}

          <h3 className="text-[12.5px] font-medium text-white leading-[1.25] line-clamp-2 group-hover:text-[#ececec] transition-colors">
            {product.name}
          </h3>
        </div>

        <div className="flex items-center justify-between gap-1.5">
          <div className="min-w-0 flex flex-wrap items-baseline gap-1.5">
            <span className="text-[14px] font-bold tracking-tight text-white leading-none">
              {formatPrice(priceNum)}
            </span>
            {hasDiscount && (
              <span className="text-[10px] text-[#666666] line-through leading-none">
                {formatPrice(oldPriceNum)}
              </span>
            )}
          </div>

          <button
            type="button"
            disabled={isSoldOutAll}
            onClick={handleQuickAdd}
            aria-label={isSoldOutAll ? 'Нет в наличии' : 'Добавить в корзину'}
            className={`w-8 h-8 rounded-full shrink-0 flex items-center justify-center border transition-[transform,background-color,border-color,color] duration-150 ${
              isSoldOutAll
                ? 'bg-[#101012] border-[#1f1f22] text-[#444444] cursor-not-allowed'
                : justAdded
                ? 'bg-white text-black border-white scale-105 pill-active-glow active:scale-90 cursor-pointer'
                : 'bg-[#161619] border-white/15 text-white hover:bg-white hover:text-black hover:border-white active:scale-90 cursor-pointer'
            }`}
          >
            {justAdded ? (
              <Check className="w-3.5 h-3.5 animate-badge-pop" />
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
