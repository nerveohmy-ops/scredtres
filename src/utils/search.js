// Smart bilingual (RU/EN), multi-token, and transliterated catalog search helpers

const CATEGORY_SYNONYMS = {
  hoodies: 'худи зип зипка толстовка свитшот кофта кенгурушка hoodie zip sweatshirt',
  tees: 'футболка футболки тишка майка поло топ tee shirt tshirt t-shirt',
  longsleeves: 'лонгслив лонгсливы лонг кофта рукав longsleeve long sleeve',
  pants: 'штаны джинсы брюки шорты джортсы карго джоггеры pants jeans denim shorts jorts cargo',
  outerwear: 'куртка пуховик бомбер ветровка жилетка жилет пальто плащ косуха jacket puffer bomber parka coat vest',
  footwear: 'обувь кроссовки кеды ботинки сапоги тапки лоферы слипоны берцы sneakers boots shoes trainers loafers',
  bags: 'сумка рюкзак шоппер тоут кроссбоди клатч портфель bag backpack tote crossbody',
  accessories: 'аксессуары ремень шапка кепка очки шарф перчатки носки кольцо цепь цепочка кошелек брелок belt cap beanie glasses ring chain'
};

const BRAND_ALIASES = [
  ['rick owens', 'рик овенс риковенс рик оуэнс рики drkshdw дкшдв дркшдв geobasket ramones ботинки кеды'],
  ['balenciaga', 'баленсиага баленса баленси блнс strike runner track defender cargo 3xl 10xl'],
  ['maison margiela', 'марджела марджиела мезон маржелла мейсон mm mm6 мм replica таби tabi'],
  ['enfants riches deprimes', 'ерд эрд энфанс енфантс энфантс депримес erd'],
  ['hysteric glamour', 'хистерик гламур хустерик hg'],
  ['if six was nine', 'иф сикс ифсикс иф сикс вас найн if6was9 lgb le grand bleu'],
  ['grailz project', 'грейлз проджект граилз project gr projectgr'],
  ['undercover', 'андеркавер андерковер джун такахаши'],
  ['givenchy', 'живанши гивенчи'],
  ['dior', 'диор диор хомме'],
  ['timberland', 'тимберленд тимбы тимберы'],
  ['new rock', 'нью рок ньюрок newrock'],
  ['nike', 'найк наик найки dunk jordan air force'],
  ['adidas', 'адидас адик'],
  ['chrome hearts', 'хром хартс хромхартс ch'],
  ['vetements', 'ветмо ветементс веты'],
  ['yohji yamamoto', 'йоджи ямамото y3 y-3'],
  ['number nine', 'намбер найн намбернайн number9'],
  ['raf simons', 'раф симонс раф'],
  ['jaded london', 'джейдед лондон'],
  ['tornado mart', 'торнадо март'],
  ['14th addiction', '14 аддикшн эддикшн'],
  ['protocol index', 'протокол индекс'],
  ['yori sport', 'йори спорт'],
  ['mowalola', 'мовалола'],
  ['hood by air', 'худ бай эйр hba'],
  ['acne studios', 'акне студиос'],
  ['erd', 'ерд эрд enfants riches deprimes'],
  ['no name', 'ноу нейм']
];

const RU_TO_LAT_MAP = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  е: 'e',
  ё: 'e',
  ж: 'zh',
  з: 'z',
  и: 'i',
  й: 'y',
  к: 'k',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ф: 'f',
  х: 'h',
  ц: 'ts',
  ч: 'ch',
  ш: 'sh',
  щ: 'shch',
  ъ: '',
  ы: 'y',
  ь: '',
  э: 'e',
  ю: 'yu',
  я: 'ya'
};

export function normalizeSearchText(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/['"`’‘]/g, '')
    .replace(/[^a-zа-я0-9]+/gi, ' ')
    .trim();
}

export function transliterateRuToLat(value) {
  const norm = normalizeSearchText(value);
  if (!norm) return '';
  let out = '';
  for (const ch of norm) {
    out += Object.prototype.hasOwnProperty.call(RU_TO_LAT_MAP, ch) ? RU_TO_LAT_MAP[ch] : ch;
  }
  return out;
}

function getBrandAliasText(raw) {
  const lower = normalizeSearchText(raw);
  if (!lower) return '';
  const words = new Set(lower.split(' ').filter(Boolean));
  const matched = [];
  for (const [canonical, aliases] of BRAND_ALIASES) {
    const hasCanonical = canonical.length >= 5 ? lower.includes(canonical) : words.has(canonical);
    const hasAliasToken = aliases
      .split(' ')
      .some((a) => a && (a.length >= 4 ? lower.includes(a) : words.has(a)));
    if (hasCanonical || hasAliasToken) {
      matched.push(`${canonical} ${aliases}`);
    }
  }
  return matched.join(' ');
}

const productIndexCache = new WeakMap();

function getProductSearchFields(product) {
  if (!product || typeof product !== 'object') {
    return { name: '', brand: '', brandAliases: '', compact: '', full: '', words: [] };
  }
  const cached = productIndexCache.get(product);
  if (cached) return cached;

  const name = normalizeSearchText(product.name);
  const brand = normalizeSearchText(product.brand);
  const categoryId = String(product.category || '').toLowerCase();
  const catSyns = CATEGORY_SYNONYMS[categoryId] || '';
  const availSyns =
    product.availability === 'in_stock'
      ? 'в наличии наличие сейчас stock instock'
      : 'под заказ предзаказ китай preorder';
  const detailsText = Array.isArray(product.details) ? product.details.join(' ') : '';
  const brandAliases = normalizeSearchText(getBrandAliasText(`${product.brand || ''} ${product.name || ''}`));

  const full = normalizeSearchText(
    [
      product.id,
      product.name,
      product.brand,
      categoryId,
      catSyns,
      availSyns,
      brandAliases,
      product.description,
      detailsText
    ].join(' ')
  );
  const compact = full.replace(/\s+/g, '');
  const words = full ? full.split(' ') : [];

  const result = { name, brand, brandAliases, compact, full, words };
  productIndexCache.set(product, result);
  return result;
}

function tokenMatchesField(token, tokenLat, fields) {
  if (!token) return true;
  if (token.length <= 3) {
    const matchTok = (t) => Boolean(t) && fields.words.some((w) => w.startsWith(t));
    return matchTok(token) || (tokenLat && tokenLat !== token && matchTok(tokenLat));
  }
  if (fields.full.includes(token) || fields.compact.includes(token)) return true;
  if (tokenLat && tokenLat !== token) {
    if (fields.full.includes(tokenLat) || fields.compact.includes(tokenLat)) return true;
  }
  return false;
}

export function matchesProductSearch(product, rawQuery) {
  const query = normalizeSearchText(rawQuery);
  if (!query) return true;
  const fields = getProductSearchFields(product);
  const tokens = query.split(' ').filter(Boolean);
  if (tokens.length === 0) return true;

  return tokens.every((tok) => tokenMatchesField(tok, transliterateRuToLat(tok), fields));
}

export function scoreProductSearch(product, rawQuery) {
  const query = normalizeSearchText(rawQuery);
  if (!query) return 0;
  const fields = getProductSearchFields(product);
  const queryLat = transliterateRuToLat(query);

  let score = 0;
  if (fields.name === query || fields.brand === query) score += 120;
  if (fields.name.startsWith(query) || fields.brand.startsWith(query)) score += 60;
  if (fields.name.includes(query) || fields.brand.includes(query)) score += 40;
  if (fields.brandAliases && fields.brandAliases.split(' ').some((w) => w === query || w === queryLat)) {
    score += 45;
  }
  if (queryLat && (fields.name.includes(queryLat) || fields.brand.includes(queryLat))) score += 32;

  const tokens = query.split(' ').filter(Boolean);
  for (const tok of tokens) {
    const tokLat = transliterateRuToLat(tok);
    if (
      fields.brand.includes(tok) ||
      (tokLat && fields.brand.includes(tokLat)) ||
      (fields.brandAliases &&
        fields.brandAliases.split(' ').some((w) => w.startsWith(tok) || (tokLat && w.startsWith(tokLat))))
    ) {
      score += 18;
    }
    if (fields.name.includes(tok) || (tokLat && fields.name.includes(tokLat))) score += 14;
  }
  if (product.availability === 'in_stock') score += 4;
  return score;
}

export function matchesBrandSearch(brandName, rawQuery) {
  const query = normalizeSearchText(rawQuery);
  if (!query) return true;
  const normBrand = normalizeSearchText(brandName);
  const aliases = normalizeSearchText(getBrandAliasText(brandName));
  const combined = `${normBrand} ${aliases}`.trim();
  const compact = combined.replace(/\s+/g, '');

  const tokens = query.split(' ').filter(Boolean);
  return tokens.every((tok) => {
    const tokLat = transliterateRuToLat(tok);
    return (
      combined.includes(tok) ||
      compact.includes(tok) ||
      (tokLat && (combined.includes(tokLat) || compact.includes(tokLat)))
    );
  });
}

export function matchesTextTokens(haystack, rawQuery) {
  const query = normalizeSearchText(rawQuery);
  if (!query) return true;
  const normHay = normalizeSearchText(haystack);
  const tokens = query.split(' ').filter(Boolean);
  return tokens.every((tok) => {
    const tokLat = transliterateRuToLat(tok);
    return normHay.includes(tok) || (tokLat && normHay.includes(tokLat));
  });
}
