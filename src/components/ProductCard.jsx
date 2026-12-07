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
      className="product-card-opt animate-card-in group flex flex-col rounded-[18px] bg-[#121215] hover:bg-[#16161b] active:scale-[0.985] overflow-hidden transition-[transform,background-color] duration-200 cursor-pointer"
    >
      {/* Editorial Photo Stage */}
      <div className="relative aspect-[4/4.3] bg-[#1a1a1f] overflow-hidden">
        {primaryImage && !imgError ? (
          <img
            src={primaryImage}
            alt={product.name}
            width={400}
            height={430}
            decoding="async"
            loading={priority ? 'eager' : 'lazy'}
            fetchPriority={priority ? 'high' : 'auto'}
            onError={() => setImgError(true)}
            className="w-full h-full object-cover object-center transition-transform duration-300 ease-out sm:group-hover:scale-[1.03]"
          />
        ) : (
          <div className="w-full h-full studio-stage flex flex-col items-center justify-center text-[#3a3a42] gap-1.5 p-3 text-center">
            <ImageOff className="w-5 h-5" />
            <span className="text-[10px] uppercase tracking-wider text-[#555560]">Нет фото</span>
          </div>
        )}

        {/* Top Left: Borderless Availability Badge */}
        <span
          className={`absolute top-2.5 left-2.5 px-2.5 py-1 rounded-full text-[9px] font-semibold tracking-wider uppercase leading-none backdrop-blur-md ${
            isSoldOutAll
              ? 'bg-black/75 text-[#888892]'
              : isInStock
              ? 'bg-black/65 text-white'
              : 'bg-black/60 text-[#ececf0]'
          }`}
        >
          {isSoldOutAll ? 'Распродано' : isInStock ? 'В наличии' : 'Под заказ'}
        </span>

        {/* Top Right: Borderless Wishlist Circle */}
        <button
          type="button"
          onClick={handleFavoriteClick}
          aria-label="В избранное"
          className={`absolute top-2 right-2 h-8 rounded-full bg-black/55 backdrop-blur-md hover:bg-black/75 flex items-center justify-center text-white/90 hover:text-white active:scale-90 transition-[transform,background-color,color] duration-150 cursor-pointer ${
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

        {/* Bottom Left on photo: Discount & Multi-photo Pills (Borderless) */}
        {(hasDiscount || images.length > 1) && (
          <div className="absolute bottom-2.5 left-2.5 flex items-center gap-1.5">
            {hasDiscount && discountPercent >= 1 && (
              <span className="px-2 py-1 rounded-full bg-white text-black text-[9.5px] font-bold tracking-tight leading-none">
                -{discountPercent}%
              </span>
            )}
            {images.length > 1 && (
              <span className="px-2 py-1 rounded-full bg-black/65 backdrop-blur-md text-[9.5px] text-white inline-flex items-center gap-1 leading-none">
                <Layers className="w-2.5 h-2.5" />
                <span>{images.length}</span>
              </span>
            )}
          </div>
        )}
      </div>

      {/* Info & Price Body */}
      <div className="px-3 pt-2.5 pb-3 flex-1 flex flex-col justify-between gap-2.5">
        <div className="space-y-0.5">
          {product.brand && (
            <div className="text-[9.5px] font-medium uppercase tracking-[0.12em] text-[#7c7c85] truncate leading-tight">
              {product.brand}
            </div>
          )}

          <h3 className="text-[13px] font-medium text-white leading-[1.3] line-clamp-2 group-hover:text-[#ececf2] transition-colors">
            {product.name}
          </h3>
        </div>

        <div className="flex items-center justify-between gap-1.5">
          <div className="min-w-0 flex flex-wrap items-baseline gap-1.5">
            <span className="text-[15px] font-bold tracking-tight text-white leading-none tabular-nums">
              {formatPrice(priceNum)}
            </span>
            {hasDiscount && (
              <span className="text-[10.5px] text-[#666670] line-through leading-none tabular-nums">
                {formatPrice(oldPriceNum)}
              </span>
            )}
          </div>

          <button
            type="button"
            disabled={isSoldOutAll}
            onClick={handleQuickAdd}
            aria-label={isSoldOutAll ? 'Нет в наличии' : 'Добавить в корзину'}
            className={`w-8 h-8 rounded-full shrink-0 flex items-center justify-center transition-[transform,background-color,color] duration-150 ${
              isSoldOutAll
                ? 'bg-[#1a1a20] text-[#45454e] cursor-not-allowed'
                : justAdded
                ? 'bg-white text-black scale-105 active:scale-90 cursor-pointer'
                : 'bg-[#1e1e24] text-white hover:bg-white hover:text-black active:scale-90 cursor-pointer'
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
