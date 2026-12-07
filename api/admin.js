// Authenticated Admin / Support mutation endpoint: POST /api/admin
import { authenticateRequest, getAdminInitDataMaxAgeSec, getBotToken, ROLES } from '../lib/auth.js';
import { getClientIpHash, checkRateLimitPersistent } from '../lib/rateLimit.js';
import {
  ALLOWED_CATEGORIES,
  ALLOWED_DELIVERY_METHODS,
  ALLOWED_ORDER_STATUSES,
  ALLOWED_PAYMENT_METHODS,
  ORDER_STATUS_LABELS,
  DEFAULT_SETTINGS,
  isTursoConfigured,
  getTursoDb,
  formatTursoError,
  sanitizeImagesArray,
  safeJsonParse,
  readSettings,
  buildProductStatement,
  sanitizeSizeStock,
  buildInfoStatement,
  buildOrderStatement,
  buildAccountingStatement,
  recordAuditLog,
  bumpCatalogVersion,
  bumpStaffVersion
} from '../lib/turso.js';

const escapeHtml = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const TG_USERNAME_RE = /^[a-zA-Z0-9_]{5,32}$/;
const PROMO_CODE_RE = /^[A-Z0-9_-]{2,32}$/;

const MAX_BACKUP_PRODUCTS = 500;
const MAX_BACKUP_INFO = 100;
const MAX_BACKUP_ORDERS = 2000;
const MAX_BACKUP_PROMOS = 200;

function isPlainObject(val) {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

function validateOptionalString(val, maxLen, fieldName) {
  if (val === undefined || val === null) return { value: '' };
  if (typeof val !== 'string') return { error: `Invalid ${fieldName} type` };
  const trimmed = val.trim();
  if (trimmed.length > maxLen) {
    return { error: `${fieldName} exceeds max length (${maxLen})` };
  }
  return { value: trimmed };
}

function validateIdString(val, fieldName) {
  if (typeof val !== 'string' && typeof val !== 'number') {
    return { error: `Missing or invalid ${fieldName}` };
  }
  const clean = String(val).trim();
  if (!clean || clean.length > 100) {
    return { error: `Invalid ${fieldName}` };
  }
  return { value: clean };
}

function validateProductPayload(p) {
  if (!isPlainObject(p)) return { error: 'Invalid product payload' };

  const idCheck = validateIdString(p.id, 'id');
  if (idCheck.error) return idCheck;

  if (typeof p.name !== 'string') return { error: 'Invalid product name' };
  const name = p.name.trim();
  if (!name || name.length > 160) {
    return { error: 'Product name must be 1..160 characters' };
  }

  const brandCheck = validateOptionalString(p.brand, 80, 'brand');
  if (brandCheck.error) return brandCheck;

  const category = typeof p.category === 'string' ? p.category.trim() : '';
  if (!ALLOWED_CATEGORIES.includes(category)) {
    return { error: 'Invalid product category' };
  }

  const availability = p.availability === undefined ? 'pre_order' : p.availability;
  if (availability !== 'in_stock' && availability !== 'pre_order') {
    return { error: 'Invalid availability' };
  }

  const deliveryDaysCheck = validateOptionalString(p.deliveryDays, 80, 'deliveryDays');
  if (deliveryDaysCheck.error) return deliveryDaysCheck;

  const price = Number(p.price);
  if (!Number.isFinite(price) || price <= 0 || price > 100000000) {
    return { error: 'Invalid product price' };
  }

  let oldPrice = null;
  if (p.oldPrice !== undefined && p.oldPrice !== null && p.oldPrice !== '') {
    const parsedOld = Number(p.oldPrice);
    if (!Number.isFinite(parsedOld) || parsedOld < 0 || parsedOld > 100000000) {
      return { error: 'Invalid oldPrice' };
    }
    const roundedPrice = Math.round(price);
    const roundedOld = Math.round(parsedOld);
    oldPrice = roundedOld > roundedPrice ? roundedOld : null;
  }

  const descCheck = validateOptionalString(p.description, 4000, 'description');
  if (descCheck.error) return descCheck;

  let sizes = ['ONE SIZE'];
  if (p.sizes !== undefined) {
    if (!Array.isArray(p.sizes)) return { error: 'sizes must be an array' };
    if (p.sizes.length > 20) return { error: 'Too many sizes (max 20)' };
    const cleanedSizes = [];
    for (const rawSize of p.sizes) {
      if (typeof rawSize !== 'string' && typeof rawSize !== 'number') {
        return { error: 'Invalid size entry' };
      }
      const s = String(rawSize).trim();
      if (s.length > 40) return { error: 'Size label too long (max 40)' };
      if (s) cleanedSizes.push(s);
    }
    sizes = cleanedSizes.length ? Array.from(new Set(cleanedSizes)) : ['ONE SIZE'];
  }

  let details = [];
  if (p.details !== undefined) {
    if (!Array.isArray(p.details)) return { error: 'details must be an array' };
    if (p.details.length > 30) return { error: 'Too many details (max 30)' };
    for (const rawDetail of p.details) {
      if (typeof rawDetail !== 'string') return { error: 'Invalid detail entry' };
      const d = rawDetail.trim();
      if (d.length > 200) return { error: 'Detail item exceeds max length (200)' };
      if (d) details.push(d);
    }
  }

  let images = [];
  if (p.images !== undefined) {
    if (!Array.isArray(p.images)) return { error: 'images must be an array' };
    if (p.images.length > 10) return { error: 'Too many images (max 10)' };
    images = sanitizeImagesArray(p.images, 10);
  }

  const createdAt =
    typeof p.createdAt === 'string' && Number.isFinite(Date.parse(p.createdAt))
      ? new Date(p.createdAt).toISOString()
      : new Date().toISOString();

  const sizeStock =
    availability === 'in_stock' ? sanitizeSizeStock(p.sizeStock, sizes) : {};

  return {
    value: {
      id: idCheck.value,
      name,
      brand: brandCheck.value,
      category,
      availability,
      deliveryDays: deliveryDaysCheck.value,
      price: Math.round(price),
      oldPrice,
      sizes,
      sizeStock,
      images,
      description: descCheck.value,
      details,
      createdAt
    }
  };
}

function validateInfoPayload(item) {
  if (!isPlainObject(item)) return { error: 'Invalid info item payload' };

  const idCheck = validateIdString(item.id, 'id');
  if (idCheck.error) return idCheck;

  if (typeof item.title !== 'string') return { error: 'Invalid info title' };
  const title = item.title.trim();
  if (!title || title.length > 160) {
    return { error: 'Info title must be 1..160 characters' };
  }

  if (typeof item.content !== 'string') return { error: 'Invalid info content' };
  const content = item.content.trim();
  if (!content || content.length > 8000) {
    return { error: 'Info content must be 1..8000 characters' };
  }

  const updatedAt =
    typeof item.updatedAt === 'string' && Number.isFinite(Date.parse(item.updatedAt))
      ? new Date(item.updatedAt).toISOString()
      : new Date().toISOString();

  return {
    value: {
      id: idCheck.value,
      title,
      content,
      updatedAt
    }
  };
}

function validateSettingsPayload(raw) {
  if (!isPlainObject(raw)) return { error: 'Invalid settings payload' };

  const freeShippingThreshold =
    raw.freeShippingThreshold !== undefined
      ? Number(raw.freeShippingThreshold)
      : DEFAULT_SETTINGS.freeShippingThreshold;
  if (
    !Number.isFinite(freeShippingThreshold) ||
    freeShippingThreshold < 0 ||
    freeShippingThreshold > 10000000
  ) {
    return { error: 'Invalid freeShippingThreshold' };
  }

  const standardShippingCost =
    raw.standardShippingCost !== undefined
      ? Number(raw.standardShippingCost)
      : DEFAULT_SETTINGS.standardShippingCost;
  if (
    !Number.isFinite(standardShippingCost) ||
    standardShippingCost < 0 ||
    standardShippingCost > 1000000
  ) {
    return { error: 'Invalid standardShippingCost' };
  }

  const supportUsername =
    raw.supportUsername !== undefined
      ? String(raw.supportUsername ?? '').trim().replace(/^@+/, '')
      : DEFAULT_SETTINGS.supportUsername;
  if (!TG_USERNAME_RE.test(supportUsername)) {
    return { error: 'Invalid supportUsername' };
  }

  const ownerUsername =
    raw.ownerUsername !== undefined
      ? String(raw.ownerUsername ?? '').trim().replace(/^@+/, '')
      : DEFAULT_SETTINGS.ownerUsername;
  if (!TG_USERNAME_RE.test(ownerUsername)) {
    return { error: 'Invalid ownerUsername' };
  }

  const noteCheck =
    raw.chinaDeliveryNote !== undefined
      ? validateOptionalString(raw.chinaDeliveryNote, 500, 'chinaDeliveryNote')
      : { value: DEFAULT_SETTINGS.chinaDeliveryNote };
  if (noteCheck.error) return noteCheck;

  let bannerImages;
  if (raw.bannerImages !== undefined) {
    if (!Array.isArray(raw.bannerImages)) return { error: 'Invalid bannerImages' };
    if (raw.bannerImages.length > 8) return { error: 'Too many banner images (max 8)' };
    bannerImages = sanitizeImagesArray(raw.bannerImages, 8);
  }

  return {
    value: {
      freeShippingThreshold: Math.round(freeShippingThreshold),
      standardShippingCost: Math.round(standardShippingCost),
      supportUsername,
      ownerUsername,
      chinaDeliveryNote: noteCheck.value,
      ...(bannerImages !== undefined ? { bannerImages } : {})
    }
  };
}

function parseOptionalPositiveInt(val, maxVal, fieldName) {
  if (val === undefined || val === null || val === '') return { value: null };
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0 || num > maxVal) {
    return { error: `Invalid ${fieldName} (0..${maxVal})` };
  }
  const rounded = Math.round(num);
  return { value: rounded > 0 ? rounded : null };
}

function validatePromoPayload(pr) {
  if (!isPlainObject(pr)) return { error: 'Invalid promo payload' };
  const code = String(pr.code || '').trim().toUpperCase();
  if (!PROMO_CODE_RE.test(code)) {
    return { error: 'Invalid promo code format' };
  }
  const pct = Number(pr.discountPercent);
  if (!Number.isFinite(pct) || pct < 1 || pct > 90) {
    return { error: 'Invalid promo discountPercent (1..90)' };
  }

  const minItemsCheck = parseOptionalPositiveInt(pr.minItems, 99, 'minItems');
  if (minItemsCheck.error) return minItemsCheck;

  const minSubtotalCheck = parseOptionalPositiveInt(pr.minSubtotal, 10000000, 'minSubtotal');
  if (minSubtotalCheck.error) return minSubtotalCheck;

  const maxUsesCheck = parseOptionalPositiveInt(pr.maxUses, 1000000, 'maxUses');
  if (maxUsesCheck.error) return maxUsesCheck;

  let expiresAt = null;
  if (pr.expiresAt !== undefined && pr.expiresAt !== null && String(pr.expiresAt).trim() !== '') {
    const rawExp = String(pr.expiresAt).trim();
    const parsedExp = Date.parse(rawExp);
    if (!Number.isFinite(parsedExp)) {
      return { error: 'Invalid promo expiresAt date' };
    }
    expiresAt = new Date(parsedExp).toISOString();
  }

  const createdAt =
    typeof pr.createdAt === 'string' && Number.isFinite(Date.parse(pr.createdAt))
      ? new Date(pr.createdAt).toISOString()
      : new Date().toISOString();

  return {
    value: {
      code,
      discountPercent: Math.round(pct),
      minItems: minItemsCheck.value,
      minSubtotal: minSubtotalCheck.value,
      maxUses: maxUsesCheck.value,
      expiresAt,
      createdAt
    }
  };
}

function validateAccountingPayload(raw, actor) {
  if (!isPlainObject(raw)) return { error: 'Invalid accounting payload' };
  const idCheck = validateIdString(raw.id, 'id');
  if (idCheck.error) return idCheck;

  const titleCheck = validateOptionalString(raw.title, 180, 'title');
  if (titleCheck.error || !titleCheck.value) {
    return { error: titleCheck.error || 'Укажите название товара' };
  }

  const orderIdCheck = validateOptionalString(raw.orderId, 100, 'orderId');
  if (orderIdCheck.error) return orderIdCheck;

  const itemDetailsCheck = validateOptionalString(raw.itemDetails, 1000, 'itemDetails');
  if (itemDetailsCheck.error) return itemDetailsCheck;

  const customerInfoCheck = validateOptionalString(raw.customerInfo, 500, 'customerInfo');
  if (customerInfoCheck.error) return customerInfoCheck;

  const noteCheck = validateOptionalString(raw.note, 1000, 'note');
  if (noteCheck.error) return noteCheck;

  const source = raw.source === 'from_bot' ? 'from_bot' : orderIdCheck.value ? 'from_bot' : 'manual';
  const buyoutType = raw.buyoutType === 'without_delivery' ? 'without_delivery' : 'with_delivery';

  const yuanPrice = Number(raw.yuanPrice ?? 0);
  const yuanRate = Number(raw.yuanRate ?? 0);
  const clientPaid = Number(raw.clientPaid ?? 0);
  const rawDeliveryCost = Number(raw.deliveryCost ?? 0);

  if (!Number.isFinite(yuanPrice) || yuanPrice < 0 || yuanPrice > 10000000) {
    return { error: 'Некорректная цена в юанях' };
  }
  const allowZeroRateForBotToggle = source === 'from_bot' && yuanRate === 0 && yuanPrice === 0;
  if (
    !Number.isFinite(yuanRate) ||
    yuanRate < 0 ||
    yuanRate > 10000 ||
    (!allowZeroRateForBotToggle && yuanRate <= 0)
  ) {
    return { error: 'Укажите корректный курс юаня (> 0)' };
  }
  if (!Number.isFinite(clientPaid) || clientPaid < 0 || clientPaid > 100000000) {
    return { error: 'Некорректная сумма оплаты клиента' };
  }
  if (!Number.isFinite(rawDeliveryCost) || rawDeliveryCost < 0 || rawDeliveryCost > 10000000) {
    return { error: 'Некорректная стоимость доставки' };
  }

  // Enforce strict separation of buyout modes
  const deliveryCost = buyoutType === 'with_delivery' ? Math.round(rawDeliveryCost) : 0;
  const deliveryPaid = buyoutType === 'without_delivery' ? Boolean(raw.deliveryPaid) : false;

  const now = new Date().toISOString();
  const createdAt =
    typeof raw.createdAt === 'string' && Number.isFinite(Date.parse(raw.createdAt))
      ? new Date(raw.createdAt).toISOString()
      : now;

  return {
    value: {
      id: idCheck.value,
      orderId: orderIdCheck.value,
      source,
      buyoutType,
      title: titleCheck.value,
      itemDetails: itemDetailsCheck.value,
      customerInfo: customerInfoCheck.value,
      yuanPrice: Math.round(yuanPrice * 100) / 100,
      yuanRate: Math.round(yuanRate * 100) / 100,
      clientPaid: Math.round(clientPaid),
      deliveryCost,
      deliveryPaid,
      note: noteCheck.value,
      createdBy:
        typeof raw.createdBy === 'string' && raw.createdBy.trim()
          ? raw.createdBy.trim().slice(0, 80)
          : actor?.username
          ? `@${actor.username}`
          : `ID ${actor?.id || 0}`,
      createdAt,
      updatedAt: now
    }
  };
}

function validateBackupOrder(o) {
  if (!isPlainObject(o)) return { error: 'Invalid order entry in backup' };
  const idCheck = validateIdString(o.orderId, 'orderId');
  if (idCheck.error) return idCheck;

  const status = o.status === undefined ? 'new' : o.status;
  if (typeof status !== 'string' || !ALLOWED_ORDER_STATUSES.includes(status)) {
    return { error: `Invalid order status: ${String(status)}` };
  }

  const trackCheck = validateOptionalString(o.trackingNumber, 120, 'trackingNumber');
  if (trackCheck.error) return trackCheck;

  const paymentMethod = o.paymentMethod === undefined ? 'sbp_card' : o.paymentMethod;
  if (typeof paymentMethod !== 'string' || !ALLOWED_PAYMENT_METHODS.includes(paymentMethod)) {
    return { error: `Invalid paymentMethod: ${String(paymentMethod)}` };
  }

  const commentCheck = validateOptionalString(o.comment, 1000, 'comment');
  if (commentCheck.error) return commentCheck;

  const rawItems = Array.isArray(o.items) ? o.items : [];
  if (rawItems.length > 50) return { error: 'Order exceeds max items (50)' };
  const items = rawItems.map((it) => ({
    id: String(it?.id ?? '').trim().slice(0, 100),
    name: String(it?.name ?? '').trim().slice(0, 160),
    size: String(it?.size ?? 'ONE SIZE').trim().slice(0, 40),
    availability: it?.availability === 'in_stock' ? 'in_stock' : 'pre_order',
    price: Math.max(0, Math.round(Number(it?.price) || 0)),
    quantity: Math.min(99, Math.max(1, Math.round(Number(it?.quantity) || 1)))
  }));

  const rawMethod = o.delivery?.method;
  const deliveryMethod = ALLOWED_DELIVERY_METHODS.includes(rawMethod) ? rawMethod : 'cdek_pvz';

  const timestamp =
    typeof o.timestamp === 'string' && Number.isFinite(Date.parse(o.timestamp))
      ? new Date(o.timestamp).toISOString()
      : new Date().toISOString();

  return {
    value: {
      orderId: idCheck.value,
      timestamp,
      status,
      trackingNumber: trackCheck.value,
      customer: {
        fullName: String(o.customer?.fullName ?? '').trim().slice(0, 120),
        phone: String(o.customer?.phone ?? '').trim().slice(0, 32),
        telegramUsername: String(o.customer?.telegramUsername ?? '').trim().slice(0, 64),
        telegramId: Number(o.customer?.telegramId) || 0
      },
      delivery: {
        method: deliveryMethod,
        city: String(o.delivery?.city ?? '').trim().slice(0, 100),
        address: String(o.delivery?.address ?? '').trim().slice(0, 300)
      },
      paymentMethod,
      comment: commentCheck.value,
      items,
      pricing: {
        subtotal: Math.max(0, Math.round(Number(o.pricing?.subtotal) || 0)),
        discount: Math.max(0, Math.round(Number(o.pricing?.discount) || 0)),
        shipping: Math.max(0, Math.round(Number(o.pricing?.shipping) || 0)),
        total: Math.max(0, Math.round(Number(o.pricing?.total) || 0)),
        promoCode:
          typeof o.pricing?.promoCode === 'string' &&
          PROMO_CODE_RE.test(o.pricing.promoCode.trim().toUpperCase())
            ? o.pricing.promoCode.trim().toUpperCase()
            : null
      }
    }
  };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
  }

  if (!isTursoConfigured()) {
    return res.status(503).json({ ok: false, error: 'Turso database is not configured' });
  }

  const auth = authenticateRequest(req, { maxAgeSec: getAdminInitDataMaxAgeSec() });
  if (!auth.ok) {
    return res.status(401).json({
      ok: false,
      error: 'Сессия Telegram устарела. Закройте магазин (крестик вверху) и откройте его заново.'
    });
  }

  const isStaff = auth.role === ROLES.ADMIN || auth.role === ROLES.SUPPORT;
  const isOwner = auth.role === ROLES.ADMIN;

  if (!isStaff) {
    return res.status(403).json({ ok: false, error: 'Forbidden' });
  }

  const rateKey = auth.user?.id ? `admin:uid:${auth.user.id}` : `admin:ip:${getClientIpHash(req)}`;
  const rate = await checkRateLimitPersistent(rateKey, { windowMs: 60000, max: 60 });
  if (!rate.allowed) {
    res.setHeader('Retry-After', String(Math.ceil(rate.retryAfterMs / 1000)));
    return res.status(429).json({ ok: false, error: 'Слишком много административных запросов. Подождите минуту.' });
  }

  const { action, payload } = req.body || {};
  if (!action || typeof action !== 'string') {
    return res.status(400).json({ ok: false, error: 'Missing action' });
  }

  const actor = {
    id: Number(auth.user?.id) || 0,
    username: auth.user?.username || '',
    role: auth.role
  };

  try {
    const db = await getTursoDb();

    switch (action) {
      case 'save_product': {
        const check = validateProductPayload(payload);
        if (check.error) {
          return res.status(400).json({ ok: false, error: check.error });
        }
        await db.execute(buildProductStatement(check.value));
        await bumpCatalogVersion(db);
        await recordAuditLog(db, {
          actor,
          action: 'save_product',
          targetId: check.value.id,
          details: { name: check.value.name, category: check.value.category, price: check.value.price }
        });
        return res.status(200).json({ ok: true });
      }

      case 'sync_products': {
        const list = Array.isArray(payload?.products) ? payload.products : null;
        if (!list || list.length === 0) {
          return res.status(400).json({ ok: false, error: 'Missing products array' });
        }
        if (list.length > 100) {
          return res.status(400).json({ ok: false, error: 'Batch too large (max 100 per request)' });
        }

        const validated = [];
        const skipped = [];
        for (const rawProduct of list) {
          const check = validateProductPayload(rawProduct);
          if (check.error) {
            skipped.push({
              id: String(rawProduct?.id || ''),
              name: String(rawProduct?.name || '').slice(0, 60),
              error: check.error
            });
            continue;
          }
          validated.push(check.value);
        }

        if (validated.length === 0) {
          const firstErr = skipped[0]?.error || 'No valid products to sync';
          return res.status(400).json({ ok: false, error: firstErr, skipped });
        }

        const CHUNK_SIZE = 80;
        for (let i = 0; i < validated.length; i += CHUNK_SIZE) {
          const stmts = validated.slice(i, i + CHUNK_SIZE).map((p) => buildProductStatement(p));
          await db.batch(stmts, 'write');
        }

        await bumpCatalogVersion(db);
        await recordAuditLog(db, {
          actor,
          action: 'sync_products',
          targetId: 'catalog',
          details: { syncedCount: validated.length, skippedCount: skipped.length }
        });
        return res.status(200).json({
          ok: true,
          syncedCount: validated.length,
          skippedCount: skipped.length,
          skipped: skipped.slice(0, 10)
        });
      }

      case 'delete_product': {
        const idCheck = validateIdString(payload?.productId, 'productId');
        if (idCheck.error) {
          return res.status(400).json({ ok: false, error: idCheck.error });
        }
        await db.execute({
          sql: `DELETE FROM products WHERE id = ?`,
          args: [idCheck.value]
        });
        await bumpCatalogVersion(db);
        await recordAuditLog(db, {
          actor,
          action: 'delete_product',
          targetId: idCheck.value
        });
        return res.status(200).json({ ok: true });
      }

      case 'save_info': {
        const check = validateInfoPayload(payload);
        if (check.error) {
          return res.status(400).json({ ok: false, error: check.error });
        }
        await db.execute(buildInfoStatement(check.value));
        await bumpCatalogVersion(db);
        await recordAuditLog(db, {
          actor,
          action: 'save_info',
          targetId: check.value.id,
          details: { title: check.value.title }
        });
        return res.status(200).json({ ok: true });
      }

      case 'delete_info': {
        const idCheck = validateIdString(payload?.itemId, 'itemId');
        if (idCheck.error) {
          return res.status(400).json({ ok: false, error: idCheck.error });
        }
        await db.execute({
          sql: `DELETE FROM info_items WHERE id = ?`,
          args: [idCheck.value]
        });
        await bumpCatalogVersion(db);
        await recordAuditLog(db, {
          actor,
          action: 'delete_info',
          targetId: idCheck.value
        });
        return res.status(200).json({ ok: true });
      }

      case 'update_order': {
        const { orderId, patch } = payload || {};
        const idCheck = validateIdString(orderId, 'orderId');
        if (idCheck.error || !isPlainObject(patch)) {
          return res.status(400).json({ ok: false, error: idCheck.error || 'Missing or invalid patch' });
        }

        const updates = [];
        const args = [];
        const auditDetails = {};

        if (patch.status !== undefined) {
          if (typeof patch.status !== 'string' || !ALLOWED_ORDER_STATUSES.includes(patch.status)) {
            return res.status(400).json({ ok: false, error: 'Invalid order status' });
          }
          updates.push('status = ?');
          args.push(patch.status);
          auditDetails.status = patch.status;
        }

        if (patch.trackingNumber !== undefined) {
          if (typeof patch.trackingNumber !== 'string') {
            return res.status(400).json({ ok: false, error: 'Invalid trackingNumber' });
          }
          const track = patch.trackingNumber.trim();
          if (track.length > 120) {
            return res.status(400).json({ ok: false, error: 'trackingNumber exceeds max length (120)' });
          }
          updates.push('tracking_number = ?');
          args.push(track);
          auditDetails.trackingNumber = track;
        }

        if (updates.length === 0) {
          return res.status(400).json({ ok: false, error: 'No valid order fields to update' });
        }

        const existingRes = await db.execute({
          sql: `SELECT order_id, status, tracking_number, telegram_id, delivery_json FROM orders WHERE order_id = ? LIMIT 1`,
          args: [idCheck.value]
        });
        if (existingRes.rows.length === 0) {
          return res.status(404).json({ ok: false, error: 'Заказ не найден' });
        }
        const existingOrder = existingRes.rows[0];

        args.push(idCheck.value);
        await db.execute({
          sql: `UPDATE orders SET ${updates.join(', ')} WHERE order_id = ?`,
          args
        });
        await bumpStaffVersion(db);
        await recordAuditLog(db, {
          actor,
          action: 'update_order',
          targetId: idCheck.value,
          details: auditDetails
        });

        let notifiedBuyer = false;
        const buyerTelegramId = Number(existingOrder.telegram_id) || 0;
        const nextStatus = patch.status !== undefined ? patch.status : existingOrder.status;
        const nextTrack =
          patch.trackingNumber !== undefined
            ? patch.trackingNumber.trim()
            : String(existingOrder.tracking_number || '').trim();
        const statusChanged =
          patch.status !== undefined && patch.status !== existingOrder.status;
        const trackingChanged =
          patch.trackingNumber !== undefined &&
          nextTrack !== String(existingOrder.tracking_number || '').trim() &&
          Boolean(nextTrack);

        const TOKEN = getBotToken();
        if (TOKEN && buyerTelegramId > 0 && (statusChanged || trackingChanged)) {
          try {
            const settings = await readSettings(db);
            const supportHandle = (settings.supportUsername || 'dybriansik').trim().replace(/^@+/, '');
            const delivery = safeJsonParse(existingOrder.delivery_json, {});
            const statusLabel = ORDER_STATUS_LABELS[nextStatus] || nextStatus;

            const lines = [
              `<b>Обновление заказа ${escapeHtml(idCheck.value)}</b>`,
              '',
              `Статус: <b>${escapeHtml(statusLabel)}</b>`
            ];
            if (nextTrack) {
              lines.push(`Трек-номер СДЭК: <code>${escapeHtml(nextTrack)}</code>`);
              if (delivery?.method !== 'pickup_blg') {
                lines.push(
                  `Отследить: https://www.cdek.ru/ru/tracking/?order_id=${encodeURIComponent(nextTrack)}`
                );
              }
            }
            lines.push('', `По вопросам: @${escapeHtml(supportHandle)}`);

            const tgRes = await fetch(`https://api.telegram.org/bot${TOKEN}/sendMessage`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                chat_id: buyerTelegramId,
                text: lines.join('\n'),
                parse_mode: 'HTML',
                disable_web_page_preview: true
              })
            });
            const tgData = await tgRes.json().catch(() => null);
            notifiedBuyer = Boolean(tgRes.ok && tgData?.ok);
          } catch (notifyErr) {
            console.warn('Order update Telegram notification failed:', notifyErr);
          }
        }

        return res.status(200).json({ ok: true, notifiedBuyer });
      }

      case 'delete_order': {
        if (!isOwner) return res.status(403).json({ ok: false, error: 'Owner permission required' });
        const idCheck = validateIdString(payload?.orderId, 'orderId');
        if (idCheck.error) {
          return res.status(400).json({ ok: false, error: idCheck.error });
        }
        await db.execute({
          sql: `DELETE FROM orders WHERE order_id = ?`,
          args: [idCheck.value]
        });
        await db.execute({
          sql: `DELETE FROM promo_redemptions WHERE order_id = ?`,
          args: [idCheck.value]
        }).catch(() => {});
        await bumpStaffVersion(db);
        await recordAuditLog(db, {
          actor,
          action: 'delete_order',
          targetId: idCheck.value
        });
        return res.status(200).json({ ok: true });
      }

      case 'add_promo': {
        if (!isOwner) return res.status(403).json({ ok: false, error: 'Owner permission required' });
        const check = validatePromoPayload(payload);
        if (check.error) {
          return res.status(400).json({ ok: false, error: check.error });
        }
        await db.execute({
          sql: `INSERT INTO promos (code, discount_percent, min_items, min_subtotal, max_uses, expires_at, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(code) DO UPDATE SET
                  discount_percent = excluded.discount_percent,
                  min_items = excluded.min_items,
                  min_subtotal = excluded.min_subtotal,
                  max_uses = excluded.max_uses,
                  expires_at = excluded.expires_at`,
          args: [
            check.value.code,
            check.value.discountPercent,
            check.value.minItems,
            check.value.minSubtotal,
            check.value.maxUses,
            check.value.expiresAt,
            check.value.createdAt
          ]
        });
        await bumpCatalogVersion(db);
        await recordAuditLog(db, {
          actor,
          action: 'add_promo',
          targetId: check.value.code,
          details: {
            discountPercent: check.value.discountPercent,
            minItems: check.value.minItems,
            minSubtotal: check.value.minSubtotal,
            maxUses: check.value.maxUses,
            expiresAt: check.value.expiresAt
          }
        });
        return res.status(200).json({ ok: true, promo: check.value });
      }

      case 'delete_promo': {
        if (!isOwner) return res.status(403).json({ ok: false, error: 'Owner permission required' });
        const cleanCode = String(payload?.code || '').trim().toUpperCase();
        if (!PROMO_CODE_RE.test(cleanCode)) {
          return res.status(400).json({ ok: false, error: 'Invalid promo code' });
        }
        await db.execute({
          sql: `DELETE FROM promos WHERE code = ?`,
          args: [cleanCode]
        });
        await db.execute({
          sql: `DELETE FROM promo_redemptions WHERE promo_code = ?`,
          args: [cleanCode]
        }).catch(() => {});
        await bumpCatalogVersion(db);
        await recordAuditLog(db, {
          actor,
          action: 'delete_promo',
          targetId: cleanCode
        });
        return res.status(200).json({ ok: true });
      }

      case 'save_settings': {
        if (!isOwner) return res.status(403).json({ ok: false, error: 'Owner permission required' });
        const check = validateSettingsPayload(payload);
        if (check.error) {
          return res.status(400).json({ ok: false, error: check.error });
        }
        const existingSettings = check.value.bannerImages === undefined ? await readSettings(db) : null;
        const nextSettings = {
          ...check.value,
          bannerImages:
            check.value.bannerImages !== undefined
              ? check.value.bannerImages
              : existingSettings?.bannerImages || []
        };
        await db.execute({
          sql: `INSERT INTO settings (key, value) VALUES ('main', ?)
                ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
          args: [JSON.stringify(nextSettings)]
        });
        await bumpCatalogVersion(db);
        await recordAuditLog(db, {
          actor,
          action: 'save_settings',
          targetId: 'main',
          details: {
            ...nextSettings,
            bannerImages: `${nextSettings.bannerImages.length} banner(s)`
          }
        });
        return res.status(200).json({ ok: true, settings: nextSettings });
      }

      case 'import_backup': {
        if (!isOwner) return res.status(403).json({ ok: false, error: 'Owner permission required' });
        if (!isPlainObject(payload)) {
          return res.status(400).json({ ok: false, error: 'Invalid backup payload' });
        }

        const statements = [];
        const counts = {};

        if (payload.products !== undefined) {
          if (!Array.isArray(payload.products) || payload.products.length > MAX_BACKUP_PRODUCTS) {
            return res.status(400).json({
              ok: false,
              error: `Invalid or oversized products array (max ${MAX_BACKUP_PRODUCTS})`
            });
          }
          const validatedProducts = [];
          for (const p of payload.products) {
            const check = validateProductPayload(p);
            if (check.error) {
              return res.status(400).json({ ok: false, error: `Backup product error: ${check.error}` });
            }
            validatedProducts.push(check.value);
          }
          statements.push(`DELETE FROM products`);
          for (const p of validatedProducts) {
            statements.push(buildProductStatement(p));
          }
          counts.products = validatedProducts.length;
        }

        if (payload.infoItems !== undefined) {
          if (!Array.isArray(payload.infoItems) || payload.infoItems.length > MAX_BACKUP_INFO) {
            return res.status(400).json({
              ok: false,
              error: `Invalid or oversized infoItems array (max ${MAX_BACKUP_INFO})`
            });
          }
          const validatedInfo = [];
          for (const item of payload.infoItems) {
            const check = validateInfoPayload(item);
            if (check.error) {
              return res.status(400).json({ ok: false, error: `Backup info error: ${check.error}` });
            }
            validatedInfo.push(check.value);
          }
          statements.push(`DELETE FROM info_items`);
          for (const item of validatedInfo) {
            statements.push(buildInfoStatement(item));
          }
          counts.infoItems = validatedInfo.length;
        }

        if (payload.orders !== undefined) {
          if (!Array.isArray(payload.orders) || payload.orders.length > MAX_BACKUP_ORDERS) {
            return res.status(400).json({
              ok: false,
              error: `Invalid or oversized orders array (max ${MAX_BACKUP_ORDERS})`
            });
          }
          const validatedOrders = [];
          for (const o of payload.orders) {
            const check = validateBackupOrder(o);
            if (check.error) {
              return res.status(400).json({ ok: false, error: `Backup order error: ${check.error}` });
            }
            validatedOrders.push(check.value);
          }
          statements.push(`DELETE FROM orders`);
          for (const o of validatedOrders) {
            statements.push(buildOrderStatement(o));
          }
          counts.orders = validatedOrders.length;
        }

        if (payload.promos !== undefined) {
          if (!Array.isArray(payload.promos) || payload.promos.length > MAX_BACKUP_PROMOS) {
            return res.status(400).json({
              ok: false,
              error: `Invalid or oversized promos array (max ${MAX_BACKUP_PROMOS})`
            });
          }
          const validatedPromos = [];
          for (const pr of payload.promos) {
            const check = validatePromoPayload(pr);
            if (check.error) {
              return res.status(400).json({ ok: false, error: `Backup promo error: ${check.error}` });
            }
            validatedPromos.push(check.value);
          }
          statements.push(`DELETE FROM promos`);
          for (const pr of validatedPromos) {
            statements.push({
              sql: `INSERT INTO promos (code, discount_percent, min_items, min_subtotal, max_uses, expires_at, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?)`,
              args: [
                pr.code,
                pr.discountPercent,
                pr.minItems,
                pr.minSubtotal,
                pr.maxUses,
                pr.expiresAt,
                pr.createdAt
              ]
            });
          }
          counts.promos = validatedPromos.length;
        }

        if (payload.settings !== undefined) {
          const check = validateSettingsPayload(payload.settings);
          if (check.error) {
            return res.status(400).json({ ok: false, error: `Backup settings error: ${check.error}` });
          }
          const importedSettings = {
            ...check.value,
            bannerImages: check.value.bannerImages !== undefined ? check.value.bannerImages : []
          };
          statements.push({
            sql: `INSERT INTO settings (key, value) VALUES ('main', ?)
                  ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
            args: [JSON.stringify(importedSettings)]
          });
          counts.settingsUpdated = true;
        }

        if (statements.length > 0) {
          await db.batch(statements, 'write');
        }
        await bumpCatalogVersion(db);
        await recordAuditLog(db, {
          actor,
          action: 'import_backup',
          targetId: 'backup',
          details: counts
        });
        return res.status(200).json({ ok: true });
      }

      case 'save_accounting': {
        const check = validateAccountingPayload(payload, actor);
        if (check.error) {
          return res.status(400).json({ ok: false, error: check.error });
        }
        await db.execute(buildAccountingStatement(check.value));
        await bumpStaffVersion(db);
        await recordAuditLog(db, {
          actor,
          action: 'save_accounting',
          targetId: check.value.id,
          details: {
            source: check.value.source,
            buyoutType: check.value.buyoutType,
            title: check.value.title,
            yuanPrice: check.value.yuanPrice,
            yuanRate: check.value.yuanRate,
            clientPaid: check.value.clientPaid,
            deliveryCost: check.value.deliveryCost,
            deliveryPaid: check.value.deliveryPaid
          }
        });
        return res.status(200).json({ ok: true, entry: check.value });
      }

      case 'delete_accounting': {
        const idCheck = validateIdString(payload?.entryId, 'entryId');
        if (idCheck.error) {
          return res.status(400).json({ ok: false, error: idCheck.error });
        }
        await db.execute({
          sql: `DELETE FROM accounting_entries WHERE id = ?`,
          args: [idCheck.value]
        });
        await bumpStaffVersion(db);
        await recordAuditLog(db, {
          actor,
          action: 'delete_accounting',
          targetId: idCheck.value
        });
        return res.status(200).json({ ok: true });
      }

      default:
        return res.status(400).json({ ok: false, error: `Unknown action: ${action}` });
    }
  } catch (err) {
    console.error('Admin API error:', err);
    return res.status(500).json({ ok: false, error: formatTursoError(err) });
  }
}
