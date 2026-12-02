// Vercel Serverless Function - Telegram Webhook Handler
// Runs 24/7 on Vercel without requiring a local machine
import crypto from 'node:crypto';
import { getBotToken, resolveRoleFromUser, ROLES } from '../lib/auth.js';
import {
  isTursoConfigured,
  getTursoDb,
  buildProductStatement,
  bumpCatalogVersion,
  recordAuditLog
} from '../lib/turso.js';

const KNOWN_BRANDS = [
  'Rick Owens',
  'Balenciaga',
  'Maison Margiela',
  'Vetements',
  'Chrome Hearts',
  'Undercover',
  'Number (N)ine',
  'Raf Simons',
  'Comme des Garcons',
  'Yohji Yamamoto',
  'Acne Studios',
  'Enfants Riches Deprimes',
  'No Faith Studios',
  'Project G/R',
  'Nike',
  'Adidas',
  'Prada',
  'Miu Miu',
  'Supreme',
  'Stussy'
];

function detectCategoryFromText(text) {
  const t = text.toLowerCase();
  if (/(geobasket|ramones|sneaker|boot|shoe|runner|кроссов|ботин|кед|обув|сапог|лофер)/i.test(t)) return 'footwear';
  if (/(backpack|tote|crossbody|messenger|duffle|bag\b|сумк|рюкзак|шоппер)/i.test(t)) return 'bags';
  if (/(jeans|pant|trouser|cargo|denim|short|джинс|штан|брюк|шорт|карго)/i.test(t)) return 'pants';
  if (/(jacket|coat|puffer|parka|bomber|peacoat|trench|vest|куртк|пуховик|бомбер|пальто|ветровк|жилет)/i.test(t)) return 'outerwear';
  if (/(longsleeve|long sleeve|sweatshirt|crewneck|лонгслив|свитшот)/i.test(t)) return 'longsleeves';
  if (/(t-shirt|tee\b|polo|tank|футболк|майк|поло)/i.test(t)) return 'tees';
  if (/(belt|chain|ring|necklace|bracelet|cap|beanie|glasses|scarf|ремень|цепь|кольц|шапк|очк|шарф|кепк)/i.test(t)) return 'accessories';
  return 'hoodies';
}

function parseProductPost(rawText) {
  const text = String(rawText || '').trim();
  if (!text) return null;

  // Match explicit price like "4990 ₽", "4 990 руб", "Price: 4990" or standalone number 100..500000
  let price = 0;
  const currencyMatch = text.match(/(?:price\s*[:：]?\s*)?(\d[\d\s.,]{1,9})\s*(?:₽|руб\.?|rub|р\b)/i)
    || text.match(/price\s*[:：]?\s*(\d[\d\s.,]{1,9})/i);
  if (currencyMatch) {
    price = Number(currencyMatch[1].replace(/[\s.,]/g, ''));
  } else {
    const nums = Array.from(text.matchAll(/\b(\d{3,6})\b/g)).map((m) => Number(m[1]));
    const candidate = nums.find((n) => n >= 100 && n <= 500000);
    if (candidate) price = candidate;
  }

  if (!Number.isFinite(price) || price <= 0) {
    return { error: 'no_price' };
  }

  const isInStock = /в наличии/i.test(text);
  const availability = isInStock ? 'in_stock' : 'pre_order';
  const deliveryDays = isInStock ? '1–3 дня' : '7-15 дней';

  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  let rawName = lines[0] || text;
  rawName = rawName
    .replace(/price\s*[:：]?\s*\d[\d\s.,]*(?:₽|руб\.?|rub|р)?/gi, '')
    .replace(/\b\d[\d\s.,]{1,9}\s*(?:₽|руб\.?|rub|р\b)/gi, '')
    .replace(/#\S+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!rawName || rawName.length < 2) {
    rawName = 'SCREDTRES Item';
  }
  const name = rawName.slice(0, 160);

  let brand = '';
  if (/\bnn\b|\bno\s*name\b/i.test(text)) {
    brand = 'NN';
  } else {
    for (const b of KNOWN_BRANDS) {
      if (text.toLowerCase().includes(b.toLowerCase())) {
        brand = b;
        break;
      }
    }
  }

  const category = detectCategoryFromText(`${name} ${text}`);

  return {
    name,
    brand,
    category,
    availability,
    deliveryDays,
    price: Math.round(price),
    description: lines.length > 1 ? lines.slice(1).join('\n').slice(0, 2000) : ''
  };
}

async function fetchTelegramPhotoDataUrl(photos, token) {
  if (!Array.isArray(photos) || photos.length === 0 || !token) return null;
  const sorted = [...photos].sort((a, b) => (a.file_size || 0) - (b.file_size || 0));
  const preferred =
    sorted.filter((p) => !p.file_size || p.file_size <= 350_000).pop() || sorted[sorted.length - 1];
  if (!preferred?.file_id) return null;

  const fileRes = await fetch(
    `https://api.telegram.org/bot${token}/getFile?file_id=${encodeURIComponent(preferred.file_id)}`,
    { signal: AbortSignal.timeout(4000) }
  );
  const fileData = await fileRes.json();
  const filePath = fileData?.result?.file_path;
  if (!fileData?.ok || !filePath) return null;

  const imgRes = await fetch(`https://api.telegram.org/file/bot${token}/${filePath}`, {
    signal: AbortSignal.timeout(5000)
  });
  if (!imgRes.ok) return null;
  const buf = Buffer.from(await imgRes.arrayBuffer());
  if (buf.length === 0 || buf.length > 1_200_000) return null;
  const ext = filePath.toLowerCase().endsWith('.png') ? 'png' : 'jpeg';
  return `data:image/${ext};base64,${buf.toString('base64')}`;
}

export const escapeHtml = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

function getHeader(headers, name) {
  if (!headers || typeof headers !== 'object') return undefined;
  const target = name.toLowerCase();
  if (headers[target] !== undefined) return headers[target];
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === target) return v;
  }
  return undefined;
}

function timingSafeSecretMatch(provided, expected) {
  if (typeof provided !== 'string' || !provided || !expected) return false;
  const a = crypto.createHash('sha256').update(provided, 'utf8').digest();
  const b = crypto.createHash('sha256').update(expected, 'utf8').digest();
  return crypto.timingSafeEqual(a, b);
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(200).send('SCREDTRES Webhook is active');
  }

  const WEBHOOK_SECRET = (process.env.TELEGRAM_WEBHOOK_SECRET || '').trim();
  if (!WEBHOOK_SECRET) {
    return res.status(500).json({ ok: false, error: 'TELEGRAM_WEBHOOK_SECRET is not configured' });
  }

  const providedSecret = getHeader(req.headers, 'x-telegram-bot-api-secret-token');
  if (!timingSafeSecretMatch(typeof providedSecret === 'string' ? providedSecret.trim() : '', WEBHOOK_SECRET)) {
    return res.status(401).json({ ok: false, error: 'Unauthorized webhook request' });
  }

  const TOKEN = getBotToken();
  if (!TOKEN) {
    return res.status(500).json({ ok: false, error: 'BOT_TOKEN is not configured' });
  }

  const WEBAPP_URL = 'https://scredtres.vercel.app/';
  const API_BASE = `https://api.telegram.org/bot${TOKEN}`;

  const update = req.body;
  if (!update || !update.message) {
    return res.status(200).json({ ok: true });
  }

  const msg = update.message;
  const chatId = msg.chat?.id;
  const username = (msg.from?.username || '').toLowerCase();

  try {
    // 1. When user sends /start (with optional product_<id> deep-link payload)
    if (msg.text && msg.text.startsWith('/start')) {
      const startPayload = msg.text.replace(/^\/start(@\S+)?\s*/i, '').trim();
      const targetProductId = startPayload.startsWith('product_')
        ? startPayload.slice('product_'.length).trim()
        : '';

      let roleLine = '';
      if (resolveRoleFromUser(msg.from) === ROLES.ADMIN) {
        roleLine = '\n\n👑 Вы вошли как владелец (@dybriansik) — панель управления открыта внутри магазина.';
      }

      const targetUrl = targetProductId
        ? `${WEBAPP_URL}?product=${encodeURIComponent(targetProductId)}`
        : WEBAPP_URL;

      const welcomeText = targetProductId
        ? '<b>SCREDTRES</b>\n\nНажмите кнопку ниже, чтобы открыть выбранный товар в магазине:'
        : '<b>SCREDTRES</b>\n\n' +
          'Магазин одежды и обуви в наличии и под заказ из Китая.\n\n' +
          '• Позиции в наличии и под заказ\n' +
          '• По вопросам и заказам: @dybriansik' +
          roleLine +
          '\n\nНажмите кнопку ниже, чтобы открыть каталог:';

      await fetch(`${API_BASE}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: welcomeText,
          parse_mode: 'HTML',
          reply_markup: {
            inline_keyboard: [
              [
                {
                  text: targetProductId ? '🖤 Открыть товар в SCREDTRES' : '🖤 Открыть магазин SCREDTRES',
                  web_app: { url: targetUrl }
                }
              ]
            ]
          }
        })
      });
    }

    // 2. Fallback for legacy web_app_data submissions (if launched via KeyboardButton)
    if (msg.web_app_data?.data) {
      const orderData = JSON.parse(msg.web_app_data.data);
      const safeOrderId = escapeHtml(orderData?.orderId || '');
      const safeTotal = escapeHtml(Number(orderData?.pricing?.total) || 0);
      const safeCity = escapeHtml(orderData?.delivery?.city || '');
      const safeAddress = escapeHtml(orderData?.delivery?.address || '');
      const safeComment = escapeHtml(String(orderData?.comment || '').trim());

      await fetch(`${API_BASE}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text:
            `<b>ЗАКАЗ ПРИНЯТ: ${safeOrderId}</b>\n\n` +
            `Сумма: ${safeTotal} ₽\n` +
            `Доставка: СДЭК ПВЗ — ${safeCity}, ${safeAddress}` +
            (safeComment ? `\nКомментарий: ${safeComment}` : '') +
            `\n\nСвязь с владельцем: @dybriansik`,
          parse_mode: 'HTML'
        })
      });
      return res.status(200).json({ ok: true });
    }

    // 3. Staff quick-import: forward/send a post with photo + caption (or text) to add product to catalog
    const senderRole = resolveRoleFromUser(msg.from);
    const isStaffSender = senderRole === ROLES.ADMIN || senderRole === ROLES.SUPPORT;
    const rawPostText = (msg.caption || msg.text || '').trim();
    if (
      isStaffSender &&
      msg.chat?.type === 'private' &&
      rawPostText &&
      !rawPostText.startsWith('/') &&
      isTursoConfigured()
    ) {
      const parsed = parseProductPost(rawPostText);
      if (parsed?.error === 'no_price') {
        await fetch(`${API_BASE}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: chatId,
            text:
              'Не удалось определить цену.\n\n' +
              'Отправьте фото с подписью вида:\n' +
              '<code>Rick Owens Zip Hoodie 4990 ₽</code>\n' +
              '(можно дописать «в наличии» и описание со второй строки)',
            parse_mode: 'HTML'
          })
        });
        return res.status(200).json({ ok: true });
      }

      if (parsed) {
        const imageDataUrl = msg.photo ? await fetchTelegramPhotoDataUrl(msg.photo, TOKEN) : null;
        const productId = `tg-bot-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
        const newProduct = {
          id: productId,
          name: parsed.name,
          brand: parsed.brand,
          category: parsed.category,
          availability: parsed.availability,
          deliveryDays: parsed.deliveryDays,
          price: parsed.price,
          oldPrice: null,
          sizes: ['S', 'M', 'L', 'XL'],
          sizeStock: {},
          images: imageDataUrl ? [imageDataUrl] : [],
          description: parsed.description,
          details: [
            parsed.availability === 'in_stock' ? 'В наличии' : 'Доставка 7-15 дней из Китая'
          ],
          createdAt: new Date().toISOString()
        };

        const db = await getTursoDb();
        await db.execute(buildProductStatement(newProduct));
        await bumpCatalogVersion(db);
        await recordAuditLog(db, {
          actor: {
            id: Number(msg.from?.id) || 0,
            username: msg.from?.username || '',
            role: senderRole
          },
          action: 'bot_import_product',
          targetId: productId,
          details: { name: newProduct.name, price: newProduct.price, category: newProduct.category }
        });

        await fetch(`${API_BASE}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: chatId,
            text:
              `<b>Товар добавлен в каталог</b>\n\n` +
              `• <b>${escapeHtml(newProduct.name)}</b>\n` +
              `• Цена: <b>${newProduct.price} ₽</b>\n` +
              `• Категория: ${escapeHtml(newProduct.category)}\n` +
              `• Статус: ${newProduct.availability === 'in_stock' ? 'В наличии' : 'Под заказ'}`,
            parse_mode: 'HTML',
            reply_markup: {
              inline_keyboard: [
                [
                  {
                    text: 'Открыть товар в магазине',
                    web_app: { url: `${WEBAPP_URL}?product=${encodeURIComponent(productId)}` }
                  }
                ]
              ]
            }
          })
        });
      }
    }
  } catch (err) {
    console.error('Error handling webhook:', err);
  }

  return res.status(200).json({ ok: true });
}
