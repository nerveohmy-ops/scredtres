import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  X,
  Heart,
  Plus,
  Minus,
  Check,
  Ruler,
  ImageOff,
  Plane,
  PackageCheck,
  ShoppingBag,
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  Share2
} from 'lucide-react';
import { haptic, registerBackHandler } from '../utils/telegram';
import { formatPrice } from '../utils/store';
import { CATEGORIES, DEFAULT_DELIVERY_DAYS } from '../data/products';

export default function ProductModal({
  product,
  onClose,
  onAddToCart,
  isFavorite,
  likesCount = 0,
  onToggleFavorite,
  supportUsername = 'dybriansik',
  botUsername = '',
  similarProducts = [],
  onSelectProduct
}) {
  const sizesList = product?.sizes && product.sizes.length > 0 ? product.sizes : ['ONE SIZE'];
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [selectedSize, setSelectedSize] = useState(sizesList[0]);
  const [quantity, setQuantity] = useState(1);
  const [showSizeGuide, setShowSizeGuide] = useState(false);
  const [addedAnimation, setAddedAnimation] = useState(false);
  const [brokenImages, setBrokenImages] = useState({});
  const [zoomOpen, setZoomOpen] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const addTimerRef = useRef(null);
  const shareTimerRef = useRef(null);
  const bodyScrollRef = useRef(null);
  const touchStartXRef = useRef(null);

  const images = product?.images || [];
  const imageCount = images.length;

  const stepImage = useCallback(
    (delta) => {
      if (imageCount <= 1) return;
      haptic.select();
      setActiveImageIndex((prev) => (prev + delta + imageCount) % imageCount);
    },
    [imageCount]
  );

  useEffect(() => {
    if (!product) return;
    if (addTimerRef.current) {
      clearTimeout(addTimerRef.current);
      addTimerRef.current = null;
    }
    if (shareTimerRef.current) {
      clearTimeout(shareTimerRef.current);
      shareTimerRef.current = null;
    }
    const nextSizes = product.sizes && product.sizes.length > 0 ? product.sizes : ['ONE SIZE'];
    const stockMap =
      product.availability === 'in_stock' && product.sizeStock && typeof product.sizeStock === 'object'
        ? product.sizeStock
        : {};
    const firstAvailable =
      nextSizes.find((sz) => {
        const count = stockMap[sz];
        return typeof count !== 'number' || count > 0;
      }) || nextSizes[0];
    setActiveImageIndex(0);
    setSelectedSize(firstAvailable);
    setQuantity(1);
    setShowSizeGuide(false);
    setAddedAnimation(false);
    setBrokenImages({});
    setZoomOpen(false);
    setShareCopied(false);
    if (bodyScrollRef.current) {
      bodyScrollRef.current.scrollTop = 0;
    }
  }, [product?.id]);

  useEffect(() => {
    if (!zoomOpen) return;
    const unregisterBack = registerBackHandler(() => setZoomOpen(false));
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setZoomOpen(false);
      if (e.key === 'ArrowLeft') stepImage(-1);
      if (e.key === 'ArrowRight') stepImage(1);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      unregisterBack();
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [zoomOpen, stepImage]);

  useEffect(() => {
    return () => {
      if (addTimerRef.current) clearTimeout(addTimerRef.current);
      if (shareTimerRef.current) clearTimeout(shareTimerRef.current);
    };
  }, []);

  if (!product) return null;

  const currentImg = images[activeImageIndex];
  const isPreOrder = product.availability === 'pre_order';
  const categoryName = CATEGORIES.find((c) => c.id === product.category)?.name || product.category;
  const supportHandle = (supportUsername || 'dybriansik').replace(/^@/, '').trim() || 'dybriansik';
  const sizeStockMap =
    !isPreOrder && product.sizeStock && typeof product.sizeStock === 'object' ? product.sizeStock : {};
  const getSizeStock = (sz) => {
    const val = sizeStockMap[sz];
    return typeof val === 'number' && Number.isFinite(val) ? val : null;
  };
  const selectedSizeStock = getSizeStock(selectedSize);
  const isSelectedSizeSoldOut = selectedSizeStock !== null && selectedSizeStock <= 0;
  const allSizesSoldOut = sizesList.every((sz) => {
    const c = getSizeStock(sz);
    return c !== null && c <= 0;
  });
  const maxSelectableQty =
    selectedSizeStock !== null && selectedSizeStock > 0 ? Math.min(99, selectedSizeStock) : 99;

  const handleShareProduct = async () => {
    haptic.light();
    const cleanBot = (botUsername || '').trim().replace(/^@+/, '');
    const shareUrl = cleanBot
      ? `https://t.me/${cleanBot}?startapp=product_${encodeURIComponent(product.id)}`
      : `${window.location.origin}/?product=${encodeURIComponent(product.id)}`;

    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
      }
      setShareCopied(true);
      if (shareTimerRef.current) clearTimeout(shareTimerRef.current);
      shareTimerRef.current = setTimeout(() => setShareCopied(false), 1800);
    } catch {}

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: product.name,
          text: `${product.name} — ${formatPrice(product.price)}`,
          url: shareUrl
        });
      } catch {}
    }
  };

  const handleTouchStart = (e) => {
    touchStartXRef.current = e.touches?.[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e) => {
    if (touchStartXRef.current === null || images.length <= 1) return;
    const endX = e.changedTouches?.[0]?.clientX;
    if (typeof endX !== 'number') return;
    const dx = endX - touchStartXRef.current;
    touchStartXRef.current = null;
    if (Math.abs(dx) >= 40) {
      stepImage(dx < 0 ? 1 : -1);
    }
  };

  const handleAddToCart = () => {
    haptic.medium();
    onAddToCart(product, selectedSize, quantity);
    setAddedAnimation(true);
    if (addTimerRef.current) clearTimeout(addTimerRef.current);
    addTimerRef.current = setTimeout(() => {
      setAddedAnimation(false);
      onClose();
    }, 450);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto">
      <div className="fixed inset-0 touch-none bg-black/85 animate-backdrop-in" onClick={onClose} />

      <div className="relative w-full max-w-xl bg-[#0e0e12] rounded-t-3xl sm:rounded-3xl z-10 max-h-[92vh] sm:max-h-[90vh] flex flex-col overflow-hidden shadow-2xl animate-sheet-up">
        
        {/* Top Bar */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/[0.06] bg-[#0e0e12]">
          <span className="text-[11px] tracking-[0.15em] uppercase text-[#888894]">
            {categoryName}
          </span>
          
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleShareProduct}
              aria-label="Поделиться товаром"
              title="Поделиться товаром"
              className={`h-8 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                shareCopied
                  ? 'px-2.5 gap-1 bg-white text-black text-[10px] font-semibold'
                  : 'w-8 bg-[#1b1b22] text-[#b0b0ba] hover:bg-[#25252e] hover:text-white'
              }`}
            >
              {shareCopied ? (
                <>
                  <Check className="w-3 h-3" />
                  <span>Скопировано</span>
                </>
              ) : (
                <Share2 className="w-3.5 h-3.5" />
              )}
            </button>
            <button
              onClick={() => {
                haptic.light();
                onToggleFavorite(product.id);
              }}
              aria-label="В избранное"
              className={`h-8 rounded-full bg-[#1b1b22] hover:bg-[#25252e] flex items-center justify-center text-[#b0b0ba] hover:text-white transition-colors cursor-pointer ${
                likesCount > 0 ? 'px-2.5 gap-1.5' : 'w-8'
              }`}
            >
              <Heart className={`w-3.5 h-3.5 shrink-0 ${isFavorite ? 'fill-white text-white' : ''}`} />
              {likesCount > 0 && (
                <span className="text-[11px] font-semibold text-white leading-none tabular-nums">
                  {likesCount}
                </span>
              )}
            </button>
            <button
              onClick={() => {
                haptic.light();
                onClose();
              }}
              aria-label="Закрыть"
              className="w-8 h-8 rounded-full bg-[#1b1b22] hover:bg-[#25252e] flex items-center justify-center text-[#b0b0ba] hover:text-white transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div ref={bodyScrollRef} className="overflow-y-auto overscroll-contain flex-1 p-4 sm:p-6 space-y-6">
          
          {/* Main Visual */}
          <div className="space-y-2.5">
            <div
              onTouchStart={handleTouchStart}
              onTouchEnd={handleTouchEnd}
              className={`relative w-full bg-[#151519] rounded-2xl overflow-hidden flex items-center justify-center group ${
                currentImg && !brokenImages[activeImageIndex] ? '' : 'aspect-square'
              }`}
            >
              {currentImg && !brokenImages[activeImageIndex] ? (
                <>
                  <img
                    src={currentImg}
                    alt={product.name}
                    decoding="async"
                    onClick={() => {
                      haptic.light();
                      setZoomOpen(true);
                    }}
                    onError={() => setBrokenImages((prev) => ({ ...prev, [activeImageIndex]: true }))}
                    className="block w-full h-auto max-h-[65dvh] object-contain cursor-zoom-in"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      haptic.light();
                      setZoomOpen(true);
                    }}
                    aria-label="Увеличить фото"
                    className="absolute bottom-2.5 right-2.5 w-8 h-8 rounded-full bg-black/65 backdrop-blur-md hover:bg-black/85 text-white flex items-center justify-center cursor-pointer active:scale-90 transition-[transform,background-color] duration-150"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>
                </>
              ) : (
                <div className="flex flex-col items-center justify-center text-[#4e4e58] gap-2">
                  <ImageOff className="w-8 h-8" />
                  <span className="text-xs">Изображение отсутствует</span>
                </div>
              )}

              {images.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      stepImage(-1);
                    }}
                    aria-label="Предыдущее фото"
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/65 backdrop-blur-md hover:bg-black/85 text-white flex items-center justify-center cursor-pointer transition-colors"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      stepImage(1);
                    }}
                    aria-label="Следующее фото"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/65 backdrop-blur-md hover:bg-black/85 text-white flex items-center justify-center cursor-pointer transition-colors"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                  <span className="absolute bottom-2.5 left-2.5 px-2.5 py-1 rounded-full bg-black/65 backdrop-blur-md text-[10px] text-white font-medium">
                    {activeImageIndex + 1} / {images.length}
                  </span>
                </>
              )}
            </div>

            {images.length > 1 && (
              <div className="flex gap-2 overflow-x-auto no-scrollbar py-1">
                {images.map((img, idx) => (
                  <button
                    key={idx}
                    onClick={() => {
                      haptic.select();
                      setActiveImageIndex(idx);
                    }}
                    className={`w-14 h-14 rounded-xl overflow-hidden shrink-0 bg-[#15151a] transition-[transform,opacity] duration-150 cursor-pointer ${
                      activeImageIndex === idx 
                        ? 'opacity-100 ring-2 ring-white' 
                        : 'opacity-45 hover:opacity-85'
                    }`}
                  >
                    <img src={img} alt="" decoding="async" className="w-full h-full object-cover object-center" />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Availability & Delivery Pill */}
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs ${
                isPreOrder
                  ? 'bg-[#1b1b22] text-[#d4d4dc]'
                  : 'bg-white text-black font-semibold'
              }`}
            >
              {isPreOrder ? <Plane className="w-3.5 h-3.5" /> : <PackageCheck className="w-3.5 h-3.5" />}
              <span>
                {isPreOrder
                  ? `Под заказ из Китая · ${product.deliveryDays || DEFAULT_DELIVERY_DAYS}`
                  : `В наличии · ${product.deliveryDays || 'отправка 1–3 дня'}`}
              </span>
            </span>
          </div>

          {/* Title & Price */}
          <div className="space-y-1.5 border-b border-[#141414] pb-4">
            {product.brand && (
              <div className="text-xs text-[#777777] uppercase tracking-wider">
                {product.brand}
              </div>
            )}
            <h2 className="text-lg sm:text-xl font-semibold text-white tracking-tight">
              {product.name}
            </h2>

            <div className="flex items-baseline gap-3">
              <span className="text-xl sm:text-2xl font-bold text-white">
                {formatPrice(product.price)}
              </span>
              {product.oldPrice && Number(product.oldPrice) > Number(product.price) && (
                <span className="text-xs text-[#555555] line-through">
                  {formatPrice(product.oldPrice)}
                </span>
              )}
            </div>
          </div>

          {/* Size Choice */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs text-[#aaaaaa] uppercase tracking-wider">
                Размер
              </span>
              <button
                type="button"
                onClick={() => {
                  haptic.light();
                  setShowSizeGuide(!showSizeGuide);
                }}
                className="text-xs text-[#888888] hover:text-white flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Ruler className="w-3.5 h-3.5" />
                <span>Подобрать размер</span>
              </button>
            </div>

            <div className="grid grid-cols-4 gap-2">
              {sizesList.map((size) => {
                const isSelected = selectedSize === size;
                const stockVal = getSizeStock(size);
                const isSoldOut = stockVal !== null && stockVal <= 0;
                return (
                  <button
                    key={size}
                    type="button"
                    disabled={isSoldOut}
                    onClick={() => {
                      if (isSoldOut) return;
                      haptic.select();
                      setSelectedSize(size);
                      if (stockVal !== null && stockVal > 0 && quantity > stockVal) {
                        setQuantity(stockVal);
                      }
                    }}
                    className={`py-2.5 rounded-xl text-xs font-semibold uppercase tracking-wider transition-all ${
                      isSoldOut
                        ? 'bg-[#141418] text-[#45454e] line-through cursor-not-allowed'
                        : isSelected
                        ? 'bg-white text-black cursor-pointer'
                        : 'bg-[#18181d] hover:bg-[#22222a] text-[#b0b0bc] hover:text-white cursor-pointer'
                    }`}
                  >
                    {size}
                  </button>
                );
              })}
            </div>

            {selectedSizeStock !== null && (
              <div className="text-[11px] text-[#888894]">
                {selectedSizeStock > 0
                  ? `В наличии (${selectedSize}): ${selectedSizeStock} шт.`
                  : `Размер ${selectedSize} закончился`}
              </div>
            )}

            {showSizeGuide && (
              <div className="p-3.5 bg-[#15151a] rounded-2xl text-xs space-y-2 text-[#90909c]">
                <div className="text-white font-medium pb-1 border-b border-white/[0.06]">
                  Справка по размерам (Китай / EU)
                </div>
                <p className="text-[11px] leading-relaxed">
                  Китайские и азиатские размеры могут маломерить на 0.5–1 размер. Если сомневаетесь в выборе — напишите владельцу <span className="text-white">@{supportHandle}</span>, поможем подобрать точный размер перед заказом.
                </p>
              </div>
            )}
          </div>

          {/* Quantity */}
          <div className="flex items-center justify-between border-y border-white/[0.06] py-3 text-xs">
            <span className="text-[#aaaaaa] uppercase tracking-wider">Количество</span>
            <div className="flex items-center gap-3 bg-[#18181d] px-3 py-1.5 rounded-full">
              <button
                type="button"
                onClick={() => {
                  haptic.light();
                  setQuantity(Math.max(1, quantity - 1));
                }}
                disabled={quantity <= 1}
                className="text-[#888888] hover:text-white disabled:opacity-30 cursor-pointer"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="w-6 text-center text-xs font-semibold text-white">
                {quantity}
              </span>
              <button
                type="button"
                onClick={() => {
                  haptic.light();
                  setQuantity(Math.min(maxSelectableQty, quantity + 1));
                }}
                disabled={quantity >= maxSelectableQty || isSelectedSizeSoldOut}
                className="text-[#888888] hover:text-white disabled:opacity-30 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Details */}
          {(product.description || (product.details && product.details.length > 0)) && (
            <div className="space-y-2 text-xs">
              {product.description && (
                <p className="text-[#999999] leading-relaxed font-light whitespace-pre-line">
                  {product.description}
                </p>
              )}

              {product.details && product.details.length > 0 && (
                <ul className="space-y-1 pt-1 text-[#888888]">
                  {product.details.map((detail, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="text-[#444444]">—</span>
                      <span>{detail}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* Similar Products */}
          {Array.isArray(similarProducts) && similarProducts.length > 0 && typeof onSelectProduct === 'function' && (
            <div className="space-y-3 pt-2 border-t border-[#141414]">
              <div className="text-xs text-[#aaaaaa] uppercase tracking-wider">
                Похожие товары
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {similarProducts.map((sim) => {
                  const simImg = Array.isArray(sim.images) && sim.images.length > 0 ? sim.images[0] : '';
                  return (
                    <button
                      key={sim.id}
                      type="button"
                      onClick={() => {
                        haptic.light();
                        onSelectProduct(sim);
                      }}
                      className="text-left rounded-2xl bg-[#16161b] hover:bg-[#1e1e26] overflow-hidden transition-colors cursor-pointer flex flex-col"
                    >
                      <div className="aspect-square w-full bg-[#1a1a20] overflow-hidden">
                        {simImg ? (
                          <img
                            src={simImg}
                            alt={sim.name}
                            loading="lazy"
                            decoding="async"
                            className="w-full h-full object-cover object-center"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-[#3a3a3a]">
                            <ImageOff className="w-4 h-4" />
                          </div>
                        )}
                      </div>
                      <div className="p-2 space-y-0.5">
                        <div className="text-[11px] font-medium text-white line-clamp-1">
                          {sim.name}
                        </div>
                        <div className="text-[11px] font-bold text-[#cccccc]">
                          {formatPrice(sim.price)}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

        </div>

        {/* Bottom Rounded Action: Add to Cart Only */}
        <div className="p-4 border-t border-white/[0.06] bg-[#0e0e12] safe-pb">
          <button
            type="button"
            disabled={allSizesSoldOut || isSelectedSizeSoldOut}
            onClick={handleAddToCart}
            aria-label="Добавить в корзину"
            className={`w-full py-3.5 px-5 rounded-full text-xs font-semibold tracking-wider uppercase transition-all flex items-center justify-center gap-2 ${
              allSizesSoldOut || isSelectedSizeSoldOut
                ? 'bg-[#18181d] text-[#555560] cursor-not-allowed'
                : addedAnimation
                ? 'bg-[#e5e5ec] text-black cursor-pointer'
                : 'bg-white text-black hover:bg-[#e5e5ec] cursor-pointer'
            }`}
          >
            {allSizesSoldOut || isSelectedSizeSoldOut ? (
              <span>Нет в наличии</span>
            ) : addedAnimation ? (
              <>
                <Check className="w-4 h-4 shrink-0" />
                <span>Добавлено в корзину</span>
              </>
            ) : (
              <>
                <ShoppingBag className="w-4 h-4 shrink-0" />
                <span>В корзину · {formatPrice(product.price * quantity)}</span>
              </>
            )}
          </button>
        </div>

      </div>

      {/* Fullscreen Lightbox Zoom */}
      {zoomOpen && currentImg && !brokenImages[activeImageIndex] && (
        <div
          className="fixed inset-0 z-[60] bg-black/96 flex flex-col justify-between p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Увеличенное фото товара"
          onClick={() => setZoomOpen(false)}
        >
          <div
            className="max-w-4xl w-full mx-auto flex items-center justify-between gap-3 py-1"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white truncate">{product.name}</p>
              {images.length > 1 && (
                <p className="text-[11px] text-[#777777]">
                  Фото {activeImageIndex + 1} / {images.length}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                haptic.light();
                setZoomOpen(false);
              }}
              aria-label="Закрыть увеличение"
              className="w-9 h-9 rounded-full bg-[#1b1b22] hover:bg-[#262630] text-white flex items-center justify-center cursor-pointer transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
            onClick={(e) => e.stopPropagation()}
            className="relative flex-1 flex items-center justify-center max-w-5xl w-full mx-auto my-2 min-h-0"
          >
            {images.length > 1 && (
              <button
                type="button"
                onClick={() => stepImage(-1)}
                aria-label="Предыдущее фото"
                className="absolute left-1 sm:left-3 z-10 w-10 h-10 rounded-full bg-black/70 backdrop-blur-md hover:bg-black/90 text-white flex items-center justify-center cursor-pointer transition-colors"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            )}

            <img
              src={currentImg}
              alt={product.name}
              className="max-w-full max-h-[80vh] object-contain rounded-2xl bg-black"
            />

            {images.length > 1 && (
              <button
                type="button"
                onClick={() => stepImage(1)}
                aria-label="Следующее фото"
                className="absolute right-1 sm:right-3 z-10 w-10 h-10 rounded-full bg-black/70 backdrop-blur-md hover:bg-black/90 text-white flex items-center justify-center cursor-pointer transition-colors"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
