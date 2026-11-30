// Public & authenticated bootstrap endpoint: GET /api/catalog
import { authenticateRequest, ROLES } from '../lib/auth.js';
import {
  DEFAULT_SETTINGS,
  isTursoConfigured,
  getTursoDb,
  formatTursoError,
  mapProductRow,
  mapInfoRow,
  mapOrderRow,
  mapPromoRow,
  safeJsonParse
} from '../lib/turso.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
  }

  res.setHeader('Cache-Control', 'no-store');

  const auth = authenticateRequest(req);
  const viewerId = auth.ok ? Number(auth.user.id) : 0;
  const role = auth.ok ? auth.role : ROLES.USER;
  const isStaff = auth.ok && (role === ROLES.ADMIN || role === ROLES.SUPPORT);

  if (!isTursoConfigured()) {
    return res.status(200).json({ ok: true, configured: false, viewerId, role });
  }

  try {
    const db = await getTursoDb();

    const batchStmts = [
      { sql: `SELECT * FROM products ORDER BY created_at DESC LIMIT 1000`, args: [] },
      { sql: `SELECT * FROM info_items ORDER BY updated_at DESC LIMIT 100`, args: [] },
      { sql: `SELECT COUNT(*) AS cnt FROM promos`, args: [] },
      { sql: `SELECT value FROM settings WHERE key = 'main' LIMIT 1`, args: [] }
    ];

    const hasMyOrders = auth.ok && viewerId > 0;
    if (hasMyOrders) {
      batchStmts.push({
        sql: `SELECT * FROM orders WHERE telegram_id = ? ORDER BY timestamp DESC LIMIT 200`,
        args: [viewerId]
      });
    }

    if (isStaff) {
      batchStmts.push({ sql: `SELECT * FROM orders ORDER BY timestamp DESC LIMIT 500`, args: [] });
      batchStmts.push({ sql: `SELECT * FROM promos ORDER BY created_at DESC LIMIT 200`, args: [] });
    }

    const results = await db.batch(batchStmts, 'read');
    let idx = 0;
    const productsRes = results[idx++];
    const infoRes = results[idx++];
    const promoCountRes = results[idx++];
    const settingsRes = results[idx++];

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
          : DEFAULT_SETTINGS.chinaDeliveryNote
    };

    const myOrdersRes = hasMyOrders ? results[idx++] : null;
    const allOrdersRes = isStaff ? results[idx++] : null;
    const promosRes = isStaff ? results[idx++] : null;

    const payload = {
      ok: true,
      configured: true,
      viewerId,
      role,
      products: productsRes.rows.map(mapProductRow),
      infoItems: infoRes.rows.map(mapInfoRow),
      settings,
      hasPromos: Number(promoCountRes.rows[0]?.cnt || 0) > 0,
      myOrders: myOrdersRes ? myOrdersRes.rows.map(mapOrderRow) : [],
      adminOrders: allOrdersRes ? allOrdersRes.rows.map(mapOrderRow) : null,
      promos: promosRes ? promosRes.rows.map(mapPromoRow) : null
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
