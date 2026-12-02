import React from 'react';
import { Heart } from 'lucide-react';
import { haptic } from '../utils/telegram';
import ProductCard from './ProductCard';

export default function FavoritesView({
  favoriteIds,
  likesCounts = {},
  products,
  onSelectProduct,
  onToggleFavorite,
  onAddToCart,
  onGoToCatalog
}) {
  const favoriteProducts = products.filter((p) => favoriteIds.includes(p.id));

  return (
    <div className="max-w-6xl mx-auto px-3 sm:px-4 py-6 space-y-5 animate-fade-up">
      <div className="flex items-center justify-between border-b border-[#141414] pb-4 px-1">
        <div>
          <h2 className="text-xl sm:text-2xl font-black font-cinzel text-white uppercase tracking-wider">
            Избранное
          </h2>
          <span className="text-xs text-[#777777]">
            Сохранённые позиции: {favoriteProducts.length}
          </span>
        </div>
      </div>

      {favoriteProducts.length === 0 ? (
        <div className="py-16 text-center space-y-4 max-w-xs mx-auto">
          <Heart className="w-8 h-8 text-[#444444] mx-auto" />
          <div className="space-y-1">
            <h3 className="text-xs font-semibold text-white uppercase tracking-wider">
              Список пуст
            </h3>
            <p className="text-xs text-[#777777] font-light">
              Нажмите значок сердца на понравившихся вещах в каталоге.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              haptic.medium();
              onGoToCatalog();
            }}
            className="btn-sheen px-6 py-3 rounded-full bg-white text-black text-xs font-semibold uppercase tracking-wider hover:bg-[#e5e5e5] transition-colors cursor-pointer shadow-md"
          >
            В каталог
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
          {favoriteProducts.map((product) => (
            <ProductCard
              key={product.id}
              product={product}
              isFavorite={true}
              likesCount={likesCounts[product.id] || 0}
              onSelectProduct={onSelectProduct}
              onToggleFavorite={onToggleFavorite}
              onQuickAddToCart={(prod, size) => onAddToCart(prod, size, 1)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
