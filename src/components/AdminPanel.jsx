import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Plus,
  Pencil,
  Trash2,
  Upload,
  Package,
  FileText,
  ShoppingBag,
  Settings,
  X,
  Check,
  Download,
  ExternalLink,
  RefreshCw,
  Tag,
  Copy,
  Search,
  BarChart3,
  Calculator,
  Image as ImageIcon,
  ArrowUp,
  ArrowDown
} from 'lucide-react';
import AccountingTab from './AccountingTab';
import {
  CATEGORIES,
  ORDER_STATUSES,
  DEFAULT_SIZES,
  DEFAULT_DELIVERY_DAYS,
  getDeliveryMethodLabel,
  getPaymentMethodLabel
} from '../data/products';
import { compressImageFile, formatPrice } from '../utils/store';
import { ROLES, canManageSettings } from '../utils/roles';
import { haptic, openTelegramLink } from '../utils/telegram';
import { matchesProductSearch, matchesTextTokens } from '../utils/search';

const EMPTY_PRODUCT_FORM = {
  id: null,
  name: '',
  brand: '',
  category: 'hoodies',
  availability: 'pre_order',
  deliveryDays: DEFAULT_DELIVERY_DAYS,
  price: '',
  oldPrice: '',
  sizes: ['S', 'M', 'L', 'XL'],
  customSizesInput: '',
  sizeStock: {},
  images: [],
  description: '',
  detailsText: ''
};

export default function AdminPanel({
  role,
  products,
  onSaveProduct,
  onDeleteProduct,
  infoItems,
  onSaveInfoItem,
  onDeleteInfoItem,
  orders,
  onUpdateOrder,
  onDeleteOrder,
  promos,
  onAddPromo,
  onDeletePromo,
  settings,
  onSaveSettings,
  onImportBackup,
  dbConfigured = false,
  dbError = '',
  isRefreshing = false,
  onRefreshCatalog,
  localUnsyncedCount = 0,
  isSyncingLocal = false,
  localSyncNotice = '',
  onDismissLocalSyncNotice,
  onSyncLocalToTurso,
  onOpenProduct,
  productStats = [],
  accountingEntries = [],
  onSaveAccounting,
  onDeleteAccounting
}) {
  const isOwner = canManageSettings(role);
  const [section, setSection] = useState('products');

  // Product editor & catalog search/filter state
  const [editingProduct, setEditingProduct] = useState(null);
  const [productError, setProductError] = useState('');
  const [isSavingProduct, setIsSavingProduct] = useState(false);
  const [isCompressing, setIsCompressing] = useState(false);
  const [productSearchQuery, setProductSearchQuery] = useState('');
  const [productAvailFilter, setProductAvailFilter] = useState('all');
  const [productVisibleCount, setProductVisibleCount] = useState(30);
  const [confirmDeleteKey, setConfirmDeleteKey] = useState(null);
  const deleteCooldownUntilRef = useRef(0);

  useEffect(() => {
    if (!confirmDeleteKey) return undefined;
    const timer = setTimeout(() => setConfirmDeleteKey(null), 3500);
    return () => clearTimeout(timer);
  }, [confirmDeleteKey]);

  const handleRequestDelete = (key, onConfirm) => {
    const now = Date.now();
    if (now < deleteCooldownUntilRef.current) return;

    if (confirmDeleteKey !== key) {
      haptic.light();
      setConfirmDeleteKey(key);
      return;
    }

    deleteCooldownUntilRef.current = now + 500;
    setConfirmDeleteKey(null);
    haptic.medium();
    onConfirm();
  };

  const renderInlineDeleteButton = (key, onConfirm) => {
    const isConfirming = confirmDeleteKey === key;
    return (
      <button
        type="button"
        onClick={() => handleRequestDelete(key, onConfirm)}
        aria-label={isConfirming ? 'Подтвердить удаление' : 'Удалить'}
        className={`h-7 rounded-full flex items-center justify-center cursor-pointer transition-all ${
          isConfirming
            ? 'px-2.5 gap-1 bg-red-500/20 text-red-400 text-[10px] font-semibold'
            : 'w-7 bg-[#1b1b22] hover:bg-[#262630] text-[#888894] hover:text-white'
        }`}
      >
        {isConfirming ? (
          <>
            <Check className="w-3 h-3" />
            <span>Удалить</span>
          </>
        ) : (
          <Trash2 className="w-3 h-3" />
        )}
      </button>
    );
  };

  // Info / Support answer editor state
  const [editingInfo, setEditingInfo] = useState(null);
  const [infoTitle, setInfoTitle] = useState('');
  const [infoContent, setInfoContent] = useState('');
  const [infoError, setInfoError] = useState('');
  const [isSavingInfo, setIsSavingInfo] = useState(false);

  // Promo editor state
  const [editingPromoCode, setEditingPromoCode] = useState(null);
  const [promoCode, setPromoCode] = useState('');
  const [promoPercent, setPromoPercent] = useState('10');
  const [promoMinItems, setPromoMinItems] = useState('');
  const [promoMinSubtotal, setPromoMinSubtotal] = useState('');
  const [promoMaxUses, setPromoMaxUses] = useState('');
  const [promoExpiresAt, setPromoExpiresAt] = useState('');
  const [promoError, setPromoError] = useState('');
  const [isSavingPromo, setIsSavingPromo] = useState(false);
  const [copiedPromoCode, setCopiedPromoCode] = useState('');

  // Settings local form
  const [shipCostInput, setShipCostInput] = useState(String(settings.standardShippingCost ?? 490));
  const [supportUserInput, setSupportUserInput] = useState(settings.supportUsername || 'dybriansik');
  const [settingsSaved, setSettingsSaved] = useState(false);
  const [settingsError, setSettingsError] = useState('');
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [backupNotice, setBackupNotice] = useState('');

  // Custom Banner images manager
  const bannerImages = Array.isArray(settings?.bannerImages) ? settings.bannerImages : [];
  const [bannerUrlInput, setBannerUrlInput] = useState('');
  const [isCompressingBanner, setIsCompressingBanner] = useState(false);
  const [isSavingBanners, setIsSavingBanners] = useState(false);
  const [bannerStatus, setBannerStatus] = useState('');
  const [bannerError, setBannerError] = useState('');
  const [bannerPreviewIndex, setBannerPreviewIndex] = useState(0);

  useEffect(() => {
    setShipCostInput(String(settings.standardShippingCost ?? 490));
    setSupportUserInput(settings.supportUsername || 'dybriansik');
  }, [settings.standardShippingCost, settings.supportUsername]);

  useEffect(() => {
    setBannerPreviewIndex((prev) =>
      bannerImages.length > 0 ? Math.min(prev, bannerImages.length - 1) : 0
    );
  }, [bannerImages.length]);

  // Tracking input cache & order filters
  const [trackingDrafts, setTrackingDrafts] = useState({});
  const [orderStatusFilter, setOrderStatusFilter] = useState('all');
  const [orderSearchQuery, setOrderSearchQuery] = useState('');
  const [copiedTgId, setCopiedTgId] = useState('');
  const [savedTrackingId, setSavedTrackingId] = useState('');

  const openNewProductForm = () => {
    haptic.light();
    setProductError('');
    setEditingProduct({ ...EMPTY_PRODUCT_FORM });
  };

  const openEditProductForm = (p) => {
    haptic.light();
    setProductError('');
    const standardSet = new Set(DEFAULT_SIZES);
    const customSizes = (p.sizes || []).filter((s) => !standardSet.has(s));
    const selectedDefaults = (p.sizes || []).filter((s) => standardSet.has(s));

    setEditingProduct({
      id: p.id,
      name: p.name || '',
      brand: p.brand || '',
      category: p.category || 'hoodies',
      availability: p.availability || 'pre_order',
      deliveryDays: p.deliveryDays || (p.availability === 'in_stock' ? '1–3 дня' : DEFAULT_DELIVERY_DAYS),
      price: String(p.price || ''),
      oldPrice: p.oldPrice ? String(p.oldPrice) : '',
      sizes: selectedDefaults,
      customSizesInput: customSizes.join(', '),
      sizeStock: p.sizeStock && typeof p.sizeStock === 'object' ? { ...p.sizeStock } : {},
      images: p.images || [],
      description: p.description || '',
      detailsText: (p.details || []).join('\n')
    });
  };

  const handleToggleSize = (size) => {
    haptic.select();
    setEditingProduct((prev) => {
      const exists = prev.sizes.includes(size);
      return {
        ...prev,
        sizes: exists ? prev.sizes.filter((s) => s !== size) : [...prev.sizes, size]
      };
    });
  };

  const handleAvailabilityChange = (val) => {
    haptic.select();
    setEditingProduct((prev) => {
      const autoDays = val === 'in_stock' ? '1–3 дня' : DEFAULT_DELIVERY_DAYS;
      const shouldUpdateDays =
        !prev.deliveryDays ||
        prev.deliveryDays === '1–3 дня' ||
        prev.deliveryDays === DEFAULT_DELIVERY_DAYS ||
        prev.deliveryDays === '14–21 день';
      return {
        ...prev,
        availability: val,
        deliveryDays: shouldUpdateDays ? autoDays : prev.deliveryDays
      };
    });
  };

  const handleFileUpload = async (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    setIsCompressing(true);
    const shouldRemoveBg = editingProduct.availability === 'pre_order';
    try {
      const compressed = await Promise.all(
        files.map((f) => compressImageFile(f, 680, 0.7, { removeBackground: shouldRemoveBg }))
      );
      setEditingProduct((prev) => ({
        ...prev,
        images: [...prev.images, ...compressed]
      }));
      haptic.success();
    } catch {
      setProductError('Не удалось обработать фото. Попробуйте другое изображение.');
      haptic.error();
    } finally {
      setIsCompressing(false);
      e.target.value = '';
    }
  };

  const handleRemoveImage = (index) => {
    haptic.light();
    setEditingProduct((prev) => ({
      ...prev,
      images: prev.images.filter((_, idx) => idx !== index)
    }));
  };

  const handleSubmitProduct = async (e) => {
    e.preventDefault();
    setProductError('');

    const cleanName = editingProduct.name.trim();
    const numericPrice = Number(editingProduct.price);
    const numericOldPrice = editingProduct.oldPrice ? Number(editingProduct.oldPrice) : null;

    if (!cleanName) {
      setProductError('Введите название товара.');
      haptic.error();
      return;
    }

    if (!numericPrice || numericPrice <= 0) {
      setProductError('Укажите корректную цену в рублях.');
      haptic.error();
      return;
    }

    const customSizes = editingProduct.customSizesInput
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);

    const combinedSizes = [...new Set([...editingProduct.sizes, ...customSizes])];
    const finalSizes = combinedSizes.length > 0 ? combinedSizes : ['ONE SIZE'];

    const cleanSizeStock = {};
    if (editingProduct.availability === 'in_stock' && editingProduct.sizeStock) {
      for (const sz of finalSizes) {
        const rawVal = editingProduct.sizeStock[sz];
        if (rawVal === '' || rawVal === null || rawVal === undefined) continue;
        const parsed = Number(rawVal);
        if (Number.isFinite(parsed) && parsed >= 0) {
          cleanSizeStock[sz] = Math.min(9999, Math.floor(parsed));
        }
      }
    }

    const detailsList = editingProduct.detailsText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);

    const savedProduct = {
      id: editingProduct.id || `scred-${Date.now()}`,
      name: cleanName,
      brand: editingProduct.brand.trim(),
      category: editingProduct.category,
      availability: editingProduct.availability,
      deliveryDays: editingProduct.deliveryDays.trim(),
      price: numericPrice,
      oldPrice: numericOldPrice && numericOldPrice > numericPrice ? numericOldPrice : null,
      sizes: finalSizes,
      sizeStock: cleanSizeStock,
      images: editingProduct.images,
      description: editingProduct.description.trim(),
      details: detailsList,
      createdAt: editingProduct.createdAt || new Date().toISOString()
    };

    setIsSavingProduct(true);
    const res = await onSaveProduct(savedProduct);
    setIsSavingProduct(false);

    if (res && res.ok === false) {
      setProductError(res.error || 'Не удалось сохранить товар в базу данных.');
      return;
    }

    setEditingProduct(null);
    haptic.success();
  };

  // Info Item handlers
  const handleStartNewInfo = () => {
    haptic.light();
    setInfoError('');
    setEditingInfo({ id: null });
    setInfoTitle('');
    setInfoContent('');
  };

  const handleStartEditInfo = (item) => {
    haptic.light();
    setInfoError('');
    setEditingInfo(item);
    setInfoTitle(item.title);
    setInfoContent(item.content);
  };

  const handleSaveInfoSubmit = async (e) => {
    e.preventDefault();
    if (!infoTitle.trim() || !infoContent.trim() || isSavingInfo) return;
    setInfoError('');
    setIsSavingInfo(true);
    const res = await onSaveInfoItem({
      id: editingInfo?.id || `info-${Date.now()}`,
      title: infoTitle.trim(),
      content: infoContent.trim(),
      updatedAt: new Date().toISOString()
    });
    setIsSavingInfo(false);
    if (res && res.ok === false) {
      setInfoError(res.error || 'Не удалось сохранить запись.');
      haptic.error();
      return;
    }
    haptic.success();
    setEditingInfo(null);
    setInfoTitle('');
    setInfoContent('');
  };

  const resetPromoForm = () => {
    setEditingPromoCode(null);
    setPromoCode('');
    setPromoPercent('10');
    setPromoMinItems('');
    setPromoMinSubtotal('');
    setPromoMaxUses('');
    setPromoExpiresAt('');
    setPromoError('');
  };

  const handleStartEditPromo = (promo) => {
    haptic.light();
    setEditingPromoCode(promo.code);
    setPromoCode(promo.code);
    setPromoPercent(String(promo.discountPercent ?? 10));
    setPromoMinItems(promo.minItems ? String(promo.minItems) : '');
    setPromoMinSubtotal(promo.minSubtotal ? String(promo.minSubtotal) : '');
    setPromoMaxUses(promo.maxUses ? String(promo.maxUses) : '');
    setPromoExpiresAt(promo.expiresAt ? String(promo.expiresAt).slice(0, 10) : '');
    setPromoError('');
  };

  // Promo handler (create & edit)
  const handlePromoSubmit = async (e) => {
    e.preventDefault();
    if (!isOwner) return;
    setPromoError('');

    const cleanCode = (editingPromoCode || promoCode).trim().toUpperCase();
    const pct = Math.min(90, Math.max(1, Math.round(Number(promoPercent) || 10)));
    if (!/^[A-Z0-9_-]{2,32}$/.test(cleanCode)) {
      setPromoError('Код: от 2 до 32 символов (латиница A-Z, цифры, _ или -).');
      haptic.error();
      return;
    }

    const parsedMinItems = promoMinItems.trim() ? Math.round(Number(promoMinItems)) : null;
    if (parsedMinItems !== null && (!Number.isFinite(parsedMinItems) || parsedMinItems < 1 || parsedMinItems > 99)) {
      setPromoError('Минимальное кол-во товаров должно быть от 1 до 99.');
      haptic.error();
      return;
    }

    const parsedMinSubtotal = promoMinSubtotal.trim() ? Math.round(Number(promoMinSubtotal)) : null;
    if (parsedMinSubtotal !== null && (!Number.isFinite(parsedMinSubtotal) || parsedMinSubtotal < 1 || parsedMinSubtotal > 10000000)) {
      setPromoError('Минимальная сумма заказа должна быть больше 0.');
      haptic.error();
      return;
    }

    const parsedMaxUses = promoMaxUses.trim() ? Math.round(Number(promoMaxUses)) : null;
    if (parsedMaxUses !== null && (!Number.isFinite(parsedMaxUses) || parsedMaxUses < 1 || parsedMaxUses > 1000000)) {
      setPromoError('Лимит активаций должен быть от 1 до 1 000 000.');
      haptic.error();
      return;
    }

    const expiresAtIso = promoExpiresAt.trim()
      ? `${promoExpiresAt.trim()}T23:59:59.999Z`
      : null;

    const existingPromo = promos.find((p) => p.code === cleanCode);
    setIsSavingPromo(true);
    const res = await onAddPromo({
      code: cleanCode,
      discountPercent: pct,
      minItems: parsedMinItems,
      minSubtotal: parsedMinSubtotal,
      maxUses: parsedMaxUses,
      usedCount: existingPromo?.usedCount || 0,
      expiresAt: expiresAtIso,
      createdAt: existingPromo?.createdAt || new Date().toISOString()
    });
    setIsSavingPromo(false);

    if (res && res.ok === false) {
      setPromoError(res.error || 'Не удалось сохранить промокод.');
      haptic.error();
      return;
    }

    haptic.success();
    resetPromoForm();
  };

  const handleCopyPromo = async (code) => {
    haptic.light();
    try {
      await navigator.clipboard?.writeText(code);
      setCopiedPromoCode(code);
      setTimeout(() => {
        setCopiedPromoCode((curr) => (curr === code ? '' : curr));
      }, 1500);
    } catch {}
  };

  // Banner management handlers
  const persistBannerImages = async (nextList) => {
    if (!isOwner || isSavingBanners) return false;
    setBannerError('');
    setBannerStatus('');
    setIsSavingBanners(true);
    const res = await onSaveSettings({
      ...settings,
      freeShippingThreshold: Number(settings?.freeShippingThreshold) || 0,
      standardShippingCost: Math.max(0, Number(settings?.standardShippingCost ?? 490) || 0),
      supportUsername:
        (settings?.supportUsername || 'dybriansik').replace(/^@/, '').trim() || 'dybriansik',
      ownerUsername:
        (settings?.ownerUsername || 'dybriansik').replace(/^@/, '').trim() || 'dybriansik',
      chinaDeliveryNote:
        typeof settings?.chinaDeliveryNote === 'string' ? settings.chinaDeliveryNote : '',
      bannerImages: nextList
    });
    setIsSavingBanners(false);
    if (res && res.ok === false) {
      setBannerError(res.error || 'Не удалось сохранить баннеры.');
      haptic.error();
      return false;
    }
    haptic.success();
    setBannerStatus('Баннеры сохранены ✓');
    setTimeout(() => setBannerStatus(''), 2000);
    return true;
  };

  const handleBannerFileUpload = async (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    const remaining = Math.max(0, 8 - bannerImages.length);
    if (remaining <= 0) {
      setBannerError('Максимум 8 картинок в баннере. Удалите лишнюю, чтобы добавить новую.');
      haptic.error();
      e.target.value = '';
      return;
    }

    const picked = files.slice(0, remaining);
    setBannerError('');
    setIsCompressingBanner(true);
    try {
      const compressed = await Promise.all(
        picked.map((f) => compressImageFile(f, 1200, 0.76, { removeBackground: false }))
      );
      const nextList = [...bannerImages, ...compressed].slice(0, 8);
      setBannerPreviewIndex(nextList.length - 1);
      await persistBannerImages(nextList);
    } catch {
      setBannerError('Не удалось обработать картинку. Попробуйте другой файл.');
      haptic.error();
    } finally {
      setIsCompressingBanner(false);
      e.target.value = '';
    }
  };

  const handleAddBannerUrl = async (e) => {
    e.preventDefault();
    const clean = bannerUrlInput.trim();
    if (!clean) return;
    if (bannerImages.length >= 8) {
      setBannerError('Максимум 8 картинок в баннере.');
      haptic.error();
      return;
    }
    if (!/^https?:\/\/\S+/i.test(clean) && !clean.startsWith('/')) {
      setBannerError('Введите корректную ссылку, начинающуюся с https://');
      haptic.error();
      return;
    }
    const nextList = [...bannerImages, clean];
    setBannerPreviewIndex(nextList.length - 1);
    const ok = await persistBannerImages(nextList);
    if (ok) {
      setBannerUrlInput('');
    }
  };

  const handleMoveBanner = async (index, delta) => {
    const target = index + delta;
    if (target < 0 || target >= bannerImages.length || isSavingBanners) return;
    haptic.light();
    const nextList = [...bannerImages];
    const [moved] = nextList.splice(index, 1);
    nextList.splice(target, 0, moved);
    setBannerPreviewIndex(target);
    await persistBannerImages(nextList);
  };

  const handleDeleteBanner = async (index) => {
    if (isSavingBanners) return;
    const nextList = bannerImages.filter((_, idx) => idx !== index);
    setBannerPreviewIndex((prev) =>
      nextList.length > 0 ? Math.min(prev, nextList.length - 1) : 0
    );
    await persistBannerImages(nextList);
  };

  // Settings handler
  const handleSettingsSubmit = async (e) => {
    e.preventDefault();
    if (isSavingSettings) return;
    setSettingsError('');
    setSettingsSaved(false);
    setIsSavingSettings(true);
    const res = await onSaveSettings({
      ...settings,
      freeShippingThreshold: 0,
      standardShippingCost: Math.max(0, Number(shipCostInput) || 0),
      supportUsername: supportUserInput.replace(/^@/, '').trim() || 'dybriansik',
      bannerImages
    });
    setIsSavingSettings(false);
    if (res && res.ok === false) {
      setSettingsError(res.error || 'Не удалось сохранить настройки.');
      haptic.error();
      return;
    }
    haptic.success();
    setSettingsSaved(true);
    setTimeout(() => setSettingsSaved(false), 1800);
  };

  const handleExportBackup = () => {
    haptic.medium();
    const data = { products, infoItems, orders, promos, settings, exportedAt: new Date().toISOString() };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `scredtres-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBackupNotice('');
    const reader = new FileReader();
    reader.onload = async (ev) => {
      try {
        const parsed = JSON.parse(ev.target.result);
        const res = await onImportBackup(parsed);
        if (res && res.ok === false) {
          setBackupNotice(`Ошибка: ${res.error || 'Не удалось импортировать резервную копию.'}`);
          haptic.error();
          return;
        }
        setBackupNotice('Резервная копия успешно загружена.');
        haptic.success();
      } catch {
        setBackupNotice('Ошибка: некорректный JSON-файл.');
        haptic.error();
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const tabs = [
    { id: 'products', label: `Товары (${products.length})`, icon: Package },
    ...(isOwner ? [{ id: 'banners', label: `Баннеры (${bannerImages.length})`, icon: ImageIcon }] : []),
    { id: 'info', label: `Инфо (${infoItems.length})`, icon: FileText },
    { id: 'orders', label: `Заказы (${orders.length})`, icon: ShoppingBag },
    { id: 'promos', label: `Промокоды (${promos.length})`, icon: Tag },
    { id: 'analytics', label: 'Аналитика', icon: BarChart3 },
    { id: 'accounting', label: `Учёт (${accountingEntries.length})`, icon: Calculator },
    ...(isOwner ? [{ id: 'settings', label: 'Настройки', icon: Settings }] : [])
  ];

  const analyticsSummary = useMemo(() => {
    const activeOrders = orders.filter((o) => o.status !== 'cancelled');
    const revenue = activeOrders.reduce((sum, o) => sum + Number(o.pricing?.total || 0), 0);
    const avgCheck = activeOrders.length > 0 ? Math.round(revenue / activeOrders.length) : 0;
    const inStockCount = products.filter((p) => p.availability === 'in_stock').length;

    const orderedQtyById = new Map();
    for (const ord of activeOrders) {
      for (const it of ord.items || []) {
        if (!it?.id) continue;
        orderedQtyById.set(it.id, (orderedQtyById.get(it.id) || 0) + (Number(it.quantity) || 1));
      }
    }

    const productById = new Map(products.map((p) => [p.id, p]));
    const statsById = new Map();
    for (const s of productStats || []) {
      if (s?.productId) statsById.set(s.productId, s);
    }
    for (const [pid, qty] of orderedQtyById.entries()) {
      if (!statsById.has(pid)) {
        statsById.set(pid, { productId: pid, views: 0, cartAdds: 0, favAdds: 0 });
      }
    }

    const topProducts = Array.from(statsById.values())
      .map((s) => {
        const prod = productById.get(s.productId) || null;
        const ordersQty = orderedQtyById.get(s.productId) || 0;
        const score = (Number(s.views) || 0) + (Number(s.cartAdds) || 0) * 5 + (Number(s.favAdds) || 0) * 3 + ordersQty * 10;
        return {
          ...s,
          ordersQty,
          score,
          product: prod
        };
      })
      .filter((row) => row.product && row.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 15);

    return {
      totalOrders: orders.length,
      activeOrdersCount: activeOrders.length,
      revenue,
      avgCheck,
      inStockCount,
      preOrderCount: Math.max(0, products.length - inStockCount),
      topProducts
    };
  }, [orders, products, productStats]);

  const filteredAdminProducts = useMemo(() => {
    const q = productSearchQuery.trim();
    return products.filter((p) => {
      if (productAvailFilter !== 'all' && p.availability !== productAvailFilter) return false;
      if (!q) return true;
      return matchesProductSearch(p, q);
    });
  }, [products, productSearchQuery, productAvailFilter]);

  useEffect(() => {
    setProductVisibleCount(30);
  }, [productSearchQuery, productAvailFilter]);

  return (
    <div className="max-w-4xl mx-auto px-3.5 sm:px-4 py-5 space-y-5 animate-fade-up">
      
      {/* Top Role Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.06] pb-4">
        <div>
          <h2 className="text-lg sm:text-xl font-black font-cinzel text-white uppercase tracking-wider">
            {isOwner ? 'Панель владельца' : 'Панель поддержки'}
          </h2>
          <p className="text-xs text-[#7c7c86] mt-0.5">
            {isOwner
              ? 'Полный доступ · @dybriansik'
              : 'Управление каталогом, заказами, инфо и просмотр промокодов'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {typeof onRefreshCatalog === 'function' && (
            <button
              type="button"
              onClick={() => {
                haptic.light();
                onRefreshCatalog();
              }}
              disabled={isRefreshing}
              title="Обновить данные с сервера"
              className="px-3 py-1.5 rounded-full bg-[#18181d] hover:bg-[#23232b] text-[10.5px] text-[#b8b8c2] hover:text-white inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3 h-3 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span>Обновить</span>
            </button>
          )}
          <span
            className={`px-3 py-1.5 rounded-full text-[10.5px] ${
              dbError
                ? 'bg-red-500/20 text-red-300'
                : 'bg-[#18181d] text-[#b4b4be]'
            }`}
          >
            {dbError
              ? 'Ошибка Turso'
              : dbConfigured
              ? 'Turso: подключена'
              : 'Локально'}
          </span>
          <span className="px-3 py-1.5 rounded-full bg-white text-black text-[10.5px] font-bold tracking-wide">
            {role === ROLES.ADMIN ? 'ADMIN' : 'SUPPORT'}
          </span>
        </div>
      </div>

      {dbConfigured &&
        (localUnsyncedCount > 0 || localSyncNotice) &&
        typeof onSyncLocalToTurso === 'function' && (
          <div className="p-3.5 bg-[#121215] rounded-2xl flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="space-y-1 min-w-0 flex-1">
              {localUnsyncedCount > 0 && (
                <p className="text-[#cccccc]">
                  На этом устройстве сохранены локальные товары ({localUnsyncedCount} шт.) до включения БД.
                </p>
              )}
              {localSyncNotice && (
                <p
                  className={
                    localSyncNotice.startsWith('Ошибка')
                      ? 'text-white font-medium'
                      : 'text-[#aaaaaa]'
                  }
                >
                  {localSyncNotice}
                </p>
              )}
            </div>
            {localUnsyncedCount > 0 ? (
              <button
                type="button"
                disabled={isSyncingLocal}
                onClick={() => {
                  haptic.medium();
                  onSyncLocalToTurso();
                }}
                className="px-4 py-2 rounded-full bg-white text-black font-semibold hover:bg-[#dddddd] cursor-pointer disabled:opacity-60 inline-flex items-center gap-1.5 shrink-0"
              >
                {isSyncingLocal && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                <span>{isSyncingLocal ? 'Перенос...' : 'Перенести в Turso'}</span>
              </button>
            ) : (
              typeof onDismissLocalSyncNotice === 'function' && (
                <button
                  type="button"
                  onClick={() => {
                    haptic.light();
                    onDismissLocalSyncNotice();
                  }}
                  className="p-1.5 rounded-full text-[#888888] hover:text-white cursor-pointer shrink-0"
                  aria-label="Закрыть уведомление"
                >
                  <X className="w-4 h-4" />
                </button>
              )
            )}
          </div>
        )}

      {/* Section Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = section === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => {
                haptic.select();
                setSection(tab.id);
                if (
                  (tab.id === 'orders' || tab.id === 'analytics' || tab.id === 'accounting') &&
                  typeof onRefreshCatalog === 'function'
                ) {
                  onRefreshCatalog();
                }
              }}
              className={`px-3.5 py-1.5 rounded-full text-[11px] flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer ${
                active
                  ? 'bg-white text-black font-semibold'
                  : 'bg-[#16161b] hover:bg-[#222229] text-[#9c9ca6] hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* ==================== SECTION: BANNERS (OWNER ONLY) ==================== */}
      {section === 'banners' && isOwner && (
        <div className="space-y-4 text-xs animate-fade-up">
          <div className="p-4 bg-[#121215] rounded-2xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-white">
                  Баннер на главной ({bannerImages.length}/8)
                </h3>
                <p className="text-[11px] text-[#7c7c86] mt-0.5">
                  Картинки растягиваются по ширине блока (рекомендуемый формат ~16:9). Если загрузить несколько — на главной появится слайдер.
                </p>
              </div>
              {bannerStatus && (
                <span className="px-3 py-1 rounded-full bg-white text-black text-[11px] font-semibold">
                  {bannerStatus}
                </span>
              )}
            </div>

            {/* Live Banner Preview */}
            <div className="space-y-2">
              <div className="text-[10.5px] uppercase tracking-wider text-[#7c7c86]">
                Предпросмотр как в каталоге
              </div>
              <div className="relative w-full h-[168px] sm:h-[220px] rounded-[22px] overflow-hidden bg-[#1a1a20]">
                {bannerImages.length > 0 && bannerImages[bannerPreviewIndex] ? (
                  <>
                    <img
                      src={bannerImages[bannerPreviewIndex]}
                      alt={`Предпросмотр баннера ${bannerPreviewIndex + 1}`}
                      className="w-full h-full object-cover object-center block"
                    />
                    {bannerImages.length > 1 && (
                      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-1.5 z-10">
                        {bannerImages.map((_, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => setBannerPreviewIndex(idx)}
                            aria-label={`Показать слайд ${idx + 1}`}
                            className={`h-[3px] rounded-full transition-all cursor-pointer ${
                              idx === bannerPreviewIndex ? 'w-6 bg-white' : 'w-3.5 bg-white/35'
                            }`}
                          />
                        ))}
                      </div>
                    )}
                  </>
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center text-[#666670] gap-1.5">
                    <ImageIcon className="w-6 h-6" />
                    <span className="text-[11px]">Баннеры ещё не загружены</span>
                  </div>
                )}
              </div>
            </div>

            {bannerError && (
              <div className="p-3 rounded-xl bg-red-500/15 text-red-300 text-[11px]">
                {bannerError}
              </div>
            )}

            {/* Upload & URL Controls */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <label className="px-4 py-2.5 rounded-full bg-white text-black hover:bg-[#e5e5eb] text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors">
                  <Upload className="w-3.5 h-3.5" />
                  <span>
                    {isCompressingBanner
                      ? 'Сжатие...'
                      : isSavingBanners
                      ? 'Сохранение...'
                      : 'Загрузить картинку'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    disabled={isCompressingBanner || isSavingBanners || bannerImages.length >= 8}
                    onChange={handleBannerFileUpload}
                    className="hidden"
                  />
                </label>
              </div>

              <form onSubmit={handleAddBannerUrl} className="flex items-center gap-2">
                <input
                  type="url"
                  value={bannerUrlInput}
                  onChange={(e) => {
                    setBannerUrlInput(e.target.value);
                    if (bannerError) setBannerError('');
                  }}
                  placeholder="Или вставьте ссылку https://..."
                  className="flex-1 min-w-0 bg-[#18181e] focus:bg-[#202028] text-white text-xs px-3.5 py-2.5 rounded-full outline-none placeholder-[#5e5e68]"
                />
                <button
                  type="submit"
                  disabled={isSavingBanners || bannerImages.length >= 8 || !bannerUrlInput.trim()}
                  className="px-4 py-2.5 rounded-full bg-[#1e1e26] hover:bg-[#2a2a35] text-white text-xs font-medium cursor-pointer disabled:opacity-45 shrink-0 transition-colors"
                >
                  Добавить
                </button>
              </form>
            </div>

            {/* Uploaded Banner Slides List */}
            {bannerImages.length > 0 && (
              <div className="space-y-2 pt-1">
                {bannerImages.map((src, idx) => (
                  <div
                    key={`${idx}-${src.slice(0, 24)}`}
                    onClick={() => setBannerPreviewIndex(idx)}
                    className={`p-2.5 rounded-2xl bg-[#18181e] flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                      bannerPreviewIndex === idx ? 'ring-1 ring-white/40' : 'hover:bg-[#1e1e26]'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-24 h-12 rounded-xl overflow-hidden bg-[#121215] shrink-0">
                        <img
                          src={src}
                          alt={`Баннер ${idx + 1}`}
                          className="w-full h-full object-cover object-center"
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-white">
                          Слайд #{idx + 1}
                        </div>
                        <div className="text-[10.5px] text-[#7c7c86] truncate">
                          {src.startsWith('data:') ? 'Загруженное изображение' : src}
                        </div>
                      </div>
                    </div>

                    <div
                      className="flex items-center gap-1 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        disabled={idx === 0 || isSavingBanners}
                        onClick={() => handleMoveBanner(idx, -1)}
                        aria-label="Переместить выше"
                        className="w-7 h-7 rounded-full bg-[#22222b] hover:bg-[#2d2d38] text-[#b4b4c0] hover:text-white disabled:opacity-30 flex items-center justify-center cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === bannerImages.length - 1 || isSavingBanners}
                        onClick={() => handleMoveBanner(idx, 1)}
                        aria-label="Переместить ниже"
                        className="w-7 h-7 rounded-full bg-[#22222b] hover:bg-[#2d2d38] text-[#b4b4c0] hover:text-white disabled:opacity-30 flex items-center justify-center cursor-pointer"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      {renderInlineDeleteButton(`banner:${idx}`, () => handleDeleteBanner(idx))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== SECTION: PRODUCTS ==================== */}
      {section === 'products' && (
        <div className="space-y-3.5">
          {!editingProduct ? (
            <>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-[#888888]">
                  {productSearchQuery || productAvailFilter !== 'all'
                    ? `Найдено: ${filteredAdminProducts.length} из ${products.length}`
                    : `Позиции каталога (${products.length})`}
                </span>
                <button
                  onClick={openNewProductForm}
                  className="px-3.5 py-2 rounded-full bg-white text-black hover:bg-[#dddddd] text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Добавить товар</span>
                </button>
              </div>

              {products.length > 0 && (
                <div className="space-y-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#666666] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={productSearchQuery}
                      onChange={(e) => setProductSearchQuery(e.target.value)}
                      placeholder="Поиск по названию, бренду, категории..."
                      className="w-full bg-[#15151a] focus:bg-[#1b1b22] text-white text-xs pl-9 pr-9 py-2.5 rounded-full outline-none placeholder-[#5e5e68]"
                    />
                    {productSearchQuery && (
                      <button
                        type="button"
                        onClick={() => setProductSearchQuery('')}
                        aria-label="Очистить поиск товаров"
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-[#666670] hover:text-white cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                    {[
                      { id: 'all', label: `Все (${products.length})` },
                      {
                        id: 'in_stock',
                        label: `В наличии (${products.filter((p) => p.availability === 'in_stock').length})`
                      },
                      {
                        id: 'pre_order',
                        label: `Под заказ (${products.filter((p) => p.availability !== 'in_stock').length})`
                      }
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          haptic.select();
                          setProductAvailFilter(opt.id);
                        }}
                        className={`px-3.5 py-1.5 rounded-full text-[11px] shrink-0 transition-colors cursor-pointer ${
                          productAvailFilter === opt.id
                            ? 'bg-white text-black font-semibold'
                            : 'bg-[#18181d] hover:bg-[#22222a] text-[#9c9ca6] hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {products.length === 0 ? (
                <div className="p-10 text-center rounded-2xl bg-[#121215] space-y-3">
                  <Package className="w-8 h-8 text-[#4e4e58] mx-auto" />
                  <p className="text-xs text-[#7c7c86]">
                    В каталоге пока нет ни одного товара. Нажмите «Добавить товар», чтобы выставить первую позицию.
                  </p>
                </div>
              ) : filteredAdminProducts.length === 0 ? (
                <div className="p-8 text-center rounded-2xl bg-[#121215] space-y-3">
                  <p className="text-xs text-[#7c7c86]">
                    По вашему запросу товары не найдены.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setProductSearchQuery('');
                      setProductAvailFilter('all');
                    }}
                    className="px-4 py-1.5 rounded-full bg-[#1c1c23] hover:bg-[#25252e] text-[11px] text-white cursor-pointer"
                  >
                    Сбросить фильтры
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  {filteredAdminProducts.slice(0, productVisibleCount).map((p) => {
                    const isPre = p.availability === 'pre_order';
                    return (
                      <div
                        key={p.id}
                        className="p-3 bg-[#121215] rounded-2xl flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-12 h-12 rounded-xl bg-[#1a1a20] overflow-hidden shrink-0 flex items-center justify-center">
                            {p.images?.[0] ? (
                              <img src={p.images[0]} alt="" loading="lazy" decoding="async" className="w-full h-full object-cover object-center" />
                            ) : (
                              <Package className="w-4 h-4 text-[#4e4e58]" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-white truncate">
                              {p.name}
                            </div>
                            <div className="text-[11px] text-[#7c7c86] flex flex-wrap items-center gap-1.5 mt-0.5">
                              <span className="text-white font-semibold">{formatPrice(p.price)}</span>
                              <span>·</span>
                              <span>{isPre ? 'Под заказ' : 'В наличии'}</span>
                              {p.brand && (
                                <>
                                  <span>·</span>
                                  <span className="text-[#9e9ea8] truncate">{p.brand}</span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            onClick={() => openEditProductForm(p)}
                            aria-label="Редактировать"
                            className="w-8 h-8 rounded-full bg-[#1c1c23] hover:bg-[#25252e] flex items-center justify-center text-[#b0b0ba] hover:text-white cursor-pointer transition-colors"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRequestDelete(`product:${p.id}`, () => onDeleteProduct(p.id))}
                            aria-label={confirmDeleteKey === `product:${p.id}` ? 'Подтвердить удаление' : 'Удалить'}
                            className={`h-8 rounded-full flex items-center justify-center cursor-pointer transition-all ${
                              confirmDeleteKey === `product:${p.id}`
                                ? 'px-2.5 gap-1 bg-red-500/20 text-red-400 text-[11px] font-semibold'
                                : 'w-8 bg-[#1c1c23] hover:bg-[#25252e] text-[#b0b0ba] hover:text-white'
                            }`}
                          >
                            {confirmDeleteKey === `product:${p.id}` ? (
                              <>
                                <Check className="w-3 h-3" />
                                <span>Удалить</span>
                              </>
                            ) : (
                              <Trash2 className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })}

                  {productVisibleCount < filteredAdminProducts.length && (
                    <div className="pt-2 flex justify-center">
                      <button
                        type="button"
                        onClick={() => setProductVisibleCount((prev) => prev + 30)}
                        className="px-5 py-2 rounded-full bg-[#18181d] hover:bg-[#23232b] text-xs text-[#d4d4dc] hover:text-white transition-colors cursor-pointer"
                      >
                        Показать ещё ({filteredAdminProducts.length - productVisibleCount})
                      </button>
                    </div>
                  )}
                </div>
              )}
            </>
          ) : (
            /* Product Add/Edit Form */
            <form onSubmit={handleSubmitProduct} className="p-4 sm:p-5 bg-[#121215] rounded-2xl space-y-4 text-xs">
              <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
                <h3 className="text-sm font-semibold text-white">
                  {editingProduct.id ? 'Редактировать товар' : 'Новый товар'}
                </h3>
                <button
                  type="button"
                  onClick={() => setEditingProduct(null)}
                  className="w-8 h-8 rounded-full bg-[#1c1c23] hover:bg-[#25252e] flex items-center justify-center text-[#9999a4] hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {productError && (
                <div className="p-3 rounded-xl border border-white bg-[#141414] text-white">
                  {productError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-[#777777] mb-1">Название товара *</label>
                  <input
                    type="text"
                    required
                    value={editingProduct.name}
                    onChange={(e) => setEditingProduct({ ...editingProduct, name: e.target.value })}
                    placeholder="Напр. Balenciaga Track Black"
                    className="w-full bg-black border border-[#222222] focus:border-white text-white px-3.5 py-2.5 rounded-xl outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] text-[#777777] mb-1">Бренд (опционально)</label>
                  <input
                    type="text"
                    value={editingProduct.brand}
                    onChange={(e) => setEditingProduct({ ...editingProduct, brand: e.target.value })}
                    placeholder="Напр. Rick Owens"
                    className="w-full bg-black border border-[#222222] focus:border-white text-white px-3.5 py-2.5 rounded-xl outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-[#777777] mb-1">Категория</label>
                  <select
                    value={editingProduct.category}
                    onChange={(e) => setEditingProduct({ ...editingProduct, category: e.target.value })}
                    className="w-full bg-black border border-[#222222] focus:border-white text-white px-3.5 py-2.5 rounded-xl outline-none"
                  >
                    {CATEGORIES.filter((c) => c.id !== 'all').map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] text-[#777777] mb-1">Срок доставки</label>
                  <input
                    type="text"
                    value={editingProduct.deliveryDays}
                    onChange={(e) => setEditingProduct({ ...editingProduct, deliveryDays: e.target.value })}
                    placeholder="Напр. 7-15 дней"
                    className="w-full bg-black border border-[#222222] focus:border-white text-white px-3.5 py-2.5 rounded-xl outline-none"
                  />
                </div>
              </div>

              {/* Availability Status */}
              <div className="space-y-1.5">
                <label className="block text-[11px] text-[#777777]">Наличие</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleAvailabilityChange('in_stock')}
                    className={`py-2.5 rounded-full text-xs font-medium cursor-pointer transition-colors ${
                      editingProduct.availability === 'in_stock'
                        ? 'bg-white text-black font-semibold'
                        : 'bg-[#1a1a21] hover:bg-[#23232b] text-[#9898a2]'
                    }`}
                  >
                    В наличии
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAvailabilityChange('pre_order')}
                    className={`py-2.5 rounded-full text-xs font-medium cursor-pointer transition-colors ${
                      editingProduct.availability === 'pre_order'
                        ? 'bg-white text-black font-semibold'
                        : 'bg-[#1a1a21] hover:bg-[#23232b] text-[#9898a2]'
                    }`}
                  >
                    Под заказ (из Китая)
                  </button>
                </div>
              </div>

              {/* Pricing */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-[#777777] mb-1">Цена (₽) *</label>
                  <input
                    type="number"
                    required
                    min="1"
                    value={editingProduct.price}
                    onChange={(e) => setEditingProduct({ ...editingProduct, price: e.target.value })}
                    placeholder="12500"
                    className="w-full bg-black border border-[#222222] focus:border-white text-white px-3.5 py-2.5 rounded-xl outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#777777] mb-1">Старая цена (₽)</label>
                  <input
                    type="number"
                    min="0"
                    value={editingProduct.oldPrice}
                    onChange={(e) => setEditingProduct({ ...editingProduct, oldPrice: e.target.value })}
                    placeholder="15000"
                    className="w-full bg-black border border-[#222222] focus:border-white text-white px-3.5 py-2.5 rounded-xl outline-none"
                  />
                </div>
              </div>

              {/* Sizes */}
              <div className="space-y-2">
                <label className="block text-[11px] text-[#7c7c86]">Размеры</label>
                <div className="flex flex-wrap gap-1.5">
                  {DEFAULT_SIZES.map((sz) => {
                    const active = editingProduct.sizes.includes(sz);
                    return (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => handleToggleSize(sz)}
                        className={`px-3.5 py-1.5 rounded-full text-xs cursor-pointer transition-colors ${
                          active
                            ? 'bg-white text-black font-semibold'
                            : 'bg-[#1a1a21] hover:bg-[#23232b] text-[#9898a2]'
                        }`}
                      >
                        {sz}
                      </button>
                    );
                  })}
                </div>
                <input
                  type="text"
                  value={editingProduct.customSizesInput}
                  onChange={(e) =>
                    setEditingProduct({ ...editingProduct, customSizesInput: e.target.value })
                  }
                  placeholder="Свои размеры через запятую (напр. 40, 41, 42, 43)"
                  className="w-full bg-black border border-[#222222] focus:border-white text-white px-3.5 py-2 rounded-xl outline-none mt-1"
                />
                {editingProduct.availability === 'in_stock' && (() => {
                  const customList = editingProduct.customSizesInput
                    .split(',')
                    .map((s) => s.trim().toUpperCase())
                    .filter(Boolean);
                  const activeSizes = [...new Set([...editingProduct.sizes, ...customList])];
                  const sizesForStock = activeSizes.length > 0 ? activeSizes : ['ONE SIZE'];
                  return (
                    <div className="pt-2 space-y-1.5">
                      <span className="block text-[11px] text-[#777777]">
                        Остаток по размерам (пусто = без лимита, 0 = закончился)
                      </span>
                      <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                        {sizesForStock.map((sz) => (
                          <label
                            key={sz}
                            className="flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-xl bg-black border border-[#222222] text-xs"
                          >
                            <span className="text-[#aaaaaa] font-medium truncate">{sz}</span>
                            <input
                              type="number"
                              min="0"
                              max="9999"
                              placeholder="∞"
                              value={editingProduct.sizeStock?.[sz] ?? ''}
                              onChange={(e) => {
                                const val = e.target.value;
                                setEditingProduct((prev) => ({
                                  ...prev,
                                  sizeStock: {
                                    ...(prev.sizeStock || {}),
                                    [sz]: val === '' ? '' : Math.max(0, Math.floor(Number(val) || 0))
                                  }
                                }));
                              }}
                              className="w-12 bg-transparent text-right text-white outline-none placeholder-[#444444]"
                            />
                          </label>
                        ))}
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* Images */}
              <div className="space-y-2">
                <label className="block text-[11px] text-[#7c7c86]">Фотографии</label>
                <div className="flex flex-wrap gap-2">
                  <label className="px-4 py-2.5 rounded-full bg-[#1c1c23] hover:bg-[#25252e] text-white text-xs flex items-center gap-2 cursor-pointer transition-colors">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{isCompressing ? 'Сжатие...' : 'Загрузить с устройства'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      onChange={handleFileUpload}
                      className="hidden"
                    />
                  </label>
                </div>
                <p className="text-[10px] text-[#666666]">
                  {editingProduct.availability === 'pre_order'
                    ? 'Для «Под заказ» однотонный фон удаляется автоматически при загрузке.'
                    : 'Для «В наличии» фото загружаются с исходным фоном без изменений.'}
                </p>

                {editingProduct.images.length > 0 && (
                  <div className="flex gap-2 overflow-x-auto py-1">
                    {editingProduct.images.map((src, idx) => (
                      <div key={idx} className="relative w-16 h-16 rounded-xl bg-[#111114] overflow-hidden border border-[#2a2a2a] shrink-0">
                        <img src={src} alt="" decoding="async" className="w-full h-full object-cover object-center" />
                        <button
                          type="button"
                          onClick={() => handleRemoveImage(idx)}
                          className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/80 text-white flex items-center justify-center text-[10px] cursor-pointer"
                        >
                          ✕
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Description & Details */}
              <div className="space-y-3">
                <div>
                  <label className="block text-[11px] text-[#777777] mb-1">Описание</label>
                  <textarea
                    rows={3}
                    value={editingProduct.description}
                    onChange={(e) => setEditingProduct({ ...editingProduct, description: e.target.value })}
                    placeholder="Информация о вещи, легит-чеке, материалах..."
                    className="w-full bg-black border border-[#222222] focus:border-white text-white px-3.5 py-2.5 rounded-xl outline-none resize-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#777777] mb-1">
                    Особенности (каждый пункт с новой строки)
                  </label>
                  <textarea
                    rows={3}
                    value={editingProduct.detailsText}
                    onChange={(e) => setEditingProduct({ ...editingProduct, detailsText: e.target.value })}
                    placeholder={"Плотный хлопок\nДоставка 7-15 дней"}
                    className="w-full bg-black border border-[#222222] focus:border-white text-white px-3.5 py-2.5 rounded-xl outline-none resize-none"
                  />
                </div>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingProduct(null)}
                  className="px-5 py-3 rounded-full bg-[#1c1c23] hover:bg-[#25252e] text-[#c4c4ce] hover:text-white text-xs cursor-pointer"
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  disabled={isSavingProduct}
                  className="flex-1 py-3 rounded-full bg-white text-black hover:bg-[#e5e5eb] text-xs font-semibold uppercase tracking-wider cursor-pointer disabled:opacity-50"
                >
                  {isSavingProduct ? 'Сохранение...' : 'Сохранить товар'}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* ==================== SECTION: INFO / SUPPORT ANSWERS ==================== */}
      {section === 'info' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs text-[#888888]">
              Инфо-блоки для клиентов ({infoItems.length})
            </span>
            {!editingInfo && (
              <button
                onClick={handleStartNewInfo}
                className="px-4 py-2.5 rounded-full bg-white text-black hover:bg-[#dddddd] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Добавить запись</span>
              </button>
            )}
          </div>

          {editingInfo && (
            <form onSubmit={handleSaveInfoSubmit} className="p-4 bg-[#080808] border border-[#1f1f1f] rounded-2xl space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-white">
                  {editingInfo.id ? 'Редактировать запись' : 'Новая запись'}
                </span>
                <button
                  type="button"
                  onClick={() => setEditingInfo(null)}
                  className="text-[#777777] hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <input
                type="text"
                required
                value={infoTitle}
                onChange={(e) => setInfoTitle(e.target.value)}
                placeholder="Заголовок (напр. Условия заказа / Доставка)"
                className="w-full bg-black border border-[#222222] focus:border-white text-white px-3.5 py-2.5 rounded-xl outline-none"
              />

              <textarea
                rows={4}
                required
                value={infoContent}
                onChange={(e) => setInfoContent(e.target.value)}
                placeholder="Подробный текст ответа или условия работы..."
                className="w-full bg-black border border-[#222222] focus:border-white text-white px-3.5 py-2.5 rounded-xl outline-none resize-none"
              />

              {infoError && (
                <div className="p-2.5 rounded-xl border border-red-500/40 bg-red-500/10 text-red-300 text-[11px]">
                  {infoError}
                </div>
              )}

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setEditingInfo(null)}
                  className="px-4 py-2.5 rounded-full bg-[#1c1c23] hover:bg-[#25252e] text-[#b4b4c0] cursor-pointer"
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  disabled={isSavingInfo}
                  className="flex-1 py-2.5 rounded-full bg-white text-black font-semibold uppercase tracking-wider cursor-pointer disabled:opacity-50"
                >
                  {isSavingInfo ? 'Сохранение...' : 'Сохранить'}
                </button>
              </div>
            </form>
          )}

          {infoItems.length === 0 ? (
            <div className="p-8 text-center bg-[#121215] rounded-2xl text-xs text-[#7c7c86]">
              Список пуст. Поддержка приложения и владелец (@dybriansik) могут добавлять сюда актуальную информацию о заказах, сроках и доставке.
            </div>
          ) : (
            <div className="space-y-2.5">
              {infoItems.map((item) => (
                <div key={item.id} className="p-4 bg-[#121215] rounded-2xl space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <h4 className="text-xs font-semibold text-white">{item.title}</h4>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        onClick={() => handleStartEditInfo(item)}
                        className="w-7 h-7 rounded-full bg-[#1c1c23] hover:bg-[#25252e] flex items-center justify-center text-[#b0b0ba] hover:text-white cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRequestDelete(`info:${item.id}`, () => onDeleteInfoItem(item.id))}
                        aria-label={confirmDeleteKey === `info:${item.id}` ? 'Подтвердить удаление' : 'Удалить'}
                        className={`h-7 rounded-full flex items-center justify-center cursor-pointer transition-all ${
                          confirmDeleteKey === `info:${item.id}`
                            ? 'px-2.5 gap-1 bg-red-500/20 text-red-400 text-[10px] font-semibold'
                            : 'w-7 bg-[#1c1c23] hover:bg-[#25252e] text-[#b0b0ba] hover:text-white'
                        }`}
                      >
                        {confirmDeleteKey === `info:${item.id}` ? (
                          <>
                            <Check className="w-3 h-3" />
                            <span>Удалить</span>
                          </>
                        ) : (
                          <Trash2 className="w-3 h-3" />
                        )}
                      </button>
                    </div>
                  </div>
                  <p className="text-xs text-[#888888] leading-relaxed whitespace-pre-line">
                    {item.content}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ==================== SECTION: ORDERS ==================== */}
      {section === 'orders' && (() => {
        const query = orderSearchQuery.trim().toLowerCase();
        const statusCounts = orders.reduce((acc, o) => {
          const st = o.status || 'new';
          acc[st] = (acc[st] || 0) + 1;
          return acc;
        }, {});

        const filteredOrders = orders.filter((order) => {
          const st = order.status || 'new';
          if (orderStatusFilter !== 'all' && st !== orderStatusFilter) return false;
          if (!query) return true;
          const itemsHay = (order.items || []).map((it) => it.name || '').join(' ');
          const hay = [
            order.orderId,
            order.customer?.fullName,
            order.customer?.phone,
            order.customer?.telegramUsername,
            order.customer?.telegramId,
            order.delivery?.city,
            order.delivery?.address,
            order.trackingNumber,
            order.comment,
            itemsHay
          ]
            .filter(Boolean)
            .join(' ');
          return matchesTextTokens(hay, query);
        });

        const handleCopyTgId = async (tgId) => {
          haptic.light();
          const str = String(tgId);
          try {
            await navigator.clipboard?.writeText(str);
            setCopiedTgId(str);
            setTimeout(() => {
              setCopiedTgId((curr) => (curr === str ? '' : curr));
            }, 1500);
          } catch {}
        };

        return (
          <div className="space-y-3">
            {orders.length > 0 && (
              <div className="space-y-2.5">
                {/* Search Orders */}
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#666666] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={orderSearchQuery}
                    onChange={(e) => setOrderSearchQuery(e.target.value)}
                    placeholder="Поиск по номеру SCRED-..., клиенту, @username, треку..."
                    className="w-full bg-[#15151a] focus:bg-[#1b1b22] text-white text-xs pl-9 pr-9 py-2.5 rounded-full outline-none placeholder-[#5e5e68]"
                  />
                  {orderSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setOrderSearchQuery('')}
                      aria-label="Очистить поиск заказов"
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#666670] hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* Status Filter Pills */}
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      haptic.select();
                      setOrderStatusFilter('all');
                    }}
                    className={`px-3.5 py-1.5 rounded-full text-[11px] shrink-0 transition-colors cursor-pointer ${
                      orderStatusFilter === 'all'
                        ? 'bg-white text-black font-semibold'
                        : 'bg-[#18181d] hover:bg-[#22222a] text-[#9c9ca6] hover:text-white'
                    }`}
                  >
                    Все ({orders.length})
                  </button>
                  {ORDER_STATUSES.map((st) => {
                    const count = statusCounts[st.id] || 0;
                    const active = orderStatusFilter === st.id;
                    return (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => {
                          haptic.select();
                          setOrderStatusFilter(st.id);
                        }}
                        className={`px-3.5 py-1.5 rounded-full text-[11px] shrink-0 transition-colors cursor-pointer ${
                          active
                            ? 'bg-white text-black font-semibold'
                            : 'bg-[#18181d] hover:bg-[#22222a] text-[#9c9ca6] hover:text-white'
                        }`}
                      >
                        {st.name} ({count})
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {orders.length === 0 ? (
              <div className="p-8 text-center bg-[#121215] rounded-2xl text-xs text-[#7c7c86]">
                Пока нет оформленных заказов.
              </div>
            ) : filteredOrders.length === 0 ? (
              <div className="p-8 text-center bg-[#121215] rounded-2xl text-xs text-[#7c7c86] space-y-2.5">
                <p>По выбранному фильтру заказов не найдено.</p>
                <button
                  type="button"
                  onClick={() => {
                    setOrderStatusFilter('all');
                    setOrderSearchQuery('');
                  }}
                  className="px-4 py-2 rounded-full bg-[#1c1c23] hover:bg-[#25252e] text-white text-xs cursor-pointer"
                >
                  Сбросить фильтры
                </button>
              </div>
            ) : (
              filteredOrders.map((order) => {
                const draftTrack =
                  trackingDrafts[order.orderId] !== undefined
                    ? trackingDrafts[order.orderId]
                    : order.trackingNumber || '';
                const tgIdNum = Number(order.customer?.telegramId) || 0;
                const isTgIdCopied = tgIdNum > 0 && copiedTgId === String(tgIdNum);
                const isTrackSaved = savedTrackingId === order.orderId;

                return (
                  <div key={order.orderId} className="p-4 bg-[#121215] rounded-2xl space-y-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] pb-2">
                      <div>
                        <span className="font-semibold text-white">{order.orderId}</span>
                        <span className="text-[#7c7c86] ml-2 text-[11px]">
                          {new Date(order.timestamp).toLocaleString('ru-RU')}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="font-bold text-white">
                          {formatPrice(order.pricing?.total)}
                        </span>
                        {isOwner && (
                          <button
                            type="button"
                            onClick={() => handleRequestDelete(`order:${order.orderId}`, () => onDeleteOrder(order.orderId))}
                            aria-label={confirmDeleteKey === `order:${order.orderId}` ? 'Подтвердить удаление' : 'Удалить заказ'}
                            className={`h-7 rounded-full flex items-center justify-center cursor-pointer transition-all ${
                              confirmDeleteKey === `order:${order.orderId}`
                                ? 'px-2.5 gap-1 bg-red-500/20 text-red-400 text-[10px] font-semibold'
                                : 'w-7 bg-[#1c1c23] hover:bg-[#25252e] text-[#888894] hover:text-white'
                            }`}
                          >
                            {confirmDeleteKey === `order:${order.orderId}` ? (
                              <>
                                <Check className="w-3 h-3" />
                                <span>Удалить</span>
                              </>
                            ) : (
                              <Trash2 className="w-3 h-3" />
                            )}
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Customer Info */}
                    <div className="space-y-1 text-[#999999]">
                      <div>
                        Получатель:{' '}
                        <span className="text-white">
                          {order.customer?.fullName || 'Покупатель'}
                        </span>
                        {order.customer?.phone ? ` (${order.customer.phone})` : ''}
                      </div>
                      {order.customer?.telegramUsername ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <span>Telegram:</span>
                          <button
                            type="button"
                            onClick={() =>
                              openTelegramLink(
                                `https://t.me/${order.customer.telegramUsername.replace(/^@/, '')}`
                              )
                            }
                            className="text-white underline underline-offset-4 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <span>{order.customer.telegramUsername}</span>
                            <ExternalLink className="w-3 h-3" />
                          </button>
                          {tgIdNum > 0 && (
                            <span className="text-[11px] font-mono text-[#666666]">
                              · ID {tgIdNum}
                            </span>
                          )}
                        </div>
                      ) : (
                        tgIdNum > 0 && (
                          <div className="flex flex-wrap items-center gap-2">
                            <span>Telegram: юзернейм скрыт ·</span>
                            <button
                              type="button"
                              onClick={() => handleCopyTgId(tgIdNum)}
                              className="px-2.5 py-0.5 rounded-full bg-[#1c1c23] hover:bg-[#25252e] text-[11px] font-mono text-white inline-flex items-center gap-1 cursor-pointer"
                            >
                              <span>{isTgIdCopied ? 'Скопировано' : `ID ${tgIdNum}`}</span>
                              {isTgIdCopied ? <Check className="w-2.5 h-2.5" /> : <Copy className="w-2.5 h-2.5" />}
                            </button>
                            <a
                              href={`tg://user?id=${tgIdNum}`}
                              className="text-[11px] text-white underline underline-offset-4 inline-flex items-center gap-1"
                            >
                              <span>Профиль</span>
                              <ExternalLink className="w-2.5 h-2.5" />
                            </a>
                          </div>
                        )
                      )}
                      <div>
                        Доставка:{' '}
                        <span className="text-white">
                          {getDeliveryMethodLabel(order.delivery?.method)}
                        </span>
                        {order.delivery?.method !== 'pickup_blg' &&
                          ` — ${order.delivery?.city}, ${order.delivery?.address}`}
                      </div>
                      <div>
                        Оплата:{' '}
                        <span className="text-white">
                          {order.delivery?.method === 'pickup_blg'
                            ? 'Обговор с владельцем (@dybriansik)'
                            : getPaymentMethodLabel(order.paymentMethod)}
                        </span>
                      </div>
                      {order.pricing?.promoCode && (
                        <div>
                          Промокод: <span className="text-white font-mono">{order.pricing.promoCode}</span>
                          {Number(order.pricing?.discount) > 0 && ` (-${formatPrice(order.pricing.discount)})`}
                        </div>
                      )}
                    </div>

                    {/* Items */}
                    <div className="p-2.5 bg-black border border-[#141414] rounded-lg space-y-2">
                      {(order.items || []).map((it, idx) => {
                        const liveProd = products.find((p) => p.id === it.id) || null;
                        const thumb = liveProd?.images?.[0] || it.image || '';
                        const canOpen = Boolean(liveProd && typeof onOpenProduct === 'function');
                        return (
                          <div
                            key={idx}
                            onClick={
                              canOpen
                                ? () => {
                                    haptic.light();
                                    onOpenProduct(liveProd);
                                  }
                                : undefined
                            }
                            className={`flex items-center justify-between gap-2.5 text-[11px] rounded-lg p-1 -m-1 transition-colors ${
                              canOpen ? 'hover:bg-[#111111] cursor-pointer' : ''
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className="w-11 h-11 rounded-lg bg-[#111114] border border-[#222222] overflow-hidden shrink-0 flex items-center justify-center">
                                {thumb ? (
                                  <img
                                    src={thumb}
                                    alt={it.name}
                                    loading="lazy"
                                    decoding="async"
                                    className="w-full h-full object-cover object-center"
                                  />
                                ) : (
                                  <Package className="w-4 h-4 text-[#555555]" />
                                )}
                              </div>
                              <div className="min-w-0">
                                <div className="text-[#e5e5e5] font-medium truncate">
                                  {it.name}
                                </div>
                                <div className="text-[10px] text-[#777777] flex items-center gap-1.5">
                                  <span>
                                    {it.size} × {it.quantity}
                                  </span>
                                  {canOpen && (
                                    <span className="text-[#aaaaaa] inline-flex items-center gap-0.5 underline underline-offset-2">
                                      Открыть
                                      <ExternalLink className="w-2.5 h-2.5" />
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                            <span className="text-white font-medium shrink-0">
                              {formatPrice(it.price * it.quantity)}
                            </span>
                          </div>
                        );
                      })}
                    </div>

                    {/* Order Comment */}
                    {order.comment ? (
                      <div className="p-3 bg-black border border-[#262626] rounded-xl space-y-1">
                        <div className="text-[10px] uppercase tracking-wider text-[#777777]">
                          Комментарий к заказу
                        </div>
                        <p className="text-xs text-white leading-relaxed whitespace-pre-line break-words select-text">
                          {order.comment}
                        </p>
                      </div>
                    ) : (
                      <div className="text-[11px] text-[#555555]">
                        Комментарий к заказу: не указан
                      </div>
                    )}

                    {/* Status & Tracking */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                      <select
                        value={order.status || 'new'}
                        onChange={(e) => {
                          haptic.select();
                          onUpdateOrder(order.orderId, { status: e.target.value });
                        }}
                        className="bg-black border border-[#222222] focus:border-white text-white px-3 py-2 rounded-full outline-none"
                      >
                        {ORDER_STATUSES.map((st) => (
                          <option key={st.id} value={st.id}>
                            {st.name}
                          </option>
                        ))}
                      </select>

                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          value={draftTrack}
                          onChange={(e) =>
                            setTrackingDrafts({ ...trackingDrafts, [order.orderId]: e.target.value })
                          }
                          placeholder="Трек-номер"
                          className="flex-1 bg-black border border-[#222222] focus:border-white text-white px-3 py-2 rounded-full outline-none"
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            haptic.success();
                            await onUpdateOrder(order.orderId, { trackingNumber: draftTrack.trim() });
                            setSavedTrackingId(order.orderId);
                            setTimeout(() => {
                              setSavedTrackingId((curr) => (curr === order.orderId ? '' : curr));
                            }, 1600);
                          }}
                          className="px-3 py-2 rounded-full bg-white text-black font-semibold cursor-pointer inline-flex items-center gap-1"
                        >
                          <Check className="w-3.5 h-3.5" />
                          {isTrackSaved && <span className="text-[10px]">OK</span>}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        );
      })()}

      {/* ==================== SECTION: PROMOS (VISIBLE TO OWNER & SUPPORT) ==================== */}
      {section === 'promos' && (
        <div className="space-y-4 text-xs">
          <div className="p-4 bg-[#080808] border border-[#1a1a1a] rounded-2xl space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-white">Промокоды ({promos.length})</h3>
                <p className="text-[11px] text-[#777777] mt-0.5">
                  {isOwner
                    ? 'Скрыты от покупателей — список виден только владельцу и поддержке. Покупатель может лишь ввести код в корзине.'
                    : 'Скрыты от покупателей. Просмотр доступен поддержке; добавлять и удалять коды может только владелец (@dybriansik).'}
                </p>
              </div>
            </div>

            {isOwner && (
              <form
                onSubmit={handlePromoSubmit}
                className="p-3.5 rounded-2xl bg-black border border-[#1f1f1f] space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-white">
                    {editingPromoCode
                      ? `Редактирование промокода ${editingPromoCode}`
                      : 'Новый промокод'}
                  </span>
                  {editingPromoCode && (
                    <button
                      type="button"
                      onClick={() => {
                        haptic.light();
                        resetPromoForm();
                      }}
                      className="text-[11px] text-[#888888] hover:text-white inline-flex items-center gap-1 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Отмена</span>
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div className="sm:col-span-2">
                    <label className="block text-[10px] text-[#777777] mb-1">Код промокода *</label>
                    <input
                      type="text"
                      disabled={Boolean(editingPromoCode)}
                      value={promoCode}
                      onChange={(e) => {
                        setPromoCode(e.target.value.toUpperCase());
                        if (promoError) setPromoError('');
                      }}
                      placeholder="Напр. SCRED15"
                      className="w-full bg-[#080808] border border-[#222222] focus:border-white text-white px-3.5 py-2.5 rounded-xl uppercase outline-none disabled:opacity-60"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-[#777777] mb-1">Скидка (%) *</label>
                    <input
                      type="number"
                      min="1"
                      max="90"
                      value={promoPercent}
                      onChange={(e) => setPromoPercent(e.target.value)}
                      placeholder="10"
                      className="w-full bg-[#080808] border border-[#222222] focus:border-white text-white px-3.5 py-2.5 rounded-xl outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[10px] text-[#777777] mb-1">
                      От кол-ва товаров (шт.)
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="99"
                      value={promoMinItems}
                      onChange={(e) => setPromoMinItems(e.target.value)}
                      placeholder="Любое (напр. 2)"
                      className="w-full bg-[#080808] border border-[#222222] focus:border-white text-white px-3.5 py-2.5 rounded-xl outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-[#777777] mb-1">
                      Мин. сумма заказа (₽)
                    </label>
                    <input
                      type="number"
                      min="1"
                      value={promoMinSubtotal}
                      onChange={(e) => setPromoMinSubtotal(e.target.value)}
                      placeholder="Любая (напр. 10000)"
                      className="w-full bg-[#080808] border border-[#222222] focus:border-white text-white px-3.5 py-2.5 rounded-xl outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[10px] text-[#777777] mb-1">
                      Лимит активаций (раз)
                    </label>
                    <input
                      type="number"
                      min="1"
                      value={promoMaxUses}
                      onChange={(e) => setPromoMaxUses(e.target.value)}
                      placeholder="Без лимита (напр. 50)"
                      className="w-full bg-[#080808] border border-[#222222] focus:border-white text-white px-3.5 py-2.5 rounded-xl outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-[#777777] mb-1">
                      Действует до (дата)
                    </label>
                    <input
                      type="date"
                      value={promoExpiresAt}
                      onChange={(e) => setPromoExpiresAt(e.target.value)}
                      className="w-full bg-[#080808] border border-[#222222] focus:border-white text-white px-3.5 py-2.5 rounded-xl outline-none"
                    />
                  </div>
                </div>

                {promoError && <p className="text-[11px] text-white px-0.5">{promoError}</p>}

                <div className="flex items-center gap-2 pt-0.5">
                  <button
                    type="submit"
                    disabled={isSavingPromo}
                    className="flex-1 py-2.5 px-5 rounded-full bg-white text-black hover:bg-[#dddddd] font-semibold cursor-pointer disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
                  >
                    {editingPromoCode ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                    <span>
                      {isSavingPromo
                        ? 'Сохранение...'
                        : editingPromoCode
                        ? 'Сохранить изменения'
                        : 'Создать промокод'}
                    </span>
                  </button>
                </div>
              </form>
            )}

            {promos.length === 0 ? (
              <div className="p-6 text-center rounded-2xl bg-[#18181d] text-[#7c7c86]">
                {isOwner
                  ? 'Активных промокодов пока нет. Добавьте первый код выше.'
                  : 'Владелец ещё не добавил активных промокодов.'}
              </div>
            ) : (
              <div className="space-y-2 pt-1">
                {promos.map((p) => {
                  const isCopied = copiedPromoCode === p.code;
                  const isExpired = Boolean(
                    p.expiresAt && Number.isFinite(Date.parse(p.expiresAt)) && Date.parse(p.expiresAt) < Date.now()
                  );
                  const isExhausted = Boolean(
                    p.maxUses && Number(p.usedCount || 0) >= Number(p.maxUses)
                  );
                  return (
                    <div
                      key={p.code}
                      className={`px-3.5 py-3 rounded-2xl bg-[#18181e] flex flex-wrap items-center justify-between gap-2 text-white ${
                        editingPromoCode === p.code ? 'ring-1 ring-white/45' : ''
                      }`}
                    >
                      <div className="space-y-1.5 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-bold tracking-wider text-white">
                            {p.code}
                          </span>
                          <span className="px-2.5 py-0.5 rounded-full bg-[#22222b] text-[11px] text-[#e5e5eb]">
                            -{p.discountPercent}%
                          </span>
                          {isExpired && (
                            <span className="px-2.5 py-0.5 rounded-full bg-[#25252e] text-[10px] text-[#b4b4c0]">
                              Истёк
                            </span>
                          )}
                          {isExhausted && (
                            <span className="px-2.5 py-0.5 rounded-full bg-[#25252e] text-[10px] text-[#b4b4c0]">
                              Исчерпан
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-[#90909c]">
                          {p.minItems ? (
                            <span className="px-2 py-0.5 rounded-full bg-[#1e1e26] text-[#d4d4dc]">
                              от {p.minItems} шт.
                            </span>
                          ) : null}
                          {p.minSubtotal ? (
                            <span className="px-2 py-0.5 rounded-full bg-[#1e1e26] text-[#d4d4dc]">
                              от {formatPrice(p.minSubtotal)}
                            </span>
                          ) : null}
                          {p.maxUses ? (
                            <span className="px-2 py-0.5 rounded-full bg-[#1e1e26]">
                              исп.: {Number(p.usedCount || 0)} / {p.maxUses}
                            </span>
                          ) : Number(p.usedCount || 0) > 0 ? (
                            <span className="px-2 py-0.5 rounded-full bg-[#1e1e26]">
                              исп.: {p.usedCount}
                            </span>
                          ) : null}
                          {p.expiresAt ? (
                            <span className="px-2 py-0.5 rounded-full bg-[#1e1e26]">
                              до {new Date(p.expiresAt).toLocaleDateString('ru-RU')}
                            </span>
                          ) : null}
                          {!p.minItems && !p.minSubtotal && !p.maxUses && !p.expiresAt && (
                            <span className="text-[#7c7c86]">Без ограничений</span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleCopyPromo(p.code)}
                          title="Скопировать промокод"
                          className="px-3 py-1 rounded-full bg-[#22222b] hover:bg-[#2c2c36] text-[11px] text-[#c4c4ce] hover:text-white inline-flex items-center gap-1 cursor-pointer"
                        >
                          {isCopied ? (
                            <>
                              <Check className="w-3 h-3 text-white" />
                              <span>Скопировано</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              <span>Копия</span>
                            </>
                          )}
                        </button>
                        {isOwner && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleStartEditPromo(p)}
                              aria-label={`Редактировать промокод ${p.code}`}
                              title="Редактировать промокод"
                              className="w-7 h-7 rounded-full bg-[#22222b] hover:bg-[#2c2c36] flex items-center justify-center text-[#c4c4ce] hover:text-white cursor-pointer"
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleRequestDelete(`promo:${p.code}`, () => {
                                  if (editingPromoCode === p.code) resetPromoForm();
                                  onDeletePromo(p.code);
                                })
                              }
                              aria-label={
                                confirmDeleteKey === `promo:${p.code}`
                                  ? `Подтвердить удаление промокода ${p.code}`
                                  : `Удалить промокод ${p.code}`
                              }
                              className={`h-7 rounded-full flex items-center justify-center cursor-pointer transition-all ${
                                confirmDeleteKey === `promo:${p.code}`
                                  ? 'px-2.5 gap-1 bg-red-500/20 text-red-400 text-[10px] font-semibold'
                                  : 'w-7 bg-[#22222b] hover:bg-[#2c2c36] text-[#9c9ca6] hover:text-white'
                              }`}
                            >
                              {confirmDeleteKey === `promo:${p.code}` ? (
                                <>
                                  <Check className="w-3 h-3" />
                                  <span>Удалить</span>
                                </>
                              ) : (
                                <Trash2 className="w-3 h-3" />
                              )}
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== SECTION: ANALYTICS ==================== */}
      {section === 'analytics' && (
        <div className="space-y-4 text-xs animate-fade-up">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="p-3.5 rounded-2xl bg-[#121215] space-y-1">
              <div className="text-[10px] uppercase tracking-wider text-[#7c7c86]">Оборот (бот)</div>
              <div className="text-base font-bold text-white tabular-nums">{formatPrice(analyticsSummary.revenue)}</div>
              <div className="text-[10px] text-[#6e6e78]">Активных заказов: {analyticsSummary.activeOrdersCount}</div>
            </div>
            <div className="p-3.5 rounded-2xl bg-[#121215] space-y-1">
              <div className="text-[10px] uppercase tracking-wider text-[#7c7c86]">Средний чек</div>
              <div className="text-base font-bold text-white tabular-nums">{formatPrice(analyticsSummary.avgCheck)}</div>
              <div className="text-[10px] text-[#6e6e78]">Всего заказов: {analyticsSummary.totalOrders}</div>
            </div>
            <div className="p-3.5 rounded-2xl bg-[#121215] space-y-1">
              <div className="text-[10px] uppercase tracking-wider text-[#7c7c86]">В наличии</div>
              <div className="text-base font-bold text-white tabular-nums">{analyticsSummary.inStockCount} шт.</div>
              <div className="text-[10px] text-[#6e6e78]">Быстрая отправка</div>
            </div>
            <div className="p-3.5 rounded-2xl bg-[#121215] space-y-1">
              <div className="text-[10px] uppercase tracking-wider text-[#7c7c86]">Под заказ</div>
              <div className="text-base font-bold text-white tabular-nums">{analyticsSummary.preOrderCount} шт.</div>
              <div className="text-[10px] text-[#6e6e78]">Из Китая 7–15 дн.</div>
            </div>
          </div>

          <div className="px-3.5 py-2.5 rounded-2xl bg-[#121215] text-[11px] text-[#888894] flex flex-wrap items-center justify-between gap-2">
            <span>
              Здесь показан валовый оборот заказов из бота. Чистая прибыль с учётом курса ¥, доставки и ручных сделок — во вкладке «Учёт».
            </span>
            <button
              type="button"
              onClick={() => {
                haptic.light();
                setSection('accounting');
              }}
              className="px-3 py-1 rounded-full bg-[#1e1e26] hover:bg-white hover:text-black text-white font-semibold transition-colors cursor-pointer shrink-0"
            >
              Открыть Учёт
            </button>
          </div>

          <div className="p-4 rounded-2xl bg-[#121215] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-white">Топ популярных товаров</h3>
              <span className="text-[11px] text-[#6e6e78]">Просмотры · Корзина · Избр. · Заказы</span>
            </div>

            {analyticsSummary.topProducts.length === 0 ? (
              <p className="text-xs text-[#6e6e78] py-6 text-center">
                Статистика пока накапливается — она появится, как только покупатели начнут открывать карточки товаров.
              </p>
            ) : (
              <div className="space-y-2">
                {analyticsSummary.topProducts.map((row, idx) => {
                  const thumb = row.product.images?.[0];
                  return (
                    <div
                      key={row.productId}
                      onClick={() => onOpenProduct?.(row.product)}
                      className="p-2.5 rounded-xl bg-[#18181e] hover:bg-[#202028] flex flex-col sm:flex-row sm:items-center justify-between gap-2 cursor-pointer transition-colors"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-5 text-[11px] font-bold text-[#66666e] shrink-0">
                          #{idx + 1}
                        </span>
                        <div className="w-10 h-10 rounded-lg bg-[#111115] overflow-hidden shrink-0">
                          {thumb ? (
                            <img src={thumb} alt="" className="w-full h-full object-cover" />
                          ) : (
                            <Package className="w-4 h-4 text-[#444444] m-3" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-white truncate">
                            {row.product.name}
                          </div>
                          <div className="text-[10.5px] text-[#77777e] tabular-nums">
                            {formatPrice(row.product.price)}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center flex-wrap gap-2 pl-7 sm:pl-0 shrink-0 text-[10.5px] text-[#aaaaaa] tabular-nums">
                        <span title="Просмотры">{row.views} просм.</span>
                        <span className="text-[#44444c]">·</span>
                        <span title="В корзину">{row.cartAdds} корз.</span>
                        <span className="text-[#44444c]">·</span>
                        <span title="В избранное">{row.favAdds} избр.</span>
                        {row.ordersQty > 0 && (
                          <>
                            <span className="text-[#44444c]">·</span>
                            <span className="text-white font-semibold">{row.ordersQty} зак.</span>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== SECTION: ACCOUNTING (ADMIN & SUPPORT) ==================== */}
      {section === 'accounting' && (
        <AccountingTab
          entries={accountingEntries}
          orders={orders}
          onSaveEntry={onSaveAccounting}
          onDeleteEntry={onDeleteAccounting}
          requestConfirmDelete={renderInlineDeleteButton}
        />
      )}

      {/* ==================== SECTION: SETTINGS (OWNER ONLY) ==================== */}
      {section === 'settings' && isOwner && (
        <div className="space-y-6 text-xs">

          {/* Delivery & Support Contact Settings */}
          <form onSubmit={handleSettingsSubmit} className="p-4 bg-[#121215] rounded-2xl space-y-3">
            <h3 className="text-sm font-semibold text-white">Доставка и контакты</h3>

            <div>
              <label className="block text-[11px] text-[#7c7c86] mb-1">
                Стоимость доставки СДЭК по РФ (₽)
              </label>
              <input
                type="number"
                min="0"
                value={shipCostInput}
                onChange={(e) => setShipCostInput(e.target.value)}
                className="w-full bg-[#18181e] focus:bg-[#202028] text-white px-3.5 py-2.5 rounded-xl outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] text-[#7c7c86] mb-1">
                Юзернейм поддержки (без @)
              </label>
              <input
                type="text"
                value={supportUserInput}
                onChange={(e) => setSupportUserInput(e.target.value)}
                className="w-full bg-[#18181e] focus:bg-[#202028] text-white px-3.5 py-2.5 rounded-xl outline-none"
              />
            </div>

            {settingsError && (
              <div className="p-2.5 rounded-xl bg-red-500/15 text-red-300 text-[11px]">
                {settingsError}
              </div>
            )}

            <button
              type="submit"
              disabled={isSavingSettings}
              className="w-full py-3 rounded-full bg-white text-black hover:bg-[#e5e5eb] font-semibold uppercase tracking-wider cursor-pointer disabled:opacity-50"
            >
              {isSavingSettings ? 'Сохранение...' : settingsSaved ? 'Настройки сохранены ✓' : 'Сохранить настройки'}
            </button>
          </form>

          {/* Backup & Restore */}
          <div className="p-4 bg-[#121215] rounded-2xl space-y-3">
            <h3 className="text-sm font-semibold text-white">Резервная копия данных</h3>
            {backupNotice && (
              <p className={`text-[11px] ${backupNotice.startsWith('Ошибка') ? 'text-red-300' : 'text-[#aaaaaa]'}`}>
                {backupNotice}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleExportBackup}
                className="px-4 py-2.5 rounded-full bg-[#1c1c23] hover:bg-[#262630] text-white flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Скачать JSON</span>
              </button>

              <label className="px-4 py-2.5 rounded-full bg-[#1c1c23] hover:bg-[#262630] text-white flex items-center gap-1.5 cursor-pointer transition-colors">
                <Upload className="w-3.5 h-3.5" />
                <span>Загрузить JSON</span>
                <input type="file" accept="application/json" onChange={handleImportFile} className="hidden" />
              </label>
            </div>
          </div>

        </div>
      )}

    </div>
  );
}
