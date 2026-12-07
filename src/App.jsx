import React, { useState, useEffect, useMemo, useRef, useCallback, useDeferredValue, lazy, Suspense, memo } from 'react';
import { Plus, MessageCircle, SearchX, Package, AlertCircle, X, ShoppingBag, Check, ArrowUp } from 'lucide-react';
import { store, reconcileCartWithProducts, getItemStockLimit } from './utils/store';
import { SEED_PRODUCTS } from './data/seedProducts';
import { fetchCatalogBootstrap, sendAdminAction } from './utils/api';
import {
  tg,
  getTg,
  initTelegramApp,
  getTelegramUser,
  setClosingConfirmation,
  setBackButton,
  openTelegramLink,
  haptic
} from './utils/telegram';
import { ROLES, resolveUserRole, canManageProducts, isLocalDevEnvironment } from './utils/roles';
import { matchesProductSearch, scoreProductSearch } from './utils/search';

import Header from './components/Header';
import HeroBanner from './components/HeroBanner';
import SearchBar from './components/SearchBar';
import CategoryFilter from './components/CategoryFilter';
import ProductCard from './components/ProductCard';
import ProductModal from './components/ProductModal';
import CartDrawer from './components/CartDrawer';
import BottomNav from './components/BottomNav';
import Footer from './components/Footer';

const CheckoutModal = lazy(() => import('./components/CheckoutModal'));
const FavoritesView = lazy(() => import('./components/FavoritesView'));
const ReviewsView = lazy(() => import('./components/ReviewsView'));
const ProfileView = lazy(() => import('./components/ProfileView'));
const AdminPanel = lazy(() => import('./components/AdminPanel'));

const CATALOG_PAGE_SIZE = 24;

function trackProductEvent(productId, event) {
  if (!productId || !event || typeof fetch !== 'function') return;
  try {
    fetch('/api/analytics', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ productId, event }),
      keepalive: true
    }).catch(() => {});
  } catch {}
}

const ScrollTopButton = memo(function ScrollTopButton({ hidden }) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      const next = window.scrollY > 360;
      setVisible((prev) => (prev === next ? prev : next));
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  if (!visible || hidden) return null;

  return (
    <button
      type="button"
      onClick={() => {
        haptic.light();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }}
      aria-label="Подняться вверх"
      className="animate-toast-in fixed bottom-[86px] right-4 z-30 w-10 h-10 rounded-full bg-[#1a1a20]/95 hover:bg-[#26262f] text-white shadow-[0_8px_24px_rgba(0,0,0,0.85)] flex items-center justify-center active:scale-90 transition-[transform,background-color] duration-150 cursor-pointer"
    >
      <ArrowUp className="w-4 h-4" />
    </button>
  );
});

const sameProductSnapshot = (a, b) => {
  if (!a || !b) return false;
  return (
    a.id === b.id &&
    a.name === b.name &&
    (a.brand || '') === (b.brand || '') &&
    a.category === b.category &&
    (a.availability || 'pre_order') === (b.availability || 'pre_order') &&
    Number(a.price) === Number(b.price) &&
    (a.oldPrice ?? null) === (b.oldPrice ?? null) &&
    (a.description || '') === (b.description || '') &&
    JSON.stringify(a.sizes || []) === JSON.stringify(b.sizes || []) &&
    JSON.stringify(a.images || []) === JSON.stringify(b.images || [])
  );
};

export default function App() {
  // Persistent store states (hydrates immediately from public catalog cache for instant repeat loads)
  const initialCacheRef = useRef(null);
  if (initialCacheRef.current === null) {
    initialCacheRef.current = store.getCatalogCache() || false;
  }
  const initialCache = initialCacheRef.current || null;

  const [localSavedProducts, setLocalSavedProducts] = useState(() => store.getProducts());
  const [products, setProducts] = useState(() => {
    if (initialCache?.products) return initialCache.products;
    const saved = store.getProducts();
    return saved.length > 0 ? saved : SEED_PRODUCTS;
  });
  const [infoItems, setInfoItems] = useState(() =>
    initialCache?.infoItems?.length ? initialCache.infoItems : store.getInfoItems()
  );
  const [orders, setOrders] = useState(() => store.getOrders());
  const [promos, setPromos] = useState(() => store.getPromos());
  const [settings, setSettings] = useState(() =>
    initialCache?.settings ? { ...store.getSettings(), ...initialCache.settings } : store.getSettings()
  );
  const [cart, setCart] = useState(() =>
    store
      .getCart()
      .map((item) => {
        if (item?.product?.id) return item;
        if (item?.id) {
          const { size = 'ONE SIZE', quantity = 1, ...rest } = item;
          return { product: rest, size, quantity };
        }
        return null;
      })
      .filter((item) => item && item.product?.id && Number(item.quantity) > 0)
  );
  const [favorites, setFavorites] = useState(() => store.getFavorites());
  const [dbConfigured, setDbConfigured] = useState(false);
  const [bootstrapDone, setBootstrapDone] = useState(false);
  const [dbError, setDbError] = useState('');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isSyncingLocal, setIsSyncingLocal] = useState(false);
  const [localSyncNotice, setLocalSyncNotice] = useState('');
  const [hasPromosServer, setHasPromosServer] = useState(() => Boolean(initialCache?.hasPromos));
  const [syncError, setSyncError] = useState('');
  const [cartNotice, setCartNotice] = useState('');

  // Role & User (localhost preview override only works off-Telegram on localhost)
  const [devRoleOverride, setDevRoleOverride] = useState(null);
  const [serverRole, setServerRole] = useState(null);
  const [botUsername, setBotUsername] = useState('');
  const [productStats, setProductStats] = useState([]);
  const [accountingEntries, setAccountingEntries] = useState([]);
  const [likesCounts, setLikesCounts] = useState({});
  const tgUser = getTelegramUser(devRoleOverride);
  const role = resolveUserRole(tgUser, devRoleOverride, serverRole);
  const isStaff = canManageProducts(role);
  const isBrowserGuest = dbConfigured && !tg?.initData && !isLocalDevEnvironment();
  const supportUsername = (settings?.supportUsername || 'dybriansik').replace(/^@/, '');

  // Navigation & Filters
  const [activeTab, setActiveTab] = useState('catalog');
  const [activeCategory, setActiveCategory] = useState('all');
  const [availabilityFilter, setAvailabilityFilter] = useState('all');
  const [brandFilter, setBrandFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [sortBy, setSortBy] = useState('newest');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [visibleCount, setVisibleCount] = useState(CATALOG_PAGE_SIZE);

  // Overlays & Modals
  const [searchOpen, setSearchOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [checkoutMounted, setCheckoutMounted] = useState(false);
  const [appliedPromo, setAppliedPromo] = useState(null);
  const [cartToast, setCartToast] = useState(null);

  const catalogRef = useRef(null);
  const loadMoreRef = useRef(null);
  const lastSyncRef = useRef(0);
  const latestProductsRef = useRef(products);
  latestProductsRef.current = products;
  const catalogVersionRef = useRef(
    Array.isArray(initialCache?.products) && typeof initialCache?.catalogVersion === 'string'
      ? initialCache.catalogVersion
      : ''
  );
  const staffVersionRef = useRef('');
  const syncInFlightRef = useRef(false);
  const isStaffRef = useRef(isStaff);
  isStaffRef.current = isStaff;
  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;
  const cartToastTimerRef = useRef(null);

  const syncCatalogFromServer = useCallback(async (force = false, { silent = false, staffPoll = false } = {}) => {
    const now = Date.now();
    if (!force && now - lastSyncRef.current < 120_000) return;
    if (staffPoll && syncInFlightRef.current) return;
    lastSyncRef.current = now;
    syncInFlightRef.current = true;

    if (!silent) setIsRefreshing(true);
    let data;
    try {
      data = await fetchCatalogBootstrap({
        knownVersion: catalogVersionRef.current,
        knownStaffVersion: staffVersionRef.current,
        staffPoll
      });
    } finally {
      syncInFlightRef.current = false;
      if (!silent) setIsRefreshing(false);
      setBootstrapDone(true);
    }

    if (data?.networkError) {
      if (!silent) {
        setSyncError('Нет соединения с сервером. Проверьте интернет и обновите страницу.');
      }
      return;
    }

    if (!data?.configured) return;

    setDbConfigured(true);
    if (data.dbError) {
      if (!silent) {
        setDbError(data.dbError);
        setSyncError(`Ошибка Turso: ${data.dbError}`);
      }
      return;
    }

    if (data.staffUnchanged) {
      if (typeof data.staffVersion === 'string' && data.staffVersion) {
        staffVersionRef.current = data.staffVersion;
      }
      return;
    }

    setDbError('');
    setServerRole(data.role ?? null);
    if (typeof data.botUsername === 'string' && data.botUsername) {
      setBotUsername(data.botUsername);
    }
    if (typeof data.catalogVersion === 'string' && data.catalogVersion) {
      catalogVersionRef.current = data.catalogVersion;
    }
    if (typeof data.staffVersion === 'string' && data.staffVersion) {
      staffVersionRef.current = data.staffVersion;
    }
    if (data.likesCounts && typeof data.likesCounts === 'object') {
      setLikesCounts(data.likesCounts);
    }

    if (!data.catalogUnchanged) {
      const serverProducts = data.products || [];
      const serverInfo = data.infoItems || [];
      const serverSettings = data.settings || settings;
      const serverHasPromos = Boolean(data.hasPromos);
      setProducts(serverProducts);
      setInfoItems(serverInfo);
      if (data.settings) setSettings(data.settings);
      setHasPromosServer(serverHasPromos);
      store.saveCatalogCache({
        catalogVersion: catalogVersionRef.current,
        products: serverProducts,
        infoItems: serverInfo,
        settings: serverSettings,
        hasPromos: serverHasPromos
      });
      setCart((prevCart) => {
        if (prevCart.length === 0) return prevCart;
        const { nextCart, removedNames, priceUpdated, stockAdjusted } = reconcileCartWithProducts(
          prevCart,
          serverProducts
        );
        if (removedNames.length > 0) {
          setCartNotice(
            `Сняты с продажи и убраны из корзины: ${removedNames.join(', ')}`
          );
        } else if (stockAdjusted) {
          setCartNotice('Количество некоторых товаров в корзине обновлено с учётом остатка.');
        } else if (priceUpdated) {
          setCartNotice('Цены товаров в корзине обновлены по актуальному каталогу.');
        }
        return nextCart;
      });
    } else if (Array.isArray(latestProductsRef.current) && latestProductsRef.current.length > 0) {
      setCart((prevCart) => {
        if (prevCart.length === 0) return prevCart;
        const { nextCart, removedNames, priceUpdated, stockAdjusted } = reconcileCartWithProducts(
          prevCart,
          latestProductsRef.current
        );
        if (removedNames.length > 0) {
          setCartNotice(
            `Сняты с продажи и убраны из корзины: ${removedNames.join(', ')}`
          );
        } else if (stockAdjusted) {
          setCartNotice('Количество некоторых товаров в корзине обновлено с учётом остатка.');
        } else if (priceUpdated) {
          setCartNotice('Цены товаров в корзине обновлены по актуальному каталогу.');
        }
        return nextCart;
      });
    }

    if (Array.isArray(data.adminOrders)) {
      setOrders(data.adminOrders);
      setPromos(data.promos || []);
      setProductStats(Array.isArray(data.productStats) ? data.productStats : []);
      setAccountingEntries(Array.isArray(data.accountingEntries) ? data.accountingEntries : []);
    } else {
      setOrders(data.myOrders || []);
      setPromos([]);
      setProductStats([]);
      setAccountingEntries([]);
    }
  }, []);

  useEffect(() => {
    initTelegramApp();
    syncCatalogFromServer(true);

    const handleVisible = () => {
      if (document.visibilityState === 'visible') {
        if (isStaffRef.current) {
          syncCatalogFromServer(true, {
            silent: true,
            staffPoll: activeTabRef.current === 'admin'
          });
        } else {
          syncCatalogFromServer(false);
        }
      }
    };

    document.addEventListener('visibilitychange', handleVisible);
    return () => {
      document.removeEventListener('visibilitychange', handleVisible);
      if (cartToastTimerRef.current) clearTimeout(cartToastTimerRef.current);
    };
  }, [syncCatalogFromServer]);

  // Real-time-like silent 4s smart polling when Admin/Support panel is open
  useEffect(() => {
    if (activeTab !== 'admin' || !isStaff || !dbConfigured) return undefined;
    const intervalId = setInterval(() => {
      if (document.visibilityState === 'visible') {
        syncCatalogFromServer(true, { silent: true, staffPoll: true });
      }
    }, 4000);
    return () => clearInterval(intervalId);
  }, [activeTab, isStaff, dbConfigured, syncCatalogFromServer]);

  const deepLinkHandledRef = useRef(false);

  // Open product automatically from Telegram startapp=product_<id> or ?product=<id>
  useEffect(() => {
    if (deepLinkHandledRef.current || products.length === 0) return;
    let rawParam = '';
    try {
      const startParam = window.Telegram?.WebApp?.initDataUnsafe?.start_param || tg?.initDataUnsafe?.start_param || '';
      const urlParams = new URLSearchParams(window.location.search);
      const hashStr = window.location.hash.startsWith('#') ? window.location.hash.slice(1) : window.location.hash;
      const hashParams = new URLSearchParams(hashStr.includes('?') ? hashStr.split('?')[1] : hashStr);
      rawParam =
        startParam ||
        urlParams.get('product') ||
        urlParams.get('tgWebAppStartParam') ||
        hashParams.get('tgWebAppStartParam') ||
        hashParams.get('product') ||
        '';
    } catch {}
    if (!rawParam) {
      deepLinkHandledRef.current = true;
      return;
    }
    let decodedParam = rawParam;
    try {
      decodedParam = decodeURIComponent(rawParam);
    } catch {}
    const targetId = decodedParam.startsWith('product_')
      ? decodedParam.slice('product_'.length)
      : decodedParam;
    const matched = products.find((p) => p.id === targetId);
    if (matched) {
      deepLinkHandledRef.current = true;
      setSelectedProduct(matched);
      trackProductEvent(matched.id, 'view');
    } else if (bootstrapDone) {
      deepLinkHandledRef.current = true;
    }
  }, [products, bootstrapDone]);

  // Protect admin tab if role drops to buyer
  useEffect(() => {
    if (activeTab === 'admin' && role === ROLES.USER) {
      setActiveTab('catalog');
    }
  }, [activeTab, role]);

  // Persist changes to localStorage only after server check confirms Turso DB is not configured
  useEffect(() => {
    if (
      bootstrapDone &&
      !dbConfigured &&
      (localStorage.getItem('scredtres_products_v2') !== null || products !== SEED_PRODUCTS)
    ) {
      store.saveProducts(products);
      setLocalSavedProducts(products);
    }
  }, [products, dbConfigured, bootstrapDone]);

  useEffect(() => {
    if (bootstrapDone && !dbConfigured) store.saveInfoItems(infoItems);
  }, [infoItems, dbConfigured, bootstrapDone]);

  useEffect(() => {
    if (bootstrapDone && !dbConfigured) store.saveOrders(orders);
  }, [orders, dbConfigured, bootstrapDone]);

  useEffect(() => {
    if (bootstrapDone && !dbConfigured) store.savePromos(promos);
  }, [promos, dbConfigured, bootstrapDone]);

  useEffect(() => {
    if (bootstrapDone && !dbConfigured) store.saveSettings(settings);
  }, [settings, dbConfigured, bootstrapDone]);

  useEffect(() => {
    store.saveCart(cart);
  }, [cart]);

  useEffect(() => {
    store.saveFavorites(favorites);
  }, [favorites]);

  // Dynamic Telegram closing confirmation when cart has items or checkout is active
  useEffect(() => {
    setClosingConfirmation(cart.length > 0 || checkoutOpen);
  }, [cart.length, checkoutOpen]);

  const navigateTab = useCallback((nextTab) => {
    setActiveTab((prev) => (prev === nextTab ? prev : nextTab));
  }, []);

  const handleSelectCategory = useCallback((cat) => {
    setActiveCategory(cat);
  }, []);

  const handleSelectAvailability = useCallback((avail) => {
    setAvailabilityFilter(avail);
  }, []);

  // Navigate cleanly to the main store catalog screen
  const handleGoHome = useCallback(() => {
    setCheckoutOpen(false);
    setCartOpen(false);
    setSelectedProduct(null);
    setSearchOpen(false);
    navigateTab('catalog');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [navigateTab]);

  // Telegram native BackButton handling for overlays & tabs
  const handleNativeBack = useCallback(() => {
    if (checkoutOpen) {
      setCheckoutOpen(false);
      return;
    }
    if (cartOpen) {
      setCartOpen(false);
      return;
    }
    if (selectedProduct) {
      setSelectedProduct(null);
      return;
    }
    if (searchOpen) {
      setSearchOpen(false);
      return;
    }
    if (activeTab !== 'catalog') {
      navigateTab('catalog');
      window.scrollTo(0, 0);
    }
  }, [checkoutOpen, cartOpen, selectedProduct, searchOpen, activeTab, navigateTab]);

  useEffect(() => {
    const shouldShowBack =
      checkoutOpen || cartOpen || Boolean(selectedProduct) || searchOpen || activeTab !== 'catalog';
    setBackButton(shouldShowBack, handleNativeBack);
    return () => {
      setBackButton(false, handleNativeBack);
    };
  }, [checkoutOpen, cartOpen, selectedProduct, searchOpen, activeTab, handleNativeBack]);

  // Lock background scroll on desktop when modal/drawer is open without freezing Android WebView scroll
  useEffect(() => {
    const isLocked = Boolean(selectedProduct || cartOpen || checkoutOpen);
    document.body.style.overflow = '';
    document.documentElement.classList.toggle('modal-scroll-lock', isLocked);
    return () => {
      document.body.style.overflow = '';
      document.documentElement.classList.remove('modal-scroll-lock');
    };
  }, [selectedProduct, cartOpen, checkoutOpen]);

  const availableBrands = useMemo(() => {
    const query = deferredSearchQuery.trim();
    const min = minPrice !== '' ? Number(minPrice) : null;
    const max = maxPrice !== '' ? Number(maxPrice) : null;

    const counts = new Map();
    for (const p of products) {
      if (activeCategory !== 'all' && p.category !== activeCategory) continue;
      if (availabilityFilter !== 'all' && p.availability !== availabilityFilter) continue;
      if (query && !matchesProductSearch(p, query)) continue;
      if (min !== null && !Number.isNaN(min) && Number(p.price) < min) continue;
      if (max !== null && !Number.isNaN(max) && Number(p.price) > max) continue;

      const b = (p.brand || '').trim();
      if (!b) continue;
      counts.set(b, (counts.get(b) || 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
      .slice(0, 80);
  }, [products, activeCategory, availabilityFilter, deferredSearchQuery, minPrice, maxPrice]);

  useEffect(() => {
    if (brandFilter !== 'all' && !availableBrands.some((b) => b.name === brandFilter)) {
      setBrandFilter('all');
    }
  }, [brandFilter, availableBrands]);

  // Filtered & sorted catalog list (uses deferredSearchQuery to keep typing responsive)
  const filteredProducts = useMemo(() => {
    const query = deferredSearchQuery.trim();
    const min = minPrice !== '' ? Number(minPrice) : null;
    const max = maxPrice !== '' ? Number(maxPrice) : null;

    const list = products.filter((p) => {
      if (activeCategory !== 'all' && p.category !== activeCategory) return false;
      if (availabilityFilter !== 'all' && p.availability !== availabilityFilter) return false;
      if (brandFilter !== 'all' && (p.brand || '').trim() !== brandFilter) return false;

      if (query && !matchesProductSearch(p, query)) return false;

      if (min !== null && !Number.isNaN(min) && Number(p.price) < min) return false;
      if (max !== null && !Number.isNaN(max) && Number(p.price) > max) return false;

      return true;
    });

    const sorted = [...list];
    if (sortBy === 'price-asc') {
      sorted.sort((a, b) => Number(a.price) - Number(b.price));
    } else if (sortBy === 'price-desc') {
      sorted.sort((a, b) => Number(b.price) - Number(a.price));
    } else {
      const tsById = new Map();
      const relById = new Map();
      for (const item of sorted) {
        const ts = Date.parse(item.createdAt || '');
        tsById.set(item.id, Number.isFinite(ts) ? ts : 0);
        if (query) {
          relById.set(item.id, scoreProductSearch(item, query));
        }
      }
      sorted.sort((a, b) => {
        if (query) {
          const diff = (relById.get(b.id) || 0) - (relById.get(a.id) || 0);
          if (diff !== 0) return diff;
        }
        return tsById.get(b.id) - tsById.get(a.id);
      });
    }

    return sorted;
  }, [products, activeCategory, availabilityFilter, brandFilter, deferredSearchQuery, sortBy, minPrice, maxPrice]);

  const hasActiveFilters = Boolean(
    searchQuery.trim() ||
      activeCategory !== 'all' ||
      availabilityFilter !== 'all' ||
      brandFilter !== 'all' ||
      sortBy !== 'newest' ||
      minPrice !== '' ||
      maxPrice !== ''
  );

  const handleResetFilters = useCallback(() => {
    setActiveCategory('all');
    setAvailabilityFilter('all');
    setBrandFilter('all');
    setSearchQuery('');
    setSortBy('newest');
    setMinPrice('');
    setMaxPrice('');
  }, []);

  const scrollToCatalog = useCallback(() => {
    setSearchOpen(false);
    navigateTab('catalog');
    setTimeout(() => {
      catalogRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  }, [navigateTab]);

  // Cart Actions (stored strictly as { product, size, quantity })
  const handleAddToCart = useCallback((product, size, quantity = 1) => {
    const chosenSize = size || product.sizes?.[0] || 'ONE SIZE';
    const stockLimit = getItemStockLimit(product, chosenSize);
    if (stockLimit !== null && stockLimit <= 0) return;

    const addQty = Math.max(1, Math.min(stockLimit ?? 99, Number(quantity) || 1));
    trackProductEvent(product.id, 'cart');
    setCart((prev) => {
      const existingIndex = prev.findIndex(
        (item) => item.product.id === product.id && item.size === chosenSize
      );
      if (existingIndex > -1) {
        const updated = [...prev];
        updated[existingIndex] = {
          ...updated[existingIndex],
          product,
          quantity: Math.min(stockLimit ?? 99, updated[existingIndex].quantity + addQty)
        };
        return updated;
      }
      return [...prev, { product, size: chosenSize, quantity: addQty }];
    });

    setCartToast({ name: product.name, size: chosenSize });
    if (cartToastTimerRef.current) clearTimeout(cartToastTimerRef.current);
    cartToastTimerRef.current = setTimeout(() => setCartToast(null), 3200);
  }, []);

  const handleQuickAddCard = useCallback(
    (product, size) => handleAddToCart(product, size, 1),
    [handleAddToCart]
  );

  const handleUpdateCartQuantity = (productId, size, newQuantity) => {
    if (newQuantity <= 0) {
      handleRemoveCartItem(productId, size);
      return;
    }
    setCart((prev) =>
      prev.map((item) => {
        if (item.product.id !== productId || item.size !== size) return item;
        const stockLimit = getItemStockLimit(item.product, size);
        if (stockLimit !== null && stockLimit <= 0) {
          return item;
        }
        const maxAllowed = stockLimit !== null ? stockLimit : 99;
        const clamped = Math.min(maxAllowed, Math.max(1, Math.floor(Number(newQuantity) || 1)));
        return { ...item, quantity: clamped };
      })
    );
  };

  const handleRemoveCartItem = (productId, size) => {
    setCart((prev) =>
      prev.filter((item) => !(item.product.id === productId && item.size === size))
    );
  };

  const handleChangeCartItemSize = useCallback((productId, oldSize, newSize) => {
    if (!productId || !newSize || oldSize === newSize) return;
    setCart((prev) => {
      const currentIdx = prev.findIndex(
        (item) => item.product.id === productId && item.size === oldSize
      );
      if (currentIdx === -1) return prev;
      const current = prev[currentIdx];
      const targetLimit = getItemStockLimit(current.product, newSize);
      if (targetLimit !== null && targetLimit <= 0) return prev;
      const maxAllowed = targetLimit !== null ? targetLimit : 99;

      const existingTargetIdx = prev.findIndex(
        (item) => item.product.id === productId && item.size === newSize
      );
      if (existingTargetIdx > -1) {
        return prev
          .map((item, idx) =>
            idx === existingTargetIdx
              ? {
                  ...item,
                  quantity: Math.min(maxAllowed, item.quantity + current.quantity)
                }
              : item
          )
          .filter((_, idx) => idx !== currentIdx);
      }

      return prev.map((item, idx) =>
        idx === currentIdx
          ? {
              ...item,
              size: newSize,
              quantity: Math.min(maxAllowed, Math.max(1, item.quantity))
            }
          : item
      );
    });
  }, []);

  const usedPromoCodes = useMemo(() => {
    const set = new Set();
    for (const o of orders) {
      if (!o || o.status === 'cancelled') continue;
      const code = String(o.pricing?.promoCode || '').trim().toUpperCase();
      if (code) set.add(code);
    }
    return Array.from(set);
  }, [orders]);

  const favoritesRef = useRef(favorites);
  favoritesRef.current = favorites;

  // Favorites Actions (optimistic + persistent DB heart counter)
  const handleToggleFavorite = useCallback((productId) => {
    if (!productId) return;
    const wasFavorite = favoritesRef.current.includes(productId);
    setFavorites((prev) =>
      wasFavorite ? prev.filter((id) => id !== productId) : prev.includes(productId) ? prev : [...prev, productId]
    );
    setLikesCounts((prev) => {
      const curr = Math.max(0, Number(prev[productId]) || 0);
      const next = wasFavorite ? Math.max(0, curr - 1) : curr + 1;
      return { ...prev, [productId]: next };
    });

    if (typeof fetch === 'function') {
      fetch('/api/analytics', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-telegram-init-data': getTg()?.initData || ''
        },
        body: JSON.stringify({
          productId,
          event: wasFavorite ? 'unlike' : 'like'
        })
      })
        .then((r) => (r.ok ? r.json().catch(() => null) : null))
        .then((data) => {
          if (data?.ok && typeof data.likesCount === 'number') {
            setLikesCounts((prev) => ({ ...prev, [productId]: data.likesCount }));
          }
        })
        .catch(() => {});
    }
  }, []);

  const handleOpenProduct = useCallback((product) => {
    setSelectedProduct(product);
    if (product?.id) {
      trackProductEvent(product.id, 'view');
    }
  }, []);

  const similarProducts = useMemo(() => {
    if (!selectedProduct) return [];
    const targetBrand = (selectedProduct.brand || '').trim().toLowerCase();
    const targetCat = selectedProduct.category;
    const scored = [];
    for (const p of products) {
      if (p.id === selectedProduct.id) continue;
      const sameCat = p.category === targetCat;
      const sameBrand = targetBrand && (p.brand || '').trim().toLowerCase() === targetBrand;
      if (!sameCat && !sameBrand) continue;
      const score = (sameBrand ? 2 : 0) + (sameCat ? 1 : 0);
      scored.push({ product: p, score });
    }
    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, 4).map((x) => x.product);
  }, [selectedProduct, products]);

  const favoriteSet = useMemo(() => new Set(favorites), [favorites]);

  // Progressive catalog batching so initial mount & mobile scroll stay smooth
  useEffect(() => {
    setVisibleCount(CATALOG_PAGE_SIZE);
  }, [activeCategory, availabilityFilter, brandFilter, searchQuery, sortBy, minPrice, maxPrice]);

  const visibleProducts = useMemo(
    () => filteredProducts.slice(0, visibleCount),
    [filteredProducts, visibleCount]
  );

  useEffect(() => {
    if (activeTab !== 'catalog' || visibleCount >= filteredProducts.length) return;
    const node = loadMoreRef.current;
    if (!node || typeof IntersectionObserver !== 'function') return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisibleCount((prev) =>
            Math.min(filteredProducts.length, prev + CATALOG_PAGE_SIZE)
          );
        }
      },
      { rootMargin: '700px 0px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [activeTab, visibleCount, filteredProducts.length]);

  // Reactive order summary (stays in sync if catalog prices refresh during checkout)
  const liveCheckoutSummary = useMemo(() => {
    if (cart.length === 0) return null;
    const stdShipping = settings?.standardShippingCost ?? 490;
    const subtotal = cart.reduce((sum, item) => sum + Number(item.product.price || 0) * item.quantity, 0);
    const totalQty = cart.reduce((sum, item) => sum + item.quantity, 0);
    const promoEligible = Boolean(
      appliedPromo &&
        (!appliedPromo.minItems || totalQty >= Number(appliedPromo.minItems)) &&
        (!appliedPromo.minSubtotal || subtotal >= Number(appliedPromo.minSubtotal))
    );
    const activePromo = promoEligible ? appliedPromo : null;
    const discountAmount = activePromo
      ? Math.round((subtotal * Number(activePromo.discountPercent || 0)) / 100)
      : 0;
    const shippingCost = stdShipping;
    const total = Math.max(0, subtotal - discountAmount + shippingCost);
    return {
      items: cart,
      subtotal,
      discountAmount,
      shippingCost,
      total,
      appliedPromo: activePromo
    };
  }, [cart, appliedPromo, settings]);

  // Order Submission
  const handleProceedToCheckout = useCallback(() => {
    setCartOpen(false);
    setCheckoutMounted(true);
    setCheckoutOpen(true);
  }, []);

  const handleOpenCart = useCallback(() => {
    setCartToast(null);
    setCartOpen(true);
  }, []);

  const handleOpenFavorites = useCallback(() => {
    setSearchOpen(false);
    navigateTab('favorites');
    window.scrollTo(0, 0);
  }, [navigateTab]);

  const handleToggleSearch = useCallback(() => {
    navigateTab('catalog');
    setSearchOpen((prev) => {
      const next = !prev;
      if (next) {
        setTimeout(() => {
          const anchorTop = catalogRef.current?.getBoundingClientRect().top ?? 0;
          if (anchorTop > 80) {
            catalogRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
        }, 40);
      }
      return next;
    });
  }, [navigateTab]);

  const handleSelectBottomTab = useCallback(
    (tab) => {
      setSearchOpen(false);
      setSelectedProduct(null);
      setCheckoutOpen(false);
      if (tab === 'cart') {
        setCartToast(null);
        setCartOpen(true);
        return;
      }
      setCartOpen(false);
      if (tab === 'admin') {
        syncCatalogFromServer(true);
      } else if (tab === 'profile') {
        syncCatalogFromServer(false);
      }
      navigateTab(tab);
      window.scrollTo(0, 0);
    },
    [syncCatalogFromServer, navigateTab]
  );

  const handleCloseSearch = useCallback(() => setSearchOpen(false), []);
  const handleCloseProduct = useCallback(() => setSelectedProduct(null), []);
  const handleCloseCart = useCallback(() => setCartOpen(false), []);
  const handleCloseCheckout = useCallback(() => setCheckoutOpen(false), []);
  const handleGoToCatalogTab = useCallback(() => navigateTab('catalog'), [navigateTab]);

  const handleOrderSuccess = (orderRecord) => {
    setOrders((prev) => [orderRecord, ...prev]);
    setCart([]);
    setAppliedPromo(null);
    if (isStaff && orderRecord?.orderId) {
      const autoTitle =
        (orderRecord.items || [])
          .map((it) => `${it.name}${it.size ? ` (${it.size})` : ''}${it.quantity > 1 ? ` ×${it.quantity}` : ''}`)
          .join(', ')
          .slice(0, 180) || orderRecord.orderId;
      const autoDetails = (orderRecord.items || [])
        .map((it) => `${it.name} [${it.size}] ×${it.quantity} (${it.availability === 'in_stock' ? 'В наличии' : 'Под заказ'})`)
        .join('; ')
        .slice(0, 1000);
      const autoCustomer = [
        orderRecord.customer?.fullName,
        orderRecord.customer?.telegramUsername,
        orderRecord.customer?.phone,
        orderRecord.delivery?.method === 'pickup_blg'
          ? 'Самовывоз (Благовещенск)'
          : [orderRecord.delivery?.city, orderRecord.delivery?.address].filter(Boolean).join(', ')
      ]
        .filter(Boolean)
        .join(' · ')
        .slice(0, 500);
      setAccountingEntries((prev) => {
        const entryId = `acc-${orderRecord.orderId}`;
        if (prev.some((e) => e.id === entryId || e.orderId === orderRecord.orderId)) return prev;
        return [
          {
            id: entryId,
            orderId: orderRecord.orderId,
            source: 'from_bot',
            buyoutType: 'with_delivery',
            title: autoTitle,
            itemDetails: autoDetails,
            customerInfo: autoCustomer,
            yuanPrice: 0,
            yuanRate: 0,
            clientPaid: Number(orderRecord.pricing?.total || 0),
            deliveryCost: 0,
            deliveryPaid: false,
            note: orderRecord.comment || '',
            createdBy: 'bot',
            createdAt: orderRecord.timestamp || new Date().toISOString(),
            updatedAt: orderRecord.timestamp || new Date().toISOString()
          },
          ...prev
        ];
      });
    }
    if (Array.isArray(orderRecord?.items) && orderRecord.items.length > 0) {
      const deductedByProd = new Map();
      for (const it of orderRecord.items) {
        if (!it?.id || !it?.size) continue;
        const map = deductedByProd.get(it.id) || {};
        map[it.size] = (map[it.size] || 0) + (Number(it.quantity) || 1);
        deductedByProd.set(it.id, map);
      }
      setProducts((prev) =>
        prev.map((p) => {
          if (p.availability !== 'in_stock' || !p.sizeStock) return p;
          const ded = deductedByProd.get(p.id);
          if (!ded) return p;
          const nextStock = { ...p.sizeStock };
          let changed = false;
          for (const [sz, qty] of Object.entries(ded)) {
            if (typeof nextStock[sz] === 'number') {
              nextStock[sz] = Math.max(0, nextStock[sz] - qty);
              changed = true;
            }
          }
          return changed ? { ...p, sizeStock: nextStock } : p;
        })
      );
    }
  };

  // Admin / Support CRUD Actions (writes to Turso via /api/admin when configured)
  const inFlightDeletesRef = useRef(new Set());

  const runAdminMutation = async (action, payload, applyLocal) => {
    if (!dbConfigured) {
      applyLocal();
      return { ok: true };
    }

    try {
      setSyncError('');
      const res = await sendAdminAction(action, payload);
      applyLocal(res);
      return { ok: true, data: res };
    } catch (err) {
      haptic.error();
      const message = err.message || 'Ошибка синхронизации с базой данных';
      setSyncError(message);
      return { ok: false, error: message };
    }
  };

  const runOptimisticDelete = async (lockKey, action, payload, applyLocal, rollbackLocal) => {
    if (inFlightDeletesRef.current.has(lockKey)) {
      return { ok: false, error: 'Удаление уже выполняется' };
    }
    inFlightDeletesRef.current.add(lockKey);
    applyLocal();

    if (!dbConfigured) {
      inFlightDeletesRef.current.delete(lockKey);
      return { ok: true };
    }

    try {
      setSyncError('');
      await sendAdminAction(action, payload);
      return { ok: true };
    } catch (err) {
      rollbackLocal();
      haptic.error();
      const message = err.message || 'Ошибка синхронизации с базой данных';
      setSyncError(message);
      return { ok: false, error: message };
    } finally {
      inFlightDeletesRef.current.delete(lockKey);
    }
  };

  const seedById = useMemo(() => new Map(SEED_PRODUCTS.map((p) => [p.id, p])), []);

  const localUnsyncedProducts = useMemo(() => {
    if (!dbConfigured || dbError || !Array.isArray(localSavedProducts) || localSavedProducts.length === 0) {
      return [];
    }
    const serverById = new Map(products.map((p) => [p.id, p]));
    return localSavedProducts.filter((lp) => {
      if (!lp?.id || !lp?.name) return false;
      const serverMatch = serverById.get(lp.id);
      if (serverMatch && sameProductSnapshot(lp, serverMatch)) return false;
      const seedMatch = seedById.get(lp.id);
      if (seedMatch && sameProductSnapshot(lp, seedMatch)) return false;
      return true;
    });
  }, [dbConfigured, dbError, localSavedProducts, products, seedById]);

  useEffect(() => {
    if (
      dbConfigured &&
      !dbError &&
      !isSyncingLocal &&
      Array.isArray(localSavedProducts) &&
      localSavedProducts.length > 0 &&
      localUnsyncedProducts.length === 0
    ) {
      store.clearProducts();
      setLocalSavedProducts([]);
    }
  }, [dbConfigured, dbError, isSyncingLocal, localSavedProducts, localUnsyncedProducts.length]);

  const handleSyncLocalToTurso = async () => {
    if (!dbConfigured || isSyncingLocal || localUnsyncedProducts.length === 0) return;
    setIsSyncingLocal(true);
    setSyncError('');
    setLocalSyncNotice('');
    try {
      const BATCH_SIZE = 30;
      let totalSynced = 0;
      let totalSkipped = 0;
      const queue = [...localUnsyncedProducts];

      for (let i = 0; i < queue.length; i += BATCH_SIZE) {
        const chunk = queue.slice(i, i + BATCH_SIZE);
        setLocalSyncNotice(`Перенос ${Math.min(i + chunk.length, queue.length)} из ${queue.length}...`);
        const res = await sendAdminAction('sync_products', { products: chunk });
        totalSynced += Number(res?.syncedCount) || chunk.length;
        totalSkipped += Number(res?.skippedCount) || 0;
      }

      store.clearProducts();
      setLocalSavedProducts([]);
      await syncCatalogFromServer(true);
      haptic.success();
      setLocalSyncNotice(
        totalSkipped > 0
          ? `Перенесено: ${totalSynced} шт. (пропущено некорректных: ${totalSkipped})`
          : `Перенесено в Turso: ${totalSynced} шт.`
      );
    } catch (err) {
      haptic.error();
      const message = err.message || 'Не удалось перенести локальные товары';
      setSyncError(message);
      setLocalSyncNotice(`Ошибка: ${message}`);
    } finally {
      setIsSyncingLocal(false);
    }
  };

  const handleSaveProduct = (savedProduct) =>
    runAdminMutation('save_product', savedProduct, () => {
      setProducts((prev) => {
        const exists = prev.some((p) => p.id === savedProduct.id);
        if (exists) {
          return prev.map((p) => (p.id === savedProduct.id ? savedProduct : p));
        }
        return [savedProduct, ...prev];
      });
      setCart((prev) =>
        prev.map((item) =>
          item.product.id === savedProduct.id ? { ...item, product: savedProduct } : item
        )
      );
    });

  const handleDeleteProduct = (productId) => {
    const removedIndex = products.findIndex((p) => p.id === productId);
    const removedProduct = removedIndex >= 0 ? products[removedIndex] : null;
    const wasFavorite = favorites.includes(productId);
    const removedCartItems = cart.filter((item) => item.product.id === productId);

    return runOptimisticDelete(
      `product:${productId}`,
      'delete_product',
      { productId },
      () => {
        setProducts((prev) => prev.filter((p) => p.id !== productId));
        setFavorites((prev) => prev.filter((id) => id !== productId));
        setCart((prev) => prev.filter((item) => item.product.id !== productId));
      },
      () => {
        if (removedProduct) {
          setProducts((prev) => {
            if (prev.some((p) => p.id === productId)) return prev;
            const next = [...prev];
            const insertAt = removedIndex >= 0 && removedIndex <= next.length ? removedIndex : 0;
            next.splice(insertAt, 0, removedProduct);
            return next;
          });
        }
        if (wasFavorite) {
          setFavorites((prev) => (prev.includes(productId) ? prev : [...prev, productId]));
        }
        if (removedCartItems.length > 0) {
          setCart((prev) => {
            const existingKeys = new Set(prev.map((item) => `${item.product.id}:${item.size}`));
            const toRestore = removedCartItems.filter(
              (item) => !existingKeys.has(`${item.product.id}:${item.size}`)
            );
            return toRestore.length > 0 ? [...prev, ...toRestore] : prev;
          });
        }
      }
    );
  };

  const handleSaveInfoItem = (item) =>
    runAdminMutation('save_info', item, () => {
      setInfoItems((prev) => {
        const exists = prev.some((i) => i.id === item.id);
        if (exists) {
          return prev.map((i) => (i.id === item.id ? item : i));
        }
        return [item, ...prev];
      });
    });

  const handleDeleteInfoItem = (itemId) => {
    const removedIndex = infoItems.findIndex((i) => i.id === itemId);
    const removedItem = removedIndex >= 0 ? infoItems[removedIndex] : null;
    return runOptimisticDelete(
      `info:${itemId}`,
      'delete_info',
      { itemId },
      () => {
        setInfoItems((prev) => prev.filter((i) => i.id !== itemId));
      },
      () => {
        if (!removedItem) return;
        setInfoItems((prev) => {
          if (prev.some((i) => i.id === itemId)) return prev;
          const next = [...prev];
          const insertAt = removedIndex >= 0 && removedIndex <= next.length ? removedIndex : 0;
          next.splice(insertAt, 0, removedItem);
          return next;
        });
      }
    );
  };

  const handleUpdateOrder = (orderId, patch) =>
    runAdminMutation('update_order', { orderId, patch }, () => {
      setOrders((prev) =>
        prev.map((o) => (o.orderId === orderId ? { ...o, ...patch } : o))
      );
    });

  const handleDeleteOrder = (orderId) => {
    const removedIndex = orders.findIndex((o) => o.orderId === orderId);
    const removedOrder = removedIndex >= 0 ? orders[removedIndex] : null;
    return runOptimisticDelete(
      `order:${orderId}`,
      'delete_order',
      { orderId },
      () => {
        setOrders((prev) => prev.filter((o) => o.orderId !== orderId));
      },
      () => {
        if (!removedOrder) return;
        setOrders((prev) => {
          if (prev.some((o) => o.orderId === orderId)) return prev;
          const next = [...prev];
          const insertAt = removedIndex >= 0 && removedIndex <= next.length ? removedIndex : 0;
          next.splice(insertAt, 0, removedOrder);
          return next;
        });
      }
    );
  };

  const handleAddPromo = (promo) =>
    runAdminMutation('add_promo', promo, () => {
      setHasPromosServer(true);
      setPromos((prev) => {
        const filtered = prev.filter((p) => p.code !== promo.code);
        return [promo, ...filtered];
      });
    });

  const handleDeletePromo = (code) => {
    const removedIndex = promos.findIndex((p) => p.code === code);
    const removedPromo = removedIndex >= 0 ? promos[removedIndex] : null;
    return runOptimisticDelete(
      `promo:${code}`,
      'delete_promo',
      { code },
      () => {
        setPromos((prev) => {
          const next = prev.filter((p) => p.code !== code);
          setHasPromosServer(next.length > 0);
          return next;
        });
      },
      () => {
        if (!removedPromo) return;
        setPromos((prev) => {
          if (prev.some((p) => p.code === code)) return prev;
          const next = [...prev];
          const insertAt = removedIndex >= 0 && removedIndex <= next.length ? removedIndex : 0;
          next.splice(insertAt, 0, removedPromo);
          setHasPromosServer(true);
          return next;
        });
      }
    );
  };

  const handleSaveSettings = (nextSettings) =>
    runAdminMutation('save_settings', nextSettings, (res) => {
      setSettings(res?.settings || nextSettings);
    });

  const handleSaveAccounting = (entry) =>
    runAdminMutation('save_accounting', entry, (res) => {
      const saved = res?.entry || entry;
      setAccountingEntries((prev) => {
        const exists = prev.some((e) => e.id === saved.id);
        if (exists) {
          return prev.map((e) => (e.id === saved.id ? saved : e));
        }
        return [saved, ...prev];
      });
    });

  const handleDeleteAccounting = (entryId) => {
    const removedIndex = accountingEntries.findIndex((e) => e.id === entryId);
    const removedEntry = removedIndex >= 0 ? accountingEntries[removedIndex] : null;
    return runOptimisticDelete(
      `accounting:${entryId}`,
      'delete_accounting',
      { entryId },
      () => {
        setAccountingEntries((prev) => prev.filter((e) => e.id !== entryId));
      },
      () => {
        if (!removedEntry) return;
        setAccountingEntries((prev) => {
          if (prev.some((e) => e.id === entryId)) return prev;
          const next = [...prev];
          const insertAt = removedIndex >= 0 && removedIndex <= next.length ? removedIndex : 0;
          next.splice(insertAt, 0, removedEntry);
          return next;
        });
      }
    );
  };

  const handleImportBackup = (backup) =>
    runAdminMutation('import_backup', backup, () => {
      if (Array.isArray(backup.products)) setProducts(backup.products);
      if (Array.isArray(backup.infoItems)) setInfoItems(backup.infoItems);
      if (Array.isArray(backup.orders)) setOrders(backup.orders);
      if (Array.isArray(backup.promos)) {
        setPromos(backup.promos);
        setHasPromosServer(backup.promos.length > 0);
      }
      if (backup.settings && typeof backup.settings === 'object') {
        setSettings((prev) => ({ ...prev, ...backup.settings }));
      }
    });

  const cartCount = useMemo(
    () => cart.reduce((sum, item) => sum + item.quantity, 0),
    [cart]
  );

  return (
    <div className="min-h-screen bg-black text-white flex flex-col font-montserrat selection:bg-white selection:text-black">
      {/* Header */}
      <Header
        cartCount={cartCount}
        favoritesCount={favorites.length}
        onOpenCart={handleOpenCart}
        onOpenFavorites={handleOpenFavorites}
        onToggleSearch={handleToggleSearch}
        searchOpen={searchOpen}
        onGoHome={handleGoHome}
      />

      {/* Main Content */}
      <main className="flex-1 pb-20">
        {syncError && (
          <div className="max-w-4xl mx-auto px-4 pt-4">
            <div className="p-3.5 rounded-2xl bg-[#18181e] text-white text-xs flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{syncError}</span>
              </div>
              <button
                type="button"
                onClick={() => setSyncError('')}
                className="w-7 h-7 rounded-full bg-[#24242c] text-[#9999a4] hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
        {activeTab === 'catalog' && (
          <>
            <HeroBanner bannerImages={settings?.bannerImages} onExploreCatalog={scrollToCatalog} />

            <div ref={catalogRef} className="scroll-mt-[65px]" />

            <SearchBar
              isOpen={searchOpen}
              onClose={handleCloseSearch}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              minPrice={minPrice}
              onMinPriceChange={setMinPrice}
              maxPrice={maxPrice}
              onMaxPriceChange={setMaxPrice}
              onResetFilters={handleResetFilters}
              hasActiveFilters={hasActiveFilters}
              totalResults={filteredProducts.length}
            />

            <CategoryFilter
              activeCategory={activeCategory}
              onSelectCategory={handleSelectCategory}
              availabilityFilter={availabilityFilter}
              onAvailabilityChange={handleSelectAvailability}
              brandFilter={brandFilter}
              onBrandChange={setBrandFilter}
              availableBrands={availableBrands}
              sortBy={sortBy}
              onSortChange={setSortBy}
              searchQuery={searchQuery}
              searchOpen={searchOpen}
              minPrice={minPrice}
              maxPrice={maxPrice}
              onMinPriceChange={setMinPrice}
              onMaxPriceChange={setMaxPrice}
              onOpenSearch={handleToggleSearch}
              onClearSearch={() => setSearchQuery('')}
              onClearPrice={() => {
                setMinPrice('');
                setMaxPrice('');
              }}
              onResetFilters={handleResetFilters}
              totalResults={filteredProducts.length}
            />

            <section className="max-w-6xl mx-auto px-3.5 sm:px-4 py-4">
              {products.length === 0 && !bootstrapDone ? (
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4">
                  {[0, 1, 2, 3].map((i) => (
                    <div
                      key={i}
                      className="rounded-[18px] bg-[#121215] overflow-hidden animate-pulse"
                    >
                      <div className="aspect-[4/4.3] bg-[#1a1a1f]" />
                      <div className="p-3 space-y-2">
                        <div className="h-3 w-3/4 bg-[#1d1d24] rounded" />
                        <div className="h-4 w-1/2 bg-[#23232b] rounded" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : products.length === 0 ? (
                <div className="max-w-md mx-auto my-8 p-6 sm:p-8 bg-[#121215] rounded-3xl text-center space-y-4">
                  <div className="w-12 h-12 mx-auto rounded-full bg-[#1c1c22] flex items-center justify-center">
                    <Package className="w-5 h-5 text-white" />
                  </div>
                  <div className="space-y-1.5">
                    <h2 className="text-sm font-cinzel font-bold uppercase tracking-wider text-white">
                      Каталог SCREDTRES
                    </h2>
                    <p className="text-xs text-[#888892] leading-relaxed">
                      Каталог обновляется. По вопросам наличия и индивидуального заказа напишите в поддержку.
                    </p>
                  </div>
                  <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-1">
                    {isStaff && (
                      <button
                        type="button"
                        onClick={() => {
                          haptic.medium();
                          setActiveTab('admin');
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        className="w-full sm:w-auto px-5 py-2.5 rounded-full bg-white text-black hover:bg-[#e5e5eb] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                        <span>Добавить товар</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        haptic.medium();
                        openTelegramLink(`https://t.me/${supportUsername}`);
                      }}
                      className={`w-full sm:w-auto px-5 py-2.5 rounded-full text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                        isStaff
                          ? 'bg-[#1c1c23] text-white hover:bg-[#262630]'
                          : 'bg-white text-black hover:bg-[#e5e5eb]'
                      }`}
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>Написать @{supportUsername}</span>
                    </button>
                  </div>
                </div>
              ) : filteredProducts.length === 0 ? (
                <div className="py-16 text-center space-y-4 max-w-xs mx-auto">
                  <SearchX className="w-8 h-8 text-[#4e4e58] mx-auto" />
                  <div className="space-y-1">
                    <h3 className="text-xs font-semibold text-white uppercase tracking-wider">
                      Ничего не найдено
                    </h3>
                    <p className="text-xs text-[#7c7c86]">
                      Попробуйте изменить запрос или сбросить фильтры поиска.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      haptic.light();
                      handleResetFilters();
                    }}
                    className="px-5 py-2.5 rounded-full bg-white text-black text-xs font-semibold hover:bg-[#e5e5eb] transition-colors cursor-pointer"
                  >
                    Сбросить фильтры
                  </button>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
                    {visibleProducts.map((product, idx) => (
                      <ProductCard
                        key={product.id}
                        product={product}
                        onSelectProduct={handleOpenProduct}
                        isFavorite={favoriteSet.has(product.id)}
                        likesCount={likesCounts[product.id] || 0}
                        onToggleFavorite={handleToggleFavorite}
                        onQuickAddToCart={handleQuickAddCard}
                        priority={idx < 4}
                      />
                    ))}
                  </div>

                  {visibleCount < filteredProducts.length && (
                    <div ref={loadMoreRef} className="pt-6 pb-2 flex justify-center">
                      <button
                        type="button"
                        onClick={() =>
                          setVisibleCount((prev) =>
                            Math.min(filteredProducts.length, prev + CATALOG_PAGE_SIZE)
                          )
                        }
                        className="px-6 py-2.5 rounded-full bg-[#18181d] hover:bg-[#23232b] text-xs font-medium text-[#d4d4dc] hover:text-white transition-colors cursor-pointer"
                      >
                        Показать ещё ({filteredProducts.length - visibleCount})
                      </button>
                    </div>
                  )}
                </>
              )}
            </section>
          </>
        )}

        <Suspense fallback={null}>
          {activeTab === 'favorites' && (
            <FavoritesView
              favoriteIds={favorites}
              likesCounts={likesCounts}
              products={products}
              onSelectProduct={handleOpenProduct}
              onToggleFavorite={handleToggleFavorite}
              onAddToCart={handleAddToCart}
              onGoToCatalog={handleGoToCatalogTab}
            />
          )}

          {activeTab === 'reviews' && (
            <ReviewsView onGoToCatalog={handleGoToCatalogTab} />
          )}

          {activeTab === 'profile' && (
            <ProfileView
              role={role}
              isRoleLoading={!bootstrapDone && !devRoleOverride}
              orders={orders}
              infoItems={infoItems}
              settings={settings}
              devRoleOverride={devRoleOverride}
              onChangeDevRole={setDevRoleOverride}
              onOpenAdminPanel={() => {
                syncCatalogFromServer(true);
                navigateTab('admin');
                window.scrollTo(0, 0);
              }}
            />
          )}

          {activeTab === 'admin' && isStaff && (
            <AdminPanel
              role={role}
              products={products}
              onSaveProduct={handleSaveProduct}
              onDeleteProduct={handleDeleteProduct}
              infoItems={infoItems}
              onSaveInfoItem={handleSaveInfoItem}
              onDeleteInfoItem={handleDeleteInfoItem}
              orders={orders}
              onUpdateOrder={handleUpdateOrder}
              onDeleteOrder={handleDeleteOrder}
              promos={promos}
              onAddPromo={handleAddPromo}
              onDeletePromo={handleDeletePromo}
              settings={settings}
              onSaveSettings={handleSaveSettings}
              onImportBackup={handleImportBackup}
              dbConfigured={dbConfigured}
              dbError={dbError}
              isRefreshing={isRefreshing}
              onRefreshCatalog={() => syncCatalogFromServer(true)}
              localUnsyncedCount={localUnsyncedProducts.length}
              isSyncingLocal={isSyncingLocal}
              localSyncNotice={localSyncNotice}
              onDismissLocalSyncNotice={() => setLocalSyncNotice('')}
              onSyncLocalToTurso={handleSyncLocalToTurso}
              onOpenProduct={handleOpenProduct}
              productStats={productStats}
              accountingEntries={accountingEntries}
              onSaveAccounting={handleSaveAccounting}
              onDeleteAccounting={handleDeleteAccounting}
            />
          )}
        </Suspense>
      </main>

      <ScrollTopButton
        hidden={Boolean(cartToast || selectedProduct || cartOpen || checkoutOpen)}
      />

      <Footer onGoHome={handleGoHome} />

      <BottomNav
        activeTab={activeTab}
        onSelectTab={handleSelectBottomTab}
        cartCount={cartCount}
        favoritesCount={favorites.length}
        role={role}
      />

      {/* Quick Cart Toast */}
      {cartToast && !cartOpen && !checkoutOpen && (
        <div className="animate-toast-in fixed bottom-[86px] left-4 right-4 z-40 max-w-md mx-auto pointer-events-auto">
          <div className="px-3.5 py-2.5 rounded-2xl bg-[#16161b]/96 backdrop-blur-xl shadow-2xl flex items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-6 h-6 rounded-full bg-white text-black flex items-center justify-center shrink-0">
                <Check className="w-3.5 h-3.5" />
              </div>
              <span className="text-white truncate">
                Добавлено: <span className="font-medium">{cartToast.name}</span>{' '}
                <span className="text-[#888894]">({cartToast.size})</span>
              </span>
            </div>
            <button
              type="button"
              onClick={handleOpenCart}
              className="px-3 py-1.5 rounded-full bg-white text-black hover:bg-[#e5e5eb] text-[11px] font-semibold uppercase tracking-wider shrink-0 inline-flex items-center gap-1 cursor-pointer"
            >
              <ShoppingBag className="w-3 h-3" />
              <span>Корзина</span>
            </button>
          </div>
        </div>
      )}

      {/* Modals & Drawers */}
      {selectedProduct && (
        <ProductModal
          product={selectedProduct}
          onClose={handleCloseProduct}
          onAddToCart={handleAddToCart}
          isFavorite={favoriteSet.has(selectedProduct.id)}
          likesCount={likesCounts[selectedProduct.id] || 0}
          onToggleFavorite={handleToggleFavorite}
          supportUsername={supportUsername}
          botUsername={botUsername}
          similarProducts={similarProducts}
          onSelectProduct={handleOpenProduct}
        />
      )}

      <CartDrawer
        isOpen={cartOpen}
        onClose={handleCloseCart}
        items={cart}
        promos={promos}
        appliedPromo={appliedPromo}
        onAppliedPromoChange={setAppliedPromo}
        usedPromoCodes={usedPromoCodes}
        hasPromos={hasPromosServer}
        dbConfigured={dbConfigured}
        isBrowserGuest={isBrowserGuest}
        cartNotice={cartNotice}
        onDismissCartNotice={() => setCartNotice('')}
        settings={settings}
        onUpdateQuantity={handleUpdateCartQuantity}
        onChangeSize={handleChangeCartItemSize}
        onRemoveItem={handleRemoveCartItem}
        onProceedToCheckout={handleProceedToCheckout}
      />

      {checkoutMounted && (
        <Suspense fallback={null}>
          <CheckoutModal
            isOpen={checkoutOpen}
            onClose={handleCloseCheckout}
            orderSummary={liveCheckoutSummary}
            supportUsername={supportUsername}
            dbConfigured={dbConfigured}
            isBrowserGuest={isBrowserGuest}
            devRoleOverride={devRoleOverride}
            onOrderSuccess={handleOrderSuccess}
          />
        </Suspense>
      )}
    </div>
  );
}
