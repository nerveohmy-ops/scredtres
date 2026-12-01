// Lightweight product engagement analytics endpoint: POST /api/analytics
import { getClientIpHash, checkRateLimit } from '../lib/rateLimit.js';
import { isTursoConfigured, getTursoDb } from '../lib/turso.js';

const ALLOWED_EVENTS = new Set(['view', 'cart', 'fav']);

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
  }

  const ipHash = getClientIpHash(req);
  const rate = checkRateLimit(`analytics:${ipHash}`, { windowMs: 60000, max: 90 });
  if (!rate.allowed) {
    return res.status(204).end();
  }

  const body = typeof req.body === 'string' ? (() => { try { return JSON.parse(req.body); } catch { return {}; } })() : (req.body || {});
  const productId = String(body.productId || '').trim().slice(0, 100);
  const event = String(body.event || '').trim();

  if (!productId || !ALLOWED_EVENTS.has(event) || !isTursoConfigured()) {
    return res.status(204).end();
  }

  try {
    const db = await getTursoDb();
    const views = event === 'view' ? 1 : 0;
    const cartAdds = event === 'cart' ? 1 : 0;
    const favAdds = event === 'fav' ? 1 : 0;

    await db.execute({
      sql: `INSERT INTO product_stats (product_id, views, cart_adds, fav_adds, updated_at)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(product_id) DO UPDATE SET
              views = product_stats.views + excluded.views,
              cart_adds = product_stats.cart_adds + excluded.cart_adds,
              fav_adds = product_stats.fav_adds + excluded.fav_adds,
              updated_at = excluded.updated_at`,
      args: [productId, views, cartAdds, favAdds, new Date().toISOString()]
    });
  } catch {
    // Non-critical telemetry
  }

  return res.status(204).end();
}
