// Lightweight product engagement & likes endpoint: POST /api/analytics
import { authenticateRequest } from '../lib/auth.js';
import { getClientIpHash, checkRateLimit } from '../lib/rateLimit.js';
import { isTursoConfigured, getTursoDb } from '../lib/turso.js';

const ALLOWED_EVENTS = new Set(['view', 'cart', 'fav', 'like', 'unlike']);

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
  }

  const ipHash = getClientIpHash(req);
  const rate = checkRateLimit(`analytics:${ipHash}`, { windowMs: 60000, max: 90 });
  if (!rate.allowed) {
    return res.status(204).end();
  }

  const body =
    typeof req.body === 'string'
      ? (() => {
          try {
            return JSON.parse(req.body);
          } catch {
            return {};
          }
        })()
      : req.body || {};
  const productId = String(body.productId || '').trim().slice(0, 100);
  const event = String(body.event || '').trim();

  if (!productId || !ALLOWED_EVENTS.has(event) || !isTursoConfigured()) {
    return event === 'like' || event === 'unlike'
      ? res.status(200).json({ ok: false })
      : res.status(204).end();
  }

  const now = new Date().toISOString();

  try {
    const db = await getTursoDb();

    if (event === 'like' || event === 'unlike') {
      const auth = authenticateRequest(req);
      const actorKey =
        auth.ok && Number(auth.user?.id) > 0 ? `tg:${Number(auth.user.id)}` : `ip:${ipHash}`;

      if (event === 'like') {
        const ins = await db.execute({
          sql: `INSERT OR IGNORE INTO product_likes (product_id, actor_key, created_at) VALUES (?, ?, ?)`,
          args: [productId, actorKey, now]
        });
        if (Number(ins.rowsAffected || 0) === 1) {
          await db.execute({
            sql: `INSERT INTO product_stats (product_id, views, cart_adds, fav_adds, likes_count, updated_at)
                  VALUES (?, 0, 0, 1, 1, ?)
                  ON CONFLICT(product_id) DO UPDATE SET
                    fav_adds = product_stats.fav_adds + 1,
                    likes_count = product_stats.likes_count + 1,
                    updated_at = excluded.updated_at`,
            args: [productId, now]
          });
        }
      } else {
        const del = await db.execute({
          sql: `DELETE FROM product_likes WHERE product_id = ? AND actor_key = ?`,
          args: [productId, actorKey]
        });
        if (Number(del.rowsAffected || 0) === 1) {
          await db.execute({
            sql: `UPDATE product_stats
                  SET likes_count = MAX(0, likes_count - 1), updated_at = ?
                  WHERE product_id = ?`,
            args: [now, productId]
          });
        }
      }

      const countRes = await db.execute({
        sql: `SELECT likes_count FROM product_stats WHERE product_id = ? LIMIT 1`,
        args: [productId]
      });
      const likesCount = Math.max(0, Number(countRes?.rows?.[0]?.likes_count || 0));
      return res.status(200).json({ ok: true, productId, likesCount });
    }

    const views = event === 'view' ? 1 : 0;
    const cartAdds = event === 'cart' ? 1 : 0;
    const favAdds = event === 'fav' ? 1 : 0;

    await db.execute({
      sql: `INSERT INTO product_stats (product_id, views, cart_adds, fav_adds, likes_count, updated_at)
            VALUES (?, ?, ?, ?, 0, ?)
            ON CONFLICT(product_id) DO UPDATE SET
              views = product_stats.views + excluded.views,
              cart_adds = product_stats.cart_adds + excluded.cart_adds,
              fav_adds = product_stats.fav_adds + excluded.fav_adds,
              updated_at = excluded.updated_at`,
      args: [productId, views, cartAdds, favAdds, now]
    });
  } catch {
    if (event === 'like' || event === 'unlike') {
      return res.status(200).json({ ok: false });
    }
  }

  return res.status(204).end();
}
