// Promo validation endpoint: POST /api/promo
import { getBotToken, verifyTelegramInitData } from '../lib/auth.js';
import { getClientIpHash, checkRateLimitPersistent } from '../lib/rateLimit.js';
import {
  isTursoConfigured,
  getTursoDb,
  formatTursoError,
  mapPromoRow,
  hasUserUsedPromo
} from '../lib/turso.js';

const PROMO_CODE_RE = /^[A-Z0-9_-]{2,32}$/;

function getHeader(headers, name) {
  if (!headers || typeof headers !== 'object') return undefined;
  const target = name.toLowerCase();
  if (headers[target] !== undefined) return headers[target];
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === target) return v;
  }
  return undefined;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
  }

  const ipHash = getClientIpHash(req);
  const rate = await checkRateLimitPersistent(`promo:${ipHash}`, { windowMs: 60000, max: 15 });
  if (!rate.allowed) {
    res.setHeader('Retry-After', String(Math.ceil(rate.retryAfterMs / 1000)));
    return res.status(429).json({
      ok: false,
      error: 'Слишком много попыток проверки промокода. Попробуйте позже.'
    });
  }

  const code = String(req.body?.code || '').trim().toUpperCase();
  if (!PROMO_CODE_RE.test(code)) {
    return res.status(400).json({ ok: false, error: 'Некорректный формат промокода' });
  }

  const headerInit = getHeader(req.headers, 'x-telegram-init-data');
  const rawInitData =
    (typeof headerInit === 'string' && headerInit) ||
    (typeof req.body?.initData === 'string' && req.body.initData) ||
    '';
  const verifiedUser = verifyTelegramInitData(rawInitData, getBotToken());
  const verifiedUserId = Number(verifiedUser?.id);

  if (!isTursoConfigured()) {
    return res.status(200).json({ ok: false, configured: false });
  }

  try {
    const db = await getTursoDb();
    const result = await db.execute({
      sql: `SELECT * FROM promos WHERE code = ? LIMIT 1`,
      args: [code]
    });

    if (result.rows.length === 0) {
      return res.status(404).json({ ok: false, configured: true, error: 'Промокод не найден' });
    }

    const promo = mapPromoRow(result.rows[0]);
    if (promo.expiresAt && Number.isFinite(Date.parse(promo.expiresAt)) && Date.parse(promo.expiresAt) < Date.now()) {
      return res.status(400).json({ ok: false, configured: true, error: 'Срок действия промокода истёк' });
    }
    if (promo.maxUses !== null && promo.usedCount >= promo.maxUses) {
      return res.status(400).json({ ok: false, configured: true, error: 'Лимит использований промокода исчерпан' });
    }

    if (Number.isSafeInteger(verifiedUserId) && verifiedUserId > 0) {
      const alreadyUsed = await hasUserUsedPromo(db, code, verifiedUserId);
      if (alreadyUsed) {
        return res.status(400).json({
          ok: false,
          configured: true,
          alreadyUsed: true,
          error: 'Вы уже использовали этот промокод ранее'
        });
      }
    }

    return res.status(200).json({
      ok: true,
      configured: true,
      promo
    });
  } catch (err) {
    console.error('Promo API error:', err);
    return res.status(500).json({ ok: false, error: formatTursoError(err) });
  }
}
