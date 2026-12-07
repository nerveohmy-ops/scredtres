// Persistent client store helpers & image compression for SCREDTRES
import { DEFAULT_INFO_ITEMS } from '../data/info.js';

const STORAGE_KEYS = {
  PRODUCTS: 'scredtres_products_v2',
  CATALOG_CACHE: 'scredtres_catalog_cache_v1',
  INFO_ITEMS: 'scredtres_info_items_v2',
  ORDERS: 'scredtres_orders_v2',
  PROMOS: 'scredtres_promos_v2',
  SETTINGS: 'scredtres_settings_v3',
  CART: 'scredtres_cart_v2',
  FAVORITES: 'scredtres_favorites_v2'
};

export const DEFAULT_SETTINGS = {
  freeShippingThreshold: 15000,
  standardShippingCost: 490,
  supportUsername: 'dybriansik',
  ownerUsername: 'dybriansik',
  chinaDeliveryNote: 'Одежда и обувь в наличии и под заказ из Китая',
  bannerImages: []
};

export const loadJson = (key, fallback) => {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
};

export const saveJson = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (err) {
    console.warn(`Storage save failed for ${key}:`, err);
    return false;
  }
};

export const store = {
  getProducts: () => loadJson(STORAGE_KEYS.PRODUCTS, []),
  saveProducts: (list) => saveJson(STORAGE_KEYS.PRODUCTS, list),
  clearProducts: () => {
    try {
      localStorage.removeItem(STORAGE_KEYS.PRODUCTS);
    } catch {}
  },

  getCatalogCache: () => {
    const cached = loadJson(STORAGE_KEYS.CATALOG_CACHE, null);
    if (!cached || typeof cached !== 'object' || Array.isArray(cached)) return null;
    return cached;
  },
  saveCatalogCache: (snapshot) => {
    if (!snapshot || typeof snapshot !== 'object') return false;
    return saveJson(STORAGE_KEYS.CATALOG_CACHE, {
      catalogVersion: typeof snapshot.catalogVersion === 'string' ? snapshot.catalogVersion : '',
      products: Array.isArray(snapshot.products) ? snapshot.products : [],
      infoItems: Array.isArray(snapshot.infoItems) ? snapshot.infoItems : [],
      settings: snapshot.settings || DEFAULT_SETTINGS,
      hasPromos: Boolean(snapshot.hasPromos),
      cachedAt: Date.now()
    });
  },

  getInfoItems: () => {
    const saved = loadJson(STORAGE_KEYS.INFO_ITEMS, null);
    return Array.isArray(saved) && saved.length > 0 ? saved : DEFAULT_INFO_ITEMS;
  },
  saveInfoItems: (list) => saveJson(STORAGE_KEYS.INFO_ITEMS, list),

  getOrders: () => loadJson(STORAGE_KEYS.ORDERS, []),
  saveOrders: (list) => saveJson(STORAGE_KEYS.ORDERS, list),

  getPromos: () => loadJson(STORAGE_KEYS.PROMOS, []),
  savePromos: (list) => saveJson(STORAGE_KEYS.PROMOS, list),

  getSettings: () => ({ ...DEFAULT_SETTINGS, ...loadJson(STORAGE_KEYS.SETTINGS, {}) }),
  saveSettings: (settings) => saveJson(STORAGE_KEYS.SETTINGS, settings),

  getCart: () => loadJson(STORAGE_KEYS.CART, []),
  saveCart: (cart) => saveJson(STORAGE_KEYS.CART, cart),

  getFavorites: () => loadJson(STORAGE_KEYS.FAVORITES, []),
  saveFavorites: (favs) => saveJson(STORAGE_KEYS.FAVORITES, favs)
};

const ruNumberFormatter = new Intl.NumberFormat('ru-RU');

export const formatPrice = (val) => {
  return ruNumberFormatter.format(Number(val) || 0) + ' ₽';
};

export const PHONE_MAX_LENGTH = 18; // "+7 (999) 000-00-00"

export const getRuPhoneDigits = (raw) => {
  let digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('7') || digits.startsWith('8')) {
    digits = digits.slice(1);
  }
  // Handle pasting a full 11-digit number (7.../8...) right into "+7 "
  if (digits.length === 11 && (digits.startsWith('7') || digits.startsWith('8'))) {
    digits = digits.slice(1);
  }
  return digits.slice(0, 10);
};

export const formatRuPhone = (subscriberDigits) => {
  const d = String(subscriberDigits || '').slice(0, 10);
  if (!d) return '+7 ';
  let out = `+7 (${d.slice(0, 3)}`;
  if (d.length >= 3) out += ')';
  if (d.length > 3) out += ` ${d.slice(3, 6)}`;
  if (d.length > 6) out += `-${d.slice(6, 8)}`;
  if (d.length > 8) out += `-${d.slice(8, 10)}`;
  return out;
};

export const getItemStockLimit = (product, size) => {
  if (!product || product.availability !== 'in_stock') return null;
  if (!product.sizeStock || typeof product.sizeStock !== 'object') return null;
  const val = product.sizeStock[size];
  return typeof val === 'number' && Number.isFinite(val) ? Math.max(0, Math.floor(val)) : null;
};

export const reconcileCartWithProducts = (cartItems, serverProducts) => {
  if (!Array.isArray(cartItems) || !Array.isArray(serverProducts)) {
    return {
      nextCart: Array.isArray(cartItems) ? cartItems : [],
      removedNames: [],
      priceUpdated: false,
      stockAdjusted: false
    };
  }
  const byId = new Map(serverProducts.map((p) => [p.id, p]));
  const nextCart = [];
  const removedNames = [];
  let priceUpdated = false;
  let stockAdjusted = false;

  for (const item of cartItems) {
    const id = item?.product?.id;
    if (!id) continue;
    const fresh = byId.get(id);
    if (!fresh) {
      if (item.product?.name) removedNames.push(item.product.name);
      continue;
    }
    const stockLimit = getItemStockLimit(fresh, item.size);
    if (stockLimit !== null && stockLimit <= 0) {
      if (fresh.name) removedNames.push(`${fresh.name} (${item.size})`);
      continue;
    }
    let nextQty = Number(item.quantity) || 1;
    if (stockLimit !== null && nextQty > stockLimit) {
      nextQty = stockLimit;
      stockAdjusted = true;
    }
    if (Number(fresh.price) !== Number(item.product?.price)) {
      priceUpdated = true;
    }
    nextCart.push({
      ...item,
      quantity: nextQty,
      product: fresh
    });
  }

  return { nextCart, removedNames, priceUpdated, stockAdjusted };
};

// Fast edge-connected studio background removal (preserves inner whites/logos)
function removeStudioBackground(ctx, width, height) {
  const imgData = ctx.getImageData(0, 0, width, height);
  const data = imgData.data;
  const total = width * height;
  if (total === 0) return;

  // Sample border pixels to find dominant studio background color
  const samples = [];
  const stepX = Math.max(1, Math.floor(width / 24));
  const stepY = Math.max(1, Math.floor(height / 24));
  for (let x = 0; x < width; x += stepX) {
    samples.push(x * 4, ((height - 1) * width + x) * 4);
  }
  for (let y = 0; y < height; y += stepY) {
    samples.push((y * width) * 4, (y * width + (width - 1)) * 4);
  }

  let sumR = 0, sumG = 0, sumB = 0, cnt = 0;
  for (const idx of samples) {
    if (data[idx + 3] < 200) continue;
    sumR += data[idx];
    sumG += data[idx + 1];
    sumB += data[idx + 2];
    cnt++;
  }
  if (cnt === 0) return;

  const bgR = sumR / cnt;
  const bgG = sumG / cnt;
  const bgB = sumB / cnt;

  // Verify the border is reasonably uniform (studio backdrop) so we don't ruin busy real-world photos
  let closeCount = 0;
  for (const idx of samples) {
    const dr = data[idx] - bgR;
    const dg = data[idx + 1] - bgG;
    const db = data[idx + 2] - bgB;
    if (Math.sqrt(dr * dr + dg * dg + db * db) < 42) closeCount++;
  }
  if (closeCount / samples.length < 0.55) return;

  const hardThresh = 32;
  const softThresh = 54;
  const visited = new Uint8Array(total);
  const isBg = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const colorDist = (pIdx) => {
    const o = pIdx * 4;
    if (data[o + 3] < 40) return 0;
    const dr = data[o] - bgR;
    const dg = data[o + 1] - bgG;
    const db = data[o + 2] - bgB;
    return Math.sqrt(dr * dr + dg * dg + db * db);
  };

  const pushIfBg = (pIdx) => {
    if (visited[pIdx]) return;
    visited[pIdx] = 1;
    if (colorDist(pIdx) <= hardThresh) {
      isBg[pIdx] = 1;
      queue[tail++] = pIdx;
    }
  };

  for (let x = 0; x < width; x++) {
    pushIfBg(x);
    pushIfBg((height - 1) * width + x);
  }
  for (let y = 1; y < height - 1; y++) {
    pushIfBg(y * width);
    pushIfBg(y * width + (width - 1));
  }

  while (head < tail) {
    const p = queue[head++];
    const x = p % width;
    const y = (p - x) / width;
    if (x > 0) pushIfBg(p - 1);
    if (x + 1 < width) pushIfBg(p + 1);
    if (y > 0) pushIfBg(p - width);
    if (y + 1 < height) pushIfBg(p + width);
  }

  // Clear background + 1px smooth anti-aliased feather on boundary
  for (let i = 0; i < total; i++) {
    const o = i * 4;
    if (isBg[i]) {
      data[o + 3] = 0;
      continue;
    }
    const x = i % width;
    const y = (i - x) / width;
    const touchesBg =
      (x > 0 && isBg[i - 1]) ||
      (x + 1 < width && isBg[i + 1]) ||
      (y > 0 && isBg[i - width]) ||
      (y + 1 < height && isBg[i + width]);
    if (touchesBg) {
      const dist = colorDist(i);
      if (dist < softThresh) {
        const factor = Math.max(0, Math.min(1, (dist - hardThresh) / (softThresh - hardThresh)));
        data[o + 3] = Math.round(data[o + 3] * factor);
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
}

// Compresses uploaded photos cleanly (prefers smaller WebP over JPEG)
export const compressImageFile = (
  file,
  maxDimension = 680,
  quality = 0.7,
  { removeBackground = false } = {}
) => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          if (width > height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        if (removeBackground) {
          removeStudioBackground(ctx, width, height);
        }
        const webpData = canvas.toDataURL('image/webp', quality);
        if (webpData.startsWith('data:image/webp')) {
          resolve(webpData);
        } else {
          resolve(
            removeBackground
              ? canvas.toDataURL('image/png')
              : canvas.toDataURL('image/jpeg', quality)
          );
        }
      };
      img.onerror = reject;
      img.src = event.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
};
