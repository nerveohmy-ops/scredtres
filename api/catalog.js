// Public & authenticated bootstrap endpoint: GET /api/catalog
import { authenticateRequest, getBotToken, ROLES } from '../lib/auth.js';
import { getClientIpHash, checkRateLimitPersistent } from '../lib/rateLimit.js';
import {
  DEFAULT_SETTINGS,
  isTursoConfigured,
  getTursoDb,
  formatTursoError,
  mapProductRow,
  mapInfoRow,
  mapOrderRow,
  mapPromoRow,
  mapAccountingRow,
  sanitizeImagesArray,
  safeJsonParse,
  bumpCatalogVersion,
  bumpStaffVersion
} from '../lib/turso.js';

let cachedBotUsername = (process.env.BOT_USERNAME || '').trim().replace(/^@+/, '');

async function resolveBotUsername() {
  if (cachedBotUsername) return cachedBotUsername;
  const token = getBotToken();
  if (!token) return '';
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/getMe`, {
      signal: AbortSignal.timeout(2500)
    });
    const data = await res.json();
    if (data?.ok && data?.result?.username) {
      cachedBotUsername = String(data.result.username).trim().replace(/^@+/, '');
      return cachedBotUsername;
    }
  } catch {}
  return '';
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
  }

  res.setHeader('Cache-Control', 'no-store');

  const auth = authenticateRequest(req);
  const viewerId = auth.ok ? Number(auth.user.id) : 0;
  const role = auth.ok ? auth.role : ROLES.USER;
  const isStaff = auth.ok && (role === ROLES.ADMIN || role === ROLES.SUPPORT);

  const ipHash = getClientIpHash(req);
  const rate = await checkRateLimitPersistent(`catalog:${ipHash}`, {
    windowMs: 60000,
    max: isStaff ? 160 : 90
  });
  if (!rate.allowed) {
    res.setHeader('Retry-After', String(Math.ceil(rate.retryAfterMs / 1000)));
    return res.status(429).json({ ok: false, error: 'Слишком много запросов каталога. Подождите минуту.' });
  }

  if (!isTursoConfigured()) {
    return res.status(200).json({ ok: true, configured: false, viewerId, role });
  }

  const rawCv = typeof req.query?.cv === 'string' ? req.query.cv.trim().slice(0, 64) : '';
  const knownVersion = /^[a-zA-Z0-9_-]{2,64}$/.test(rawCv) ? rawCv : '';
  const rawScv = typeof req.query?.scv === 'string' ? req.query.scv.trim().slice(0, 64) : '';
  const knownStaffVersion = /^[a-zA-Z0-9_-]{2,64}$/.test(rawScv) ? rawScv : '';

  try {
    const db = await getTursoDb();
    const hasMyOrders = auth.ok && viewerId > 0;

    // Ultra-lightweight staff polling path (reads 1 key from settings)
    if (isStaff && knownStaffVersion) {
      const staffVerRes = await db.execute({
        sql: `SELECT value FROM settings WHERE key = 'staff_version' LIMIT 1`,
        args: []
      });
      const serverStaffVersion = String(staffVerRes?.rows?.[0]?.value || '').trim();
      if (serverStaffVersion && serverStaffVersion === knownStaffVersion) {
        return res.status(200).json({
          ok: true,
          configured: true,
          viewerId,
          role,
          staffVersion: serverStaffVersion,
          staffUnchanged: true
        });
      }
    }

    // Fast path for repeat buyer visits when catalog content has not changed
    if (knownVersion && !isStaff) {
      const fastStmts = [
        { sql: `SELECT value FROM settings WHERE key = 'catalog_version' LIMIT 1`, args: [] },
        { sql: `SELECT product_id, likes_count FROM product_stats WHERE likes_count > 0`, args: [] }
      ];
      if (hasMyOrders) {
        fastStmts.push({
          sql: `SELECT * FROM orders WHERE telegram_id = ? ORDER BY timestamp DESC LIMIT 200`,
          args: [viewerId]
        });
      }
      const fastResults = await db.batch(fastStmts, 'read');
      const serverVersion = String(fastResults[0]?.rows?.[0]?.value || '').trim();
      if (serverVersion && serverVersion === knownVersion) {
        const likesCounts = {};
        for (const row of fastResults[1]?.rows || []) {
          const cnt = Number(row.likes_count) || 0;
          if (row.product_id && cnt > 0) likesCounts[row.product_id] = cnt;
        }
        const myOrdersRes = hasMyOrders ? fastResults[2] : null;
        return res.status(200).json({
          ok: true,
          configured: true,
          viewerId,
          role,
          botUsername: await resolveBotUsername(),
          catalogVersion: serverVersion,
          catalogUnchanged: true,
          likesCounts,
          myOrders: myOrdersRes ? myOrdersRes.rows.map(mapOrderRow) : [],
          adminOrders: null,
          promos: null,
          productStats: null
        });
      }
    }

    const batchStmts = [
      { sql: `SELECT * FROM products ORDER BY created_at DESC LIMIT 1000`, args: [] },
      { sql: `SELECT * FROM info_items ORDER BY updated_at DESC LIMIT 100`, args: [] },
      { sql: `SELECT COUNT(*) AS cnt FROM promos`, args: [] },
      { sql: `SELECT value FROM settings WHERE key = 'main' LIMIT 1`, args: [] },
      { sql: `SELECT value FROM settings WHERE key = 'catalog_version' LIMIT 1`, args: [] },
      { sql: `SELECT product_id, likes_count FROM product_stats WHERE likes_count > 0`, args: [] }
    ];

    if (hasMyOrders) {
      batchStmts.push({
        sql: `SELECT * FROM orders WHERE telegram_id = ? ORDER BY timestamp DESC LIMIT 200`,
        args: [viewerId]
      });
    }

    if (isStaff) {
      batchStmts.push({ sql: `SELECT * FROM orders ORDER BY timestamp DESC LIMIT 500`, args: [] });
      batchStmts.push({ sql: `SELECT * FROM promos ORDER BY created_at DESC LIMIT 200`, args: [] });
      batchStmts.push({
        sql: `SELECT product_id, views, cart_adds, fav_adds, updated_at FROM product_stats ORDER BY views DESC, cart_adds DESC LIMIT 100`,
        args: []
      });
      batchStmts.push({
        sql: `SELECT * FROM accounting_entries ORDER BY created_at DESC LIMIT 500`,
        args: []
      });
      batchStmts.push({
        sql: `SELECT value FROM settings WHERE key = 'staff_version' LIMIT 1`,
        args: []
      });
    }

    const [results, botUsername] = await Promise.all([
      db.batch(batchStmts, 'read'),
      resolveBotUsername()
    ]);
    let idx = 0;
    const productsRes = results[idx++];
    const infoRes = results[idx++];
    const promoCountRes = results[idx++];
    const settingsRes = results[idx++];
    const versionRes = results[idx++];
    const likesRes = results[idx++];

    const likesCounts = {};
    for (const row of likesRes?.rows || []) {
      const cnt = Number(row.likes_count) || 0;
      if (row.product_id && cnt > 0) likesCounts[row.product_id] = cnt;
    }

    let catalogVersion = String(versionRes?.rows?.[0]?.value || '').trim();
    if (!catalogVersion) {
      catalogVersion = (await bumpCatalogVersion(db)) || '';
    }

    const storedSettings = settingsRes?.rows?.[0]?.value
      ? safeJsonParse(settingsRes.rows[0].value, {})
      : {};
    const safeStored =
      storedSettings && typeof storedSettings === 'object' && !Array.isArray(storedSettings)
        ? storedSettings
        : {};

    const settings = {
      freeShippingThreshold:
        typeof safeStored.freeShippingThreshold === 'number' &&
        Number.isFinite(safeStored.freeShippingThreshold)
          ? safeStored.freeShippingThreshold
          : DEFAULT_SETTINGS.freeShippingThreshold,
      standardShippingCost:
        typeof safeStored.standardShippingCost === 'number' &&
        Number.isFinite(safeStored.standardShippingCost)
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

    const myOrdersRes = hasMyOrders ? results[idx++] : null;
    const allOrdersRes = isStaff ? results[idx++] : null;
    const promosRes = isStaff ? results[idx++] : null;
    const statsRes = isStaff ? results[idx++] : null;
    const accountingRes = isStaff ? results[idx++] : null;
    const staffVersionRes = isStaff ? results[idx++] : null;

    let staffVersion = '';
    if (isStaff) {
      staffVersion = String(staffVersionRes?.rows?.[0]?.value || '').trim();
      if (!staffVersion) {
        staffVersion = (await bumpStaffVersion(db)) || '';
      }
    }

    const payload = {
      ok: true,
      configured: true,
      viewerId,
      role,
      botUsername,
      catalogVersion,
      staffVersion,
      catalogUnchanged: false,
      staffUnchanged: false,
      likesCounts,
      products: productsRes.rows.map(mapProductRow),
      infoItems: infoRes.rows.map(mapInfoRow),
      settings,
      hasPromos: Number(promoCountRes.rows[0]?.cnt || 0) > 0,
      myOrders: myOrdersRes ? myOrdersRes.rows.map(mapOrderRow) : [],
      adminOrders: allOrdersRes ? allOrdersRes.rows.map(mapOrderRow) : null,
      promos: promosRes ? promosRes.rows.map(mapPromoRow) : null,
      productStats: statsRes
        ? statsRes.rows.map((r) => ({
            productId: r.product_id,
            views: Number(r.views) || 0,
            cartAdds: Number(r.cart_adds) || 0,
            favAdds: Number(r.fav_adds) || 0,
            updatedAt: r.updated_at || ''
          }))
        : null,
      accountingEntries: accountingRes ? accountingRes.rows.map(mapAccountingRow) : null
    };

    return res.status(200).json(payload);
  } catch (err) {
    console.error('Catalog GET error:', err);
    return res.status(500).json({
      ok: false,
      configured: true,
      error: formatTursoError(err)
    });
  }
}
