// Turso (libSQL / Serverless SQLite) client & schema helpers for SCREDTRES
import crypto from 'node:crypto';
import { createClient } from '@libsql/client/web';
import { SEED_PRODUCTS } from '../src/data/seedProducts.js';
import { DEFAULT_INFO_ITEMS } from '../src/data/info.js';

const SEED_MARKER_KEY = 'seed_scredtres_20251015_v2';

export const ALLOWED_CATEGORIES = [
  'hoodies',
  'tees',
  'longsleeves',
  'pants',
  'outerwear',
  'footwear',
  'bags',
  'accessories'
];

export const ALLOWED_ORDER_STATUSES = [
  'new',
  'buying_china',
  'shipping_china',
  'cdek_rf',
  'completed',
  'cancelled'
];

export const ORDER_STATUS_LABELS = {
  new: 'Новый заказ',
  buying_china: 'Выкупается в Китае',
  shipping_china: 'В пути из Китая',
  cdek_rf: 'Передан в СДЭК',
  completed: 'Выполнен',
  cancelled: 'Отменен'
};

export const ALLOWED_DELIVERY_METHODS = ['cdek_pvz', 'pickup_blg'];

export const ALLOWED_PAYMENT_METHODS = ['sbp_card', 'crypto', 'manager'];

export const DELIVERY_METHOD_LABELS = {
  cdek_pvz: 'СДЭК ПВЗ',
  pickup_blg: 'Благовещенск (забрать лично)',
  cdek_courier: 'Курьер',
  post_ru: 'Почта'
};

export const PAYMENT_METHOD_LABELS = {
  sbp_card: 'СБП / Карта РФ',
  crypto: 'USDT (TRC-20)',
  manager: 'Через менеджера',
  stars: 'Telegram Stars'
};

export const DEFAULT_SETTINGS = {
  freeShippingThreshold: 15000,
  standardShippingCost: 490,
  supportUsername: 'dybriansik',
  ownerUsername: 'dybriansik',
  chinaDeliveryNote: 'Одежда и обувь в наличии и под заказ из Китая',
  bannerImages: []
};

const MAX_HTTP_URL_LENGTH = 2048;
const MAX_DATA_URL_LENGTH = 2000000;
const RASTER_DATA_URL_RE = /^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/i;

let cachedClient = null;
let cachedKey = '';
let schemaPromise = null;

function cleanEnvValue(raw, keyNames = []) {
  let value = (raw || '').trim();
  for (const key of keyNames) {
    if (value.startsWith(`${key}=`)) {
      value = value.slice(key.length + 1).trim();
    }
  }
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    value = value.slice(1, -1).trim();
  }
  return value;
}

export function getTursoConfig() {
  const url = cleanEnvValue(
    process.env.TURSO_DATABASE_URL || process.env.LIBSQL_DATABASE_URL,
    ['TURSO_DATABASE_URL', 'LIBSQL_DATABASE_URL']
  ).replace(/\/+$/, '');

  let authToken = cleanEnvValue(
    process.env.TURSO_AUTH_TOKEN || process.env.LIBSQL_AUTH_TOKEN,
    ['TURSO_AUTH_TOKEN', 'LIBSQL_AUTH_TOKEN']
  );
  if (/^Bearer\s+/i.test(authToken)) {
    authToken = authToken.replace(/^Bearer\s+/i, '').trim();
  }
  authToken = authToken.replace(/\s+/g, '');

  return { url, authToken };
}

export function formatTursoError(err) {
  const msg = String(err?.message || '');
  if (err) {
    console.error('Turso database error:', err);
  }
  if (/\b401\b|unauthorized/i.test(msg)) {
    return 'Ошибка авторизации базы данных: проверьте TURSO_AUTH_TOKEN';
  }
  return 'Ошибка подключения к базе данных';
}

export function sanitizeImageUrl(url) {
  if (typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (/[\u0000-\u001F\u007F]/.test(trimmed)) return '';

  // Allow strictly safe relative paths starting with '/' (not '//' or '/\') or './'
  if (trimmed.startsWith('/') || trimmed.startsWith('./')) {
    if (trimmed.startsWith('//') || trimmed.startsWith('/\\')) return '';
    if (trimmed.length > MAX_HTTP_URL_LENGTH) return '';
    return trimmed;
  }

  const lower = trimmed.toLowerCase();
  if (lower.startsWith('data:')) {
    if (trimmed.length > MAX_DATA_URL_LENGTH) return '';
    return RASTER_DATA_URL_RE.test(trimmed) ? trimmed : '';
  }

  if (lower.startsWith('javascript:') || lower.startsWith('vbscript:')) {
    return '';
  }

  if (trimmed.length > MAX_HTTP_URL_LENGTH) return '';
  try {
    const parsed = new URL(trimmed);
    if ((parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.hostname) {
      return trimmed;
    }
  } catch {
    return '';
  }
  return '';
}

export function sanitizeImagesArray(arr, maxCount = 10) {
  if (!Array.isArray(arr)) return [];
  const parsedMax = Number(maxCount);
  const limit = Number.isFinite(parsedMax) ? Math.max(0, Math.floor(parsedMax)) : 10;
  const out = [];
  for (const item of arr) {
    if (out.length >= limit) break;
    const clean = sanitizeImageUrl(item);
    if (clean) out.push(clean);
  }
  return out;
}

export function isTursoConfigured() {
  const { url, authToken } = getTursoConfig();
  return Boolean(url && authToken);
}

export async function getTursoDb() {
  const { url, authToken } = getTursoConfig();
  if (!url || !authToken) {
    throw new Error('Turso credentials are not configured');
  }

  const key = `${url}::${authToken.slice(0, 8)}`;
  if (!cachedClient || cachedKey !== key) {
    cachedClient = createClient({ url, authToken });
    cachedKey = key;
    schemaPromise = null;
  }

  if (!schemaPromise) {
    schemaPromise = ensureSchema(cachedClient).catch((err) => {
      schemaPromise = null;
      throw err;
    });
  }
  await schemaPromise;

  return cachedClient;
}

const SCHEMA_VERSION_KEY = 'schema_v22_ready';

async function ensureSchema(db) {
  try {
    const fastRes = await db.execute({
      sql: `SELECT value FROM settings WHERE key = ? LIMIT 1`,
      args: [SCHEMA_VERSION_KEY]
    });
    if (fastRes.rows.length > 0) {
      return;
    }
  } catch {
    // Fresh DB without settings table yet — proceed with full initialization
  }

  await db.executeMultiple(`
    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      brand TEXT DEFAULT '',
      category TEXT NOT NULL DEFAULT 'hoodies',
      availability TEXT NOT NULL DEFAULT 'pre_order',
      delivery_days TEXT DEFAULT '',
      price INTEGER NOT NULL,
      old_price INTEGER,
      sizes_json TEXT NOT NULL DEFAULT '["ONE SIZE"]',
      images_json TEXT NOT NULL DEFAULT '[]',
      description TEXT DEFAULT '',
      details_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS info_items (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS orders (
      order_id TEXT PRIMARY KEY,
      timestamp TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'new',
      tracking_number TEXT DEFAULT '',
      telegram_id INTEGER DEFAULT 0,
      customer_json TEXT NOT NULL,
      delivery_json TEXT NOT NULL,
      payment_method TEXT DEFAULT 'sbp_card',
      comment TEXT DEFAULT '',
      items_json TEXT NOT NULL,
      pricing_json TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS promos (
      code TEXT PRIMARY KEY,
      discount_percent INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      timestamp TEXT NOT NULL,
      actor_id INTEGER DEFAULT 0,
      actor_username TEXT DEFAULT '',
      actor_role TEXT DEFAULT '',
      action TEXT NOT NULL,
      target_id TEXT DEFAULT '',
      details_json TEXT DEFAULT '{}'
    );
    CREATE TABLE IF NOT EXISTS cdek_pvz_cache (
      cache_key TEXT PRIMARY KEY,
      city TEXT NOT NULL DEFAULT '',
      center_lat REAL NOT NULL DEFAULT 0,
      center_lon REAL NOT NULL DEFAULT 0,
      points_json TEXT NOT NULL DEFAULT '[]',
      source TEXT NOT NULL DEFAULT 'overpass',
      updated_at INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS rate_limits (
      key TEXT PRIMARY KEY,
      count INTEGER NOT NULL,
      reset_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS product_stats (
      product_id TEXT PRIMARY KEY,
      views INTEGER NOT NULL DEFAULT 0,
      cart_adds INTEGER NOT NULL DEFAULT 0,
      fav_adds INTEGER NOT NULL DEFAULT 0,
      likes_count INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS product_likes (
      product_id TEXT NOT NULL,
      actor_key TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (product_id, actor_key)
    );
    CREATE TABLE IF NOT EXISTS promo_redemptions (
      promo_code TEXT NOT NULL,
      user_id INTEGER NOT NULL,
      order_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (promo_code, user_id)
    );
    CREATE TABLE IF NOT EXISTS accounting_entries (
      id TEXT PRIMARY KEY,
      order_id TEXT DEFAULT '',
      source TEXT NOT NULL DEFAULT 'manual',
      buyout_type TEXT NOT NULL DEFAULT 'with_delivery',
      title TEXT NOT NULL,
      item_details TEXT DEFAULT '',
      customer_info TEXT DEFAULT '',
      yuan_price REAL NOT NULL DEFAULT 0,
      yuan_rate REAL NOT NULL DEFAULT 0,
      client_paid REAL NOT NULL DEFAULT 0,
      delivery_cost REAL NOT NULL DEFAULT 0,
      delivery_paid INTEGER NOT NULL DEFAULT 0,
      include_delivery INTEGER NOT NULL DEFAULT 1,
      note TEXT DEFAULT '',
      created_by TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);

  // Non-destructive column upgrades for existing Turso databases
  const alterStatements = [
    `ALTER TABLE orders ADD COLUMN idempotency_key TEXT`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_idempotency ON orders(idempotency_key) WHERE idempotency_key IS NOT NULL`,
    `ALTER TABLE promos ADD COLUMN max_uses INTEGER`,
    `ALTER TABLE promos ADD COLUMN used_count INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE promos ADD COLUMN expires_at TEXT`,
    `ALTER TABLE promos ADD COLUMN min_subtotal INTEGER`,
    `ALTER TABLE promos ADD COLUMN min_items INTEGER`,
    `ALTER TABLE products ADD COLUMN size_stock_json TEXT NOT NULL DEFAULT '{}'`,
    `ALTER TABLE accounting_entries ADD COLUMN source TEXT NOT NULL DEFAULT 'manual'`,
    `ALTER TABLE accounting_entries ADD COLUMN buyout_type TEXT NOT NULL DEFAULT 'with_delivery'`,
    `ALTER TABLE accounting_entries ADD COLUMN item_details TEXT DEFAULT ''`,
    `ALTER TABLE accounting_entries ADD COLUMN customer_info TEXT DEFAULT ''`,
    `ALTER TABLE accounting_entries ADD COLUMN delivery_paid INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE product_stats ADD COLUMN likes_count INTEGER NOT NULL DEFAULT 0`,
    `CREATE INDEX IF NOT EXISTS idx_orders_telegram_id ON orders(telegram_id)`,
    `CREATE INDEX IF NOT EXISTS idx_orders_timestamp ON orders(timestamp DESC)`,
    `CREATE INDEX IF NOT EXISTS idx_products_created_at ON products(created_at DESC)`,
    `CREATE INDEX IF NOT EXISTS idx_rate_limits_reset_at ON rate_limits(reset_at)`,
    `CREATE INDEX IF NOT EXISTS idx_accounting_created_at ON accounting_entries(created_at DESC)`,
    `CREATE INDEX IF NOT EXISTS idx_promo_redemptions_user ON promo_redemptions(user_id)`
  ];
  for (const sql of alterStatements) {
    try {
      await db.execute(sql);
    } catch {
      // Column already exists
    }
  }

  await db.execute({
    sql: `INSERT OR IGNORE INTO settings (key, value) VALUES ('main', ?)`,
    args: [JSON.stringify(DEFAULT_SETTINGS)]
  });

  // One-time catalog wipe requested by owner
  const clearCatalogKey = 'clear_catalog_v1';
  const clearRes = await db.execute({
    sql: `SELECT value FROM settings WHERE key = ? LIMIT 1`,
    args: [clearCatalogKey]
  });
  if (clearRes.rows.length === 0) {
    await db.execute(`DELETE FROM products`);
    await db.execute({
      sql: `INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)`,
      args: [clearCatalogKey, JSON.stringify({ clearedAt: new Date().toISOString() })]
    });
  }

  // One-time test orders wipe requested before launch
  const clearOrdersKey = 'clear_test_orders_v1';
  const clearOrdersRes = await db.execute({
    sql: `SELECT value FROM settings WHERE key = ? LIMIT 1`,
    args: [clearOrdersKey]
  });
  if (clearOrdersRes.rows.length === 0) {
    await db.execute(`DELETE FROM orders`);
    await db.execute({
      sql: `INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)`,
      args: [clearOrdersKey, JSON.stringify({ clearedAt: new Date().toISOString() })]
    });
  }

  // One-time update of product delivery timeframe to 7-15 дней из Китая
  const deliveryMigKey = 'update_delivery_days_7_15_v1';
  const deliveryMigRes = await db.execute({
    sql: `SELECT value FROM settings WHERE key = ? LIMIT 1`,
    args: [deliveryMigKey]
  });
  if (deliveryMigRes.rows.length === 0) {
    await db.execute(
      `UPDATE products SET delivery_days = '7-15 дней', details_json = REPLACE(REPLACE(details_json, '14–21 день', '7-15 дней'), '14-21 день', '7-15 дней')`
    );
    await db.execute({
      sql: `INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)`,
      args: [deliveryMigKey, JSON.stringify({ updatedAt: new Date().toISOString() })]
    });
  }

  // One-time recategorization & title cleanup for imported catalog items
  const recatKey = 'recategorize_catalog_v1';
  const recatRes = await db.execute({
    sql: `SELECT value FROM settings WHERE key = ? LIMIT 1`,
    args: [recatKey]
  });
  if (recatRes.rows.length === 0 && Array.isArray(SEED_PRODUCTS) && SEED_PRODUCTS.length > 0) {
    const CHUNK = 80;
    for (let i = 0; i < SEED_PRODUCTS.length; i += CHUNK) {
      const stmts = SEED_PRODUCTS.slice(i, i + CHUNK).map((p) => ({
        sql: `UPDATE products SET category = ?, name = ? WHERE id = ?`,
        args: [p.category, p.name, p.id]
      }));
      await db.batch(stmts, 'write');
    }
    await db.execute({
      sql: `INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)`,
      args: [recatKey, JSON.stringify({ updatedAt: new Date().toISOString() })]
    });
  }

  // One-time brand normalization: unify NN / No Name products under brand "NN"
  const nnBrandKey = 'assign_nn_brand_v1';
  const nnBrandRes = await db.execute({
    sql: `SELECT value FROM settings WHERE key = ? LIMIT 1`,
    args: [nnBrandKey]
  });
  if (nnBrandRes.rows.length === 0) {
    const prodRows = await db.execute(`SELECT id, name, brand FROM products`);
    const nnUpdates = [];
    for (const row of prodRows.rows) {
      const combined = `${row.name || ''} ${row.brand || ''}`;
      if (/\bnn\b|\bno\s*name\b/i.test(combined) && row.brand !== 'NN') {
        nnUpdates.push({
          sql: `UPDATE products SET brand = 'NN' WHERE id = ?`,
          args: [row.id]
        });
      }
    }
    const CHUNK = 80;
    for (let i = 0; i < nnUpdates.length; i += CHUNK) {
      await db.batch(nnUpdates.slice(i, i + CHUNK), 'write');
    }
    await db.execute({
      sql: `INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)`,
      args: [nnBrandKey, JSON.stringify({ updatedCount: nnUpdates.length, updatedAt: new Date().toISOString() })]
    });
  }

  // One-time cleanup of marketplace copy & ensuring owner/support handle is dybriansik
  const handleMigKey = 'restore_owner_dybriansik_v1';
  const handleMigRes = await db.execute({
    sql: `SELECT value FROM settings WHERE key = ? LIMIT 1`,
    args: [handleMigKey]
  });
  if (handleMigRes.rows.length === 0) {
    const mainRes = await db.execute({
      sql: `SELECT value FROM settings WHERE key = 'main' LIMIT 1`
    });
    if (mainRes.rows.length > 0) {
      const current = safeJsonParse(mainRes.rows[0].value, {});
      const next = { ...DEFAULT_SETTINGS, ...current };
      if (!next.supportUsername || next.supportUsername.toLowerCase() === 'broknboyzclub') {
        next.supportUsername = 'dybriansik';
      }
      if (!next.ownerUsername || next.ownerUsername.toLowerCase() === 'broknboyzclub') {
        next.ownerUsername = 'dybriansik';
      }
      if (
        !next.chinaDeliveryNote ||
        /poizon|taobao|1688|dewu|оригинальн|выкуп/i.test(next.chinaDeliveryNote)
      ) {
        next.chinaDeliveryNote = DEFAULT_SETTINGS.chinaDeliveryNote;
      }
      await db.execute({
        sql: `UPDATE settings SET value = ? WHERE key = 'main'`,
        args: [JSON.stringify(next)]
      });
    }
    await db.execute({
      sql: `INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)`,
      args: [handleMigKey, JSON.stringify({ migratedAt: new Date().toISOString() })]
    });
  }

  await ensureSeededCatalog(db);

  // Seed default FAQ / info blocks once if not yet seeded
  const infoSeedKey = 'seed_info_v1';
  const infoSeedRes = await db.execute({
    sql: `SELECT value FROM settings WHERE key = ? LIMIT 1`,
    args: [infoSeedKey]
  });
  if (infoSeedRes.rows.length === 0) {
    const infoStmts = DEFAULT_INFO_ITEMS.map((item) => ({
      sql: `INSERT OR IGNORE INTO info_items (id, title, content, updated_at) VALUES (?, ?, ?, ?)`,
      args: [item.id, item.title, item.content, item.updatedAt]
    }));
    if (infoStmts.length > 0) {
      await db.batch(infoStmts, 'write');
    }
    await db.execute({
      sql: `INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)`,
      args: [infoSeedKey, JSON.stringify({ seededCount: DEFAULT_INFO_ITEMS.length, seededAt: new Date().toISOString() })]
    });
  } else {
    const updatedDeliveryInfo = DEFAULT_INFO_ITEMS.find((i) => i.id === 'info-delivery');
    if (updatedDeliveryInfo) {
      await db.execute({
        sql: `UPDATE info_items SET content = ? WHERE id = 'info-delivery' AND content LIKE '%бесплатно%'`,
        args: [updatedDeliveryInfo.content]
      });
    }
    const updatedReturnsInfo = DEFAULT_INFO_ITEMS.find((i) => i.id === 'info-returns');
    if (updatedReturnsInfo) {
      await db.execute({
        sql: `UPDATE info_items SET content = ? WHERE id = 'info-returns' AND content LIKE '%не подлежат%'`,
        args: [updatedReturnsInfo.content]
      });
    }
  }

  await bumpCatalogVersion(db);

  await db.execute({
    sql: `INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)`,
    args: [SCHEMA_VERSION_KEY, JSON.stringify({ readyAt: new Date().toISOString() })]
  });
}

export async function ensureSeededCatalog(db, seedProducts = SEED_PRODUCTS) {
  if (!Array.isArray(seedProducts) || seedProducts.length === 0) return false;
  const markerRes = await db.execute({
    sql: `SELECT value FROM settings WHERE key = ? LIMIT 1`,
    args: [SEED_MARKER_KEY]
  });
  if (markerRes.rows.length > 0) {
    if (seedProducts === SEED_PRODUCTS) {
      const fixKey = 'seed_scredtres_882_fix981';
      const fixRes = await db.execute({
        sql: `SELECT value FROM settings WHERE key = ? LIMIT 1`,
        args: [fixKey]
      });
      if (fixRes.rows.length === 0) {
        await db.execute({
          sql: `UPDATE products SET name = 'LETTER FROM DARKNESS' WHERE id = 'tg-981' AND name = 'Danya Dybriansik'`
        });
        await db.execute({
          sql: `INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)`,
          args: [fixKey, JSON.stringify({ fixedAt: new Date().toISOString() })]
        });
      }
    }
    return false;
  }

  const CHUNK_SIZE = 80;
  for (let i = 0; i < seedProducts.length; i += CHUNK_SIZE) {
    const chunk = seedProducts.slice(i, i + CHUNK_SIZE);
    const stmts = chunk.map((p) => buildProductStatement(p, { ignoreConflict: true }));
    if (stmts.length > 0) {
      await db.batch(stmts, 'write');
    }
  }

  await db.execute({
    sql: `INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)`,
    args: [
      SEED_MARKER_KEY,
      JSON.stringify({ seededCount: seedProducts.length, seededAt: new Date().toISOString() })
    ]
  });
  return true;
}

export async function recordAuditLog(db, { actor, action, targetId = '', details = {} } = {}) {
  if (!db || typeof db.execute !== 'function') return;
  const actorId = Number(actor?.id ?? actor?.user?.id) || 0;
  const actorUsername = String(actor?.username ?? actor?.user?.username ?? '').slice(0, 64);
  const actorRole = String(actor?.role ?? '').slice(0, 32);
  let detailsJson = '{}';
  try {
    detailsJson = JSON.stringify(details ?? {});
  } catch {
    detailsJson = '{}';
  }
  if (detailsJson.length > 4000) {
    detailsJson = JSON.stringify({ truncated: true });
  }

  try {
    await db.execute({
      sql: `INSERT INTO audit_logs (
        id, timestamp, actor_id, actor_username, actor_role, action, target_id, details_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        crypto.randomUUID(),
        new Date().toISOString(),
        actorId,
        actorUsername,
        actorRole,
        String(action || 'unknown').slice(0, 64),
        String(targetId || '').slice(0, 128),
        detailsJson
      ]
    });
  } catch (err) {
    console.error('Audit log insert failed:', err);
  }
}

export function safeJsonParse(raw, fallback) {
  if (!raw || typeof raw !== 'string') return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function sanitizeSizeStock(raw, allowedSizes = null) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const allowedSet = Array.isArray(allowedSizes) && allowedSizes.length > 0 ? new Set(allowedSizes) : null;
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    const size = String(k ?? '').trim().slice(0, 40);
    if (!size) continue;
    if (allowedSet && !allowedSet.has(size)) continue;
    if (v === '' || v === null || v === undefined) continue;
    const num = Number(v);
    if (!Number.isFinite(num) || num < 0) continue;
    out[size] = Math.min(9999, Math.floor(num));
  }
  return out;
}

export function mapProductRow(row) {
  const sizes = safeJsonParse(row.sizes_json, ['ONE SIZE']);
  const availability = row.availability === 'in_stock' ? 'in_stock' : 'pre_order';
  return {
    id: row.id,
    name: row.name,
    brand: row.brand || '',
    category: ALLOWED_CATEGORIES.includes(row.category) ? row.category : 'hoodies',
    availability,
    deliveryDays: row.delivery_days || '',
    price: Number(row.price) || 0,
    oldPrice: row.old_price !== null && row.old_price !== undefined ? Number(row.old_price) : null,
    sizes,
    sizeStock:
      availability === 'in_stock'
        ? sanitizeSizeStock(safeJsonParse(row.size_stock_json, {}), sizes)
        : {},
    images: sanitizeImagesArray(safeJsonParse(row.images_json, []), 10),
    description: row.description || '',
    details: safeJsonParse(row.details_json, []),
    createdAt: row.created_at
  };
}

export function mapInfoRow(row) {
  return {
    id: row.id,
    title: row.title,
    content: row.content,
    updatedAt: row.updated_at
  };
}

export function mapOrderRow(row) {
  return {
    orderId: row.order_id,
    timestamp: row.timestamp,
    status: row.status || 'new',
    trackingNumber: row.tracking_number || '',
    customer: safeJsonParse(row.customer_json, {}),
    delivery: safeJsonParse(row.delivery_json, {}),
    paymentMethod: row.payment_method || 'sbp_card',
    comment: row.comment || '',
    items: safeJsonParse(row.items_json, []),
    pricing: safeJsonParse(row.pricing_json, { subtotal: 0, discount: 0, shipping: 0, total: 0 })
  };
}

export function mapPromoRow(row) {
  return {
    code: row.code,
    discountPercent: Number(row.discount_percent) || 0,
    minItems: row.min_items !== undefined && row.min_items !== null ? Number(row.min_items) : null,
    minSubtotal:
      row.min_subtotal !== undefined && row.min_subtotal !== null ? Number(row.min_subtotal) : null,
    maxUses: row.max_uses !== undefined && row.max_uses !== null ? Number(row.max_uses) : null,
    usedCount: Number(row.used_count) || 0,
    expiresAt: row.expires_at || null,
    createdAt: row.created_at
  };
}

export async function readSettings(db) {
  const res = await db.execute({
    sql: `SELECT value FROM settings WHERE key = 'main' LIMIT 1`,
    args: []
  });
  const stored = safeJsonParse(res.rows[0]?.value, {});
  const safeStored = stored && typeof stored === 'object' && !Array.isArray(stored) ? stored : {};
  return {
    freeShippingThreshold:
      typeof safeStored.freeShippingThreshold === 'number' && Number.isFinite(safeStored.freeShippingThreshold)
        ? safeStored.freeShippingThreshold
        : DEFAULT_SETTINGS.freeShippingThreshold,
    standardShippingCost:
      typeof safeStored.standardShippingCost === 'number' && Number.isFinite(safeStored.standardShippingCost)
        ? safeStored.standardShippingCost
        : DEFAULT_SETTINGS.standardShippingCost,
    supportUsername:
      typeof safeStored.supportUsername === 'string' && safeStored.supportUsername.trim()
        ? safeStored.supportUsername.trim()
        : DEFAULT_SETTINGS.supportUsername,
    ownerUsername:
      typeof safeStored.ownerUsername === 'string' && safeStored.ownerUsername.trim()
        ? safeStored.ownerUsername.trim()
        : DEFAULT_SETTINGS.ownerUsername,
    chinaDeliveryNote:
      typeof safeStored.chinaDeliveryNote === 'string'
        ? safeStored.chinaDeliveryNote
        : DEFAULT_SETTINGS.chinaDeliveryNote,
    bannerImages: sanitizeImagesArray(safeStored.bannerImages, 8)
  };
}

export function buildProductStatement(p, { ignoreConflict = false } = {}) {
  const price = Math.max(0, Math.round(Number(p.price) || 0));
  const rawOld = p.oldPrice ? Math.round(Number(p.oldPrice)) : null;
  const oldPrice = rawOld && rawOld > price ? rawOld : null;
  const category = ALLOWED_CATEGORIES.includes(p.category) ? p.category : 'hoodies';
  const cleanImages = sanitizeImagesArray(p.images, 10);
  const cleanSizes = Array.isArray(p.sizes)
    ? Array.from(new Set(p.sizes.map((s) => String(s ?? '').trim()).filter(Boolean))).slice(0, 20)
    : [];
  const cleanDetails = Array.isArray(p.details)
    ? p.details.map((d) => String(d ?? '').trim().slice(0, 200)).filter(Boolean).slice(0, 30)
    : [];

  const availability = p.availability === 'in_stock' ? 'in_stock' : 'pre_order';
  const finalSizes = cleanSizes.length ? cleanSizes : ['ONE SIZE'];
  const cleanSizeStock = availability === 'in_stock' ? sanitizeSizeStock(p.sizeStock, finalSizes) : {};

  const insertHead = ignoreConflict
    ? `INSERT OR IGNORE INTO products (
      id, name, brand, category, availability, delivery_days,
      price, old_price, sizes_json, size_stock_json, images_json, description, details_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    : `INSERT INTO products (
      id, name, brand, category, availability, delivery_days,
      price, old_price, sizes_json, size_stock_json, images_json, description, details_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      brand = excluded.brand,
      category = excluded.category,
      availability = excluded.availability,
      delivery_days = excluded.delivery_days,
      price = excluded.price,
      old_price = excluded.old_price,
      sizes_json = excluded.sizes_json,
      size_stock_json = excluded.size_stock_json,
      images_json = excluded.images_json,
      description = excluded.description,
      details_json = excluded.details_json`;

  return {
    sql: insertHead,
    args: [
      String(p.id),
      String(p.name || '').trim().slice(0, 160),
      String(p.brand || '').trim().slice(0, 80),
      category,
      availability,
      String(p.deliveryDays || '').trim().slice(0, 80),
      price,
      oldPrice,
      JSON.stringify(finalSizes),
      JSON.stringify(cleanSizeStock),
      JSON.stringify(cleanImages),
      String(p.description || '').trim().slice(0, 4000),
      JSON.stringify(cleanDetails),
      p.createdAt || new Date().toISOString()
    ]
  };
}

export function buildInfoStatement(item) {
  return {
    sql: `INSERT INTO info_items (id, title, content, updated_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      title = excluded.title,
      content = excluded.content,
      updated_at = excluded.updated_at`,
    args: [
      String(item.id),
      String(item.title || '').trim().slice(0, 160),
      String(item.content || '').trim().slice(0, 8000),
      item.updatedAt || new Date().toISOString()
    ]
  };
}

export function mapAccountingRow(row) {
  const source = row.source === 'from_bot' ? 'from_bot' : row.order_id ? 'from_bot' : 'manual';
  const buyoutType =
    row.buyout_type === 'without_delivery' || row.buyout_type === 'with_delivery'
      ? row.buyout_type
      : Number(row.include_delivery) === 0
      ? 'without_delivery'
      : 'with_delivery';
  const deliveryCost = buyoutType === 'with_delivery' ? Math.max(0, Number(row.delivery_cost) || 0) : 0;

  return {
    id: row.id,
    orderId: row.order_id || '',
    source,
    buyoutType,
    title: row.title || '',
    itemDetails: row.item_details || '',
    customerInfo: row.customer_info || '',
    yuanPrice: Math.max(0, Number(row.yuan_price) || 0),
    yuanRate: Math.max(0, Number(row.yuan_rate) || 0),
    clientPaid: Math.max(0, Number(row.client_paid) || 0),
    deliveryCost,
    deliveryPaid: Number(row.delivery_paid) === 1,
    note: row.note || '',
    createdBy: row.created_by || '',
    createdAt: row.created_at || '',
    updatedAt: row.updated_at || ''
  };
}

export function buildAccountingStatement(entry, { ignoreConflict = false } = {}) {
  const now = new Date().toISOString();
  const source = entry.source === 'from_bot' ? 'from_bot' : 'manual';
  const buyoutType = entry.buyoutType === 'without_delivery' ? 'without_delivery' : 'with_delivery';
  const deliveryCost = buyoutType === 'with_delivery' ? Math.max(0, Number(entry.deliveryCost) || 0) : 0;
  const deliveryPaid = buyoutType === 'without_delivery' && entry.deliveryPaid ? 1 : 0;
  const includeDelivery = buyoutType === 'with_delivery' ? 1 : 0;

  const head = ignoreConflict
    ? `INSERT OR IGNORE INTO accounting_entries (
      id, order_id, source, buyout_type, title, item_details, customer_info,
      yuan_price, yuan_rate, client_paid, delivery_cost, delivery_paid,
      include_delivery, note, created_by, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    : `INSERT INTO accounting_entries (
      id, order_id, source, buyout_type, title, item_details, customer_info,
      yuan_price, yuan_rate, client_paid, delivery_cost, delivery_paid,
      include_delivery, note, created_by, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      order_id = excluded.order_id,
      source = excluded.source,
      buyout_type = excluded.buyout_type,
      title = excluded.title,
      item_details = excluded.item_details,
      customer_info = excluded.customer_info,
      yuan_price = excluded.yuan_price,
      yuan_rate = excluded.yuan_rate,
      client_paid = excluded.client_paid,
      delivery_cost = excluded.delivery_cost,
      delivery_paid = excluded.delivery_paid,
      include_delivery = excluded.include_delivery,
      note = excluded.note,
      updated_at = excluded.updated_at`;

  return {
    sql: head,
    args: [
      String(entry.id),
      String(entry.orderId || '').trim().slice(0, 100),
      source,
      buyoutType,
      String(entry.title || '').trim().slice(0, 180),
      String(entry.itemDetails || '').trim().slice(0, 1000),
      String(entry.customerInfo || '').trim().slice(0, 500),
      Math.max(0, Number(entry.yuanPrice) || 0),
      Math.max(0, Number(entry.yuanRate) || 0),
      Math.max(0, Number(entry.clientPaid) || 0),
      deliveryCost,
      deliveryPaid,
      includeDelivery,
      String(entry.note || '').trim().slice(0, 1000),
      String(entry.createdBy || '').trim().slice(0, 80),
      entry.createdAt || now,
      entry.updatedAt || now
    ]
  };
}

export function buildOrderStatement(order) {
  const status = ALLOWED_ORDER_STATUSES.includes(order.status) ? order.status : 'new';
  const paymentMethod = ALLOWED_PAYMENT_METHODS.includes(order.paymentMethod)
    ? order.paymentMethod
    : 'sbp_card';

  return {
    sql: `INSERT INTO orders (
      order_id, timestamp, status, tracking_number, telegram_id,
      customer_json, delivery_json, payment_method, comment, items_json, pricing_json, idempotency_key
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [
      String(order.orderId),
      order.timestamp || new Date().toISOString(),
      status,
      String(order.trackingNumber || '').slice(0, 120),
      Number(order.customer?.telegramId) || 0,
      JSON.stringify(order.customer || {}),
      JSON.stringify(order.delivery || {}),
      paymentMethod,
      String(order.comment || '').slice(0, 1000),
      JSON.stringify(Array.isArray(order.items) ? order.items : []),
      JSON.stringify(order.pricing || {}),
      typeof order.idempotencyKey === 'string' && order.idempotencyKey.trim()
        ? order.idempotencyKey.trim().slice(0, 64)
        : null
    ]
  };
}

export async function bumpStaffVersion(db) {
  if (!db) return null;
  const version = `s${Date.now().toString(36)}_${crypto.randomBytes(2).toString('hex')}`;
  try {
    await db.execute({
      sql: `INSERT INTO settings (key, value) VALUES ('staff_version', ?)
            ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      args: [version]
    });
    return version;
  } catch {
    return null;
  }
}

export async function bumpCatalogVersion(db) {
  if (!db) return null;
  const version = `v${Date.now().toString(36)}_${crypto.randomBytes(2).toString('hex')}`;
  const staffVersion = `s${Date.now().toString(36)}_${crypto.randomBytes(2).toString('hex')}`;
  try {
    await db.batch(
      [
        {
          sql: `INSERT INTO settings (key, value) VALUES ('catalog_version', ?)
                ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
          args: [version]
        },
        {
          sql: `INSERT INTO settings (key, value) VALUES ('staff_version', ?)
                ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
          args: [staffVersion]
        }
      ],
      'write'
    );
    return version;
  } catch {
    return null;
  }
}

export async function readCdekPvzCache(db, cacheKey, ttlMs = 7 * 24 * 60 * 60 * 1000) {
  if (!db || !cacheKey) return null;
  try {
    const res = await db.execute({
      sql: `SELECT city, center_lat, center_lon, points_json, source, updated_at FROM cdek_pvz_cache WHERE cache_key = ? LIMIT 1`,
      args: [String(cacheKey)]
    });
    if (res.rows.length === 0) return null;
    const row = res.rows[0];
    const updatedAt = Number(row.updated_at) || 0;
    if (!updatedAt || Date.now() - updatedAt > ttlMs) return null;
    const points = safeJsonParse(row.points_json, []);
    if (!Array.isArray(points) || points.length === 0) return null;
    return {
      city: String(row.city || ''),
      center: {
        lat: Number(row.center_lat) || points[0].lat,
        lon: Number(row.center_lon) || points[0].lon
      },
      points,
      source: String(row.source || 'overpass')
    };
  } catch {
    return null;
  }
}

export async function writeCdekPvzCache(db, { cacheKey, city = '', center, points, source = 'overpass' }) {
  if (!db || !cacheKey || !Array.isArray(points) || points.length === 0) return false;
  try {
    await db.execute({
      sql: `INSERT INTO cdek_pvz_cache (cache_key, city, center_lat, center_lon, points_json, source, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(cache_key) DO UPDATE SET
              city = excluded.city,
              center_lat = excluded.center_lat,
              center_lon = excluded.center_lon,
              points_json = excluded.points_json,
              source = excluded.source,
              updated_at = excluded.updated_at`,
      args: [
        String(cacheKey),
        String(city || '').slice(0, 80),
        Number(center?.lat) || 0,
        Number(center?.lon) || 0,
        JSON.stringify(points),
        String(source || 'overpass').slice(0, 32),
        Date.now()
      ]
    });
    return true;
  } catch {
    return false;
  }
}

export async function hasUserUsedPromo(db, promoCode, userId) {
  const cleanCode = String(promoCode || '').trim().toUpperCase();
  const uid = Number(userId);
  if (!db || !cleanCode || !Number.isSafeInteger(uid) || uid <= 0) {
    return false;
  }

  const redRes = await db.execute({
    sql: `SELECT order_id FROM promo_redemptions WHERE promo_code = ? AND user_id = ? LIMIT 1`,
    args: [cleanCode, uid]
  });
  if (redRes.rows.length > 0) return true;

  const ordersRes = await db.execute({
    sql: `SELECT status, pricing_json FROM orders WHERE telegram_id = ? ORDER BY timestamp DESC LIMIT 200`,
    args: [uid]
  });
  for (const row of ordersRes.rows) {
    if (row.status === 'cancelled') continue;
    const pricing = safeJsonParse(row.pricing_json, {});
    if (String(pricing?.promoCode || '').trim().toUpperCase() === cleanCode) {
      return true;
    }
  }
  return false;
}
