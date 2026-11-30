// Serverless CDEK PVZ (Pickup Point) Lookup API
// Uses official CDEK API v2 when CDEK_CLIENT_ID + CDEK_CLIENT_SECRET are configured,
// otherwise uses Turso-cached OpenStreetMap Overpass API with exact building polygon
// containment + nearby building resolution and Nominatim/Photon fallbacks.
import { getClientIpHash, checkRateLimit } from '../lib/rateLimit.js';
import {
  isTursoConfigured,
  getTursoDb,
  readCdekPvzCache,
  writeCdekPvzCache
} from '../lib/turso.js';

const NOMINATIM_SEARCH_URL = 'https://nominatim.openstreetmap.org/search';
const NOMINATIM_REVERSE_URL = 'https://nominatim.openstreetmap.org/reverse';
const PHOTON_SEARCH_URL = 'https://photon.komoot.io/api/';
const OVERPASS_ENDPOINTS = [
  'https://overpass.openstreetmap.fr/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass-api.de/api/interpreter'
];
const CDEK_AUTH_URL = 'https://api.cdek.ru/v2/oauth/token';
const CDEK_PVZ_URL = 'https://api.cdek.ru/v2/deliverypoints';
const USER_AGENT = 'SCREDTRES-Store/1.0';
const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const KNOWN_CITY_CENTERS = {
  'москва': { lat: 55.7558, lon: 37.6173, dLat: 0.075, dLon: 0.115 },
  'санкт-петербург': { lat: 59.9343, lon: 30.3351, dLat: 0.075, dLon: 0.115 },
  'спб': { lat: 59.9343, lon: 30.3351, dLat: 0.075, dLon: 0.115 },
  'благовещенск': { lat: 50.2796, lon: 127.5405, dLat: 0.065, dLon: 0.095 },
  'краснодар': { lat: 45.0355, lon: 38.9753, dLat: 0.065, dLon: 0.095 },
  'екатеринбург': { lat: 56.8389, lon: 60.6057, dLat: 0.07, dLon: 0.105 },
  'новосибирск': { lat: 55.0084, lon: 82.9357, dLat: 0.07, dLon: 0.105 },
  'казань': { lat: 55.7961, lon: 49.1064, dLat: 0.065, dLon: 0.095 },
  'нижний новгород': { lat: 56.3269, lon: 44.0059, dLat: 0.065, dLon: 0.095 },
  'челябинск': { lat: 55.1644, lon: 61.4368, dLat: 0.065, dLon: 0.095 },
  'самара': { lat: 53.1959, lon: 50.1002, dLat: 0.065, dLon: 0.095 },
  'ростов-на-дону': { lat: 47.2357, lon: 39.7015, dLat: 0.065, dLon: 0.095 },
  'уфа': { lat: 54.7388, lon: 55.9721, dLat: 0.065, dLon: 0.095 },
  'красноярск': { lat: 56.0153, lon: 92.8932, dLat: 0.065, dLon: 0.095 },
  'пермь': { lat: 58.0105, lon: 56.2502, dLat: 0.065, dLon: 0.095 },
  'воронеж': { lat: 51.672, lon: 39.1843, dLat: 0.065, dLon: 0.095 },
  'волгоград': { lat: 48.708, lon: 44.5133, dLat: 0.065, dLon: 0.095 },
  'хабаровск': { lat: 48.4802, lon: 135.0719, dLat: 0.065, dLon: 0.095 },
  'владивосток': { lat: 43.1155, lon: 131.8855, dLat: 0.065, dLon: 0.095 },
  'иркутск': { lat: 52.2869, lon: 104.305, dLat: 0.065, dLon: 0.095 },
  'сочи': { lat: 43.5855, lon: 39.7231, dLat: 0.065, dLon: 0.095 },
  'тюмень': { lat: 57.1553, lon: 65.5619, dLat: 0.065, dLon: 0.095 }
};

let cachedCdekToken = null;
let cachedCdekTokenExp = 0;

function haversineMeters(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

function formatOsmOpeningHours(raw) {
  if (!raw || typeof raw !== 'string') return '';
  return raw
    .replace(/Mo-Fr/g, 'Пн–Пт')
    .replace(/Mo-Su/g, 'Ежедневно')
    .replace(/Sa-Su/g, 'Сб–Вс')
    .replace(/Sa/g, 'Сб')
    .replace(/Su/g, 'Вс')
    .replace(/;/g, ', ')
    .trim();
}

function cleanStr(val, maxLen = 120) {
  return String(val || '')
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLen);
}

function normalizeStreetKey(street) {
  return String(street || '')
    .toLowerCase()
    .replace(/\b(улица|ул\.?|проспект|пр-?кт|пр\.?|переулок|пер\.?|шоссе|ш\.?|бульвар|б-р|площадь|пл\.?|проезд|пр-д|набережная|наб\.?)\b/gi, '')
    .replace(/[.,]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function streetsMatch(a, b) {
  const ka = normalizeStreetKey(a);
  const kb = normalizeStreetKey(b);
  if (!ka || !kb) return false;
  return ka === kb || ka.includes(kb) || kb.includes(ka);
}

function extractPvzCode(tags = {}) {
  const explicit = cleanStr(tags['ref:cdek'] || tags.ref || '', 32);
  if (explicit && /^[A-ZА-ЯЁ0-9_-]{2,16}$/i.test(explicit)) return explicit.toUpperCase();
  const text = `${tags.name || ''} ${tags.description || ''}`;
  const match = text.match(/\b([A-Z]{2,5}\d{1,5})\b/);
  return match ? match[1] : '';
}

function formatShortAddress(street, house) {
  const s = cleanStr(street, 140);
  const h = cleanStr(house, 40);
  if (s && h) return `${s}, ${h}`;
  return s || h;
}

function pointInRing(lat, lon, ring) {
  if (!Array.isArray(ring) || ring.length < 3) return false;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = Number(ring[i]?.lat);
    const yi = Number(ring[i]?.lon);
    const xj = Number(ring[j]?.lat);
    const yj = Number(ring[j]?.lon);
    if (!Number.isFinite(xi) || !Number.isFinite(yi) || !Number.isFinite(xj) || !Number.isFinite(yj)) {
      continue;
    }
    const intersects =
      (yi > lon) !== (yj > lon) &&
      lat < ((xj - xi) * (lon - yi)) / (yj - yi + 1e-15) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

function pointInOsmBuilding(lat, lon, el) {
  if (!el) return false;
  if (el.bounds) {
    const b = el.bounds;
    if (lat < b.minlat || lat > b.maxlat || lon < b.minlon || lon > b.maxlon) {
      return false;
    }
  }
  if (el.type === 'way' && Array.isArray(el.geometry)) {
    return pointInRing(lat, lon, el.geometry);
  }
  if (el.type === 'relation' && Array.isArray(el.members)) {
    const outers = [];
    const inners = [];
    for (const m of el.members) {
      if (!Array.isArray(m.geometry) || m.geometry.length < 3) continue;
      if (m.role === 'inner') inners.push(m.geometry);
      else outers.push(m.geometry);
    }
    const insideOuter = outers.some((ring) => pointInRing(lat, lon, ring));
    if (!insideOuter) return false;
    const insideHole = inners.some((ring) => pointInRing(lat, lon, ring));
    return !insideHole;
  }
  return false;
}

async function getCdekAccessToken() {
  const clientId = (process.env.CDEK_CLIENT_ID || '').trim();
  const clientSecret = (process.env.CDEK_CLIENT_SECRET || '').trim();
  if (!clientId || !clientSecret) return null;

  const now = Date.now();
  if (cachedCdekToken && now < cachedCdekTokenExp - 30_000) {
    return cachedCdekToken;
  }

  const body = new URLSearchParams({
    grant_type: 'client_credentials',
    client_id: clientId,
    client_secret: clientSecret
  });

  const res = await fetch(CDEK_AUTH_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
    signal: AbortSignal.timeout(5000)
  });
  if (!res.ok) return null;
  const data = await res.json();
  if (!data?.access_token) return null;

  cachedCdekToken = data.access_token;
  cachedCdekTokenExp = now + (Number(data.expires_in) || 3600) * 1000;
  return cachedCdekToken;
}

async function fetchOfficialCdekPoints({ city, lat, lon }) {
  const token = await getCdekAccessToken();
  if (!token) return null;

  const params = new URLSearchParams({ type: 'PVZ', country_code: 'RU', lang: 'rus' });
  if (city) params.set('city', city);

  const res = await fetch(`${CDEK_PVZ_URL}?${params.toString()}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    signal: AbortSignal.timeout(6500)
  });
  if (!res.ok) return null;
  const list = await res.json();
  if (!Array.isArray(list)) return null;

  const points = [];
  for (const item of list) {
    const loc = item?.location;
    const pLat = Number(loc?.latitude);
    const pLon = Number(loc?.longitude);
    if (!Number.isFinite(pLat) || !Number.isFinite(pLon)) continue;

    const pCity = cleanStr(loc?.city || city, 80);
    const shortAddr = cleanStr(loc?.address || loc?.address_full || '', 200);
    if (!shortAddr) continue;

    points.push({
      id: `cdek-${item.code}`,
      code: cleanStr(item.code, 32),
      name: cleanStr(item.name || `ПВЗ СДЭК ${item.code}`, 120),
      city: pCity,
      address: shortAddr,
      workTime: cleanStr(item.work_time || '', 120),
      lat: pLat,
      lon: pLon,
      hasHouse: /\d/.test(shortAddr),
      distance:
        Number.isFinite(lat) && Number.isFinite(lon)
          ? haversineMeters(lat, lon, pLat, pLon)
          : null,
      source: 'cdek'
    });
  }

  if (Number.isFinite(lat) && Number.isFinite(lon)) {
    points.sort((a, b) => (a.distance ?? Infinity) - (b.distance ?? Infinity));
  }
  return points.slice(0, 120);
}

async function postOverpass(query, timeoutMs = 6500, primaryOnly = false) {
  const count = primaryOnly ? 1 : OVERPASS_ENDPOINTS.length;
  for (let i = 0; i < count; i++) {
    const endpoint = OVERPASS_ENDPOINTS[i];
    const perTryTimeout = i === 0 ? timeoutMs : Math.min(timeoutMs, 3000);
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
          'User-Agent': USER_AGENT
        },
        body: 'data=' + encodeURIComponent(query),
        signal: AbortSignal.timeout(perTryTimeout)
      });
      if (!res.ok) continue;
      const text = await res.text();
      if (!text || text.trim()[0] !== '{') continue;
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed?.elements)) {
        return parsed.elements;
      }
    } catch {
      // Try next Overpass mirror
    }
  }
  return null;
}

async function reverseGeocodeNominatim(lat, lon) {
  const params = new URLSearchParams({
    format: 'jsonv2',
    lat: String(lat),
    lon: String(lon),
    addressdetails: '1',
    'accept-language': 'ru'
  });
  const res = await fetch(`${NOMINATIM_REVERSE_URL}?${params.toString()}`, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
    signal: AbortSignal.timeout(4000)
  });
  if (!res.ok) return null;
  const data = await res.json();
  const addr = data?.address || {};
  const city =
    addr.city || addr.town || addr.village || addr.municipality || addr.state || '';
  const road =
    addr.road ||
    addr.pedestrian ||
    addr.residential ||
    addr.square ||
    addr.place ||
    addr.suburb ||
    addr.neighbourhood ||
    '';
  const house = addr.house_number || '';
  const address = formatShortAddress(road, house);
  return {
    city: cleanStr(city, 80),
    street: cleanStr(road, 140),
    house: cleanStr(house, 40),
    address: cleanStr(address, 200),
    hasHouse: Boolean(house)
  };
}

async function reverseGeocodeOverpass(lat, lon) {
  const query = `
[out:json][timeout:6];
node(around:45,${lat},${lon})["addr:housenumber"]->.nearNodes;
way(around:45,${lat},${lon})["addr:housenumber"]->.nearWays;
(.nearNodes;.nearWays;);
out center;
`;
  const elements = await postOverpass(query, 5000);
  if (!elements || elements.length === 0) return null;

  let best = null;
  let bestDist = Infinity;
  for (const el of elements) {
    const elat = Number(el.lat ?? el.center?.lat);
    const elon = Number(el.lon ?? el.center?.lon);
    const house = el.tags?.['addr:housenumber'];
    if (!house || !Number.isFinite(elat) || !Number.isFinite(elon)) continue;
    const dist = haversineMeters(lat, lon, elat, elon);
    if (dist < bestDist) {
      bestDist = dist;
      best = el;
    }
  }
  if (!best) return null;

  const street =
    best.tags['addr:street'] ||
    best.tags['addr:place'] ||
    best.tags['addr:suburb'] ||
    '';
  const house = best.tags['addr:housenumber'] || '';
  const city = best.tags['addr:city'] || '';
  const address = formatShortAddress(street, house);
  return {
    city: cleanStr(city, 80),
    street: cleanStr(street, 140),
    house: cleanStr(house, 40),
    address: cleanStr(address, 200),
    hasHouse: Boolean(house)
  };
}

async function reverseGeocode(lat, lon) {
  const nom = await reverseGeocodeNominatim(lat, lon).catch(() => null);
  if (nom?.hasHouse && nom?.address) {
    return nom;
  }

  const ovp = await reverseGeocodeOverpass(lat, lon).catch(() => null);
  if (ovp?.hasHouse) {
    const mergedStreet = nom?.street || ovp.street;
    const mergedAddress = formatShortAddress(mergedStreet, ovp.house) || ovp.address;
    return {
      city: nom?.city || ovp.city || '',
      street: mergedStreet,
      house: ovp.house,
      address: cleanStr(mergedAddress, 200),
      hasHouse: true
    };
  }

  return nom || ovp || null;
}

async function geocodeCityCenterAndBox(city) {
  const known = KNOWN_CITY_CENTERS[String(city || '').trim().toLowerCase()];
  if (known) {
    return {
      lat: known.lat,
      lon: known.lon,
      bbox: {
        s: known.lat - known.dLat,
        w: known.lon - known.dLon,
        n: known.lat + known.dLat,
        e: known.lon + known.dLon
      }
    };
  }

  try {
    const params = new URLSearchParams({
      format: 'jsonv2',
      city,
      countrycodes: 'ru,by,kz',
      'accept-language': 'ru',
      limit: '3'
    });
    const res = await fetch(`${NOMINATIM_SEARCH_URL}?${params.toString()}`, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      signal: AbortSignal.timeout(3500)
    });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data) && data.length > 0) {
        const picked =
          data.find((d) => ['city', 'town', 'administrative'].includes(d.type)) || data[0];
        const lat = Number(picked.lat);
        const lon = Number(picked.lon);
        if (Number.isFinite(lat) && Number.isFinite(lon)) {
          let dLat = 0.065;
          let dLon = 0.10;
          if (Array.isArray(picked.boundingbox) && picked.boundingbox.length === 4) {
            const s = Number(picked.boundingbox[0]);
            const n = Number(picked.boundingbox[1]);
            const w = Number(picked.boundingbox[2]);
            const e = Number(picked.boundingbox[3]);
            if ([s, n, w, e].every(Number.isFinite)) {
              dLat = Math.min(0.075, Math.max(0.05, (n - s) / 2));
              dLon = Math.min(0.115, Math.max(0.08, (e - w) / 2));
            }
          }
          return {
            lat,
            lon,
            bbox: {
              s: lat - dLat,
              w: lon - dLon,
              n: lat + dLat,
              e: lon + dLon
            }
          };
        }
      }
    }
  } catch {
    // Fall through to Photon city lookup
  }

  try {
    const phoRes = await fetch(
      `${PHOTON_SEARCH_URL}?q=${encodeURIComponent(city)}&limit=5`,
      {
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
        signal: AbortSignal.timeout(3500)
      }
    );
    if (phoRes.ok) {
      const phoData = await phoRes.json();
      const feat = (phoData?.features || []).find((f) =>
        ['RU', 'BY', 'KZ'].includes(String(f?.properties?.countrycode || '').toUpperCase())
      ) || phoData?.features?.[0];
      const coords = feat?.geometry?.coordinates;
      const lon = Number(coords?.[0]);
      const lat = Number(coords?.[1]);
      if (Number.isFinite(lat) && Number.isFinite(lon)) {
        return {
          lat,
          lon,
          bbox: buildClampedAreaBbox(lat, lon, 0.065, 0.1)
        };
      }
    }
  } catch {
    // Unreachable
  }

  return null;
}

function buildClampedAreaBbox(lat, lon, dLat = 0.08, dLon = 0.13) {
  return {
    s: Math.max(-85, lat - dLat),
    w: Math.max(-180, lon - dLon),
    n: Math.min(85, lat + dLat),
    e: Math.min(180, lon + dLon)
  };
}

function isInsideBbox(lat, lon, bbox) {
  if (!bbox) return true;
  return lat >= bbox.s && lat <= bbox.n && lon >= bbox.w && lon <= bbox.e;
}

function pickBestNearbyAddress(pvz, addrElements, maxDistMeters = 55) {
  let best = null;
  let bestScore = Infinity;

  for (const el of addrElements) {
    const tags = el.tags || {};
    const house = cleanStr(tags['addr:housenumber'], 40);
    if (!house) continue;
    const elat = Number(el.lat ?? el.center?.lat);
    const elon = Number(el.lon ?? el.center?.lon);
    if (!Number.isFinite(elat) || !Number.isFinite(elon)) continue;

    const dist = haversineMeters(pvz.lat, pvz.lon, elat, elon);
    if (dist > maxDistMeters) continue;

    const elStreet = cleanStr(
      tags['addr:street'] || tags['addr:place'] || tags['addr:suburb'] || '',
      140
    );

    let score = dist;
    if (pvz.ownStreet && elStreet) {
      if (streetsMatch(pvz.ownStreet, elStreet)) {
        score -= 25;
      } else {
        score += 40;
      }
    }
    // Prefer building polygons over standalone nodes at comparable distances
    if (el.type === 'way' || el.type === 'relation') {
      score -= 6;
    }

    if (score < bestScore) {
      bestScore = score;
      best = {
        street: elStreet || pvz.ownStreet,
        house,
        city: cleanStr(tags['addr:city'] || '', 80)
      };
    }
  }

  return best;
}

async function queryOverpassPvz({ bbox, fallbackCity, refLat, refLon }) {
  const boxStr = `${bbox.s.toFixed(5)},${bbox.w.toFixed(5)},${bbox.n.toFixed(5)},${bbox.e.toFixed(5)}`;
  const query = `
[out:json][timeout:8];
(
  nwr["brand"~"СДЭК|CDEK",i](${boxStr});
  nwr["operator"~"СДЭК|CDEK",i](${boxStr});
  nwr["name"~"СДЭК|CDEK",i](${boxStr});
)->.pvz;
.pvz out center;
node.pvz;
is_in->.areas;
way(pivot.areas)["addr:housenumber"]->.ways;
.ways out geom;
relation(pivot.areas)["addr:housenumber"]->.rels;
.rels out center;
`;

  const elements = await postOverpass(query, 8000, true);
  if (!elements) return null;

  const pvzRaw = [];
  const buildingWays = [];
  const buildingRels = [];

  for (const el of elements) {
    const tags = el.tags || {};
    const text = `${tags.name || ''} ${tags['name:ru'] || ''} ${tags['name:en'] || ''} ${tags.brand || ''} ${tags.operator || ''}`;
    if (/сдэк|cdek/i.test(text) && (tags.amenity || tags.shop || tags.office || tags.brand || tags.operator || tags.name)) {
      pvzRaw.push(el);
      continue;
    }
    if (tags['addr:housenumber']) {
      if (el.type === 'way') buildingWays.push(el);
      else if (el.type === 'relation') buildingRels.push(el);
    }
  }

  const seen = new Set();
  const points = [];
  const unresolvedIndices = [];

  for (const el of pvzRaw) {
    const lat = Number(el.lat ?? el.center?.lat);
    const lon = Number(el.lon ?? el.center?.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    if (!isInsideBbox(lat, lon, bbox)) continue;

    const dedupeKey = `${lat.toFixed(4)}:${lon.toFixed(4)}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    const tags = el.tags || {};
    let ownStreet = cleanStr(
      tags['addr:street'] || tags['addr:place'] || tags['addr:suburb'] || '',
      140
    );
    let ownHouse = cleanStr(tags['addr:housenumber'] || '', 40);

    // Parse tags['addr:full'] if explicit tags are absent
    if ((!ownStreet || !ownHouse) && tags['addr:full']) {
      const parts = String(tags['addr:full'])
        .split(',')
        .map((p) => p.trim())
        .filter(Boolean)
        .filter((p) => !/^\d{6}$/.test(p) && !/россия|russia|область|край|район/i.test(p));
      if (parts.length >= 2 && /\d/.test(parts[parts.length - 1])) {
        if (!ownHouse) ownHouse = cleanStr(parts[parts.length - 1], 40);
        if (!ownStreet) ownStreet = cleanStr(parts[parts.length - 2], 140);
      }
    }

    let resolvedStreet = ownStreet;
    let resolvedHouse = ownHouse;
    let resolvedCity = cleanStr(tags['addr:city'] || fallbackCity || '', 80);

    // 1. Exact geometric containment inside building polygon (way) or is_in relation match
    if (!resolvedHouse) {
      const matchingWays = buildingWays.filter((b) => pointInOsmBuilding(lat, lon, b));
      let chosen = null;
      if (matchingWays.length > 0) {
        if (ownStreet) {
          chosen = matchingWays.find((b) =>
            streetsMatch(ownStreet, b.tags?.['addr:street'] || b.tags?.['addr:place'] || '')
          );
        }
        chosen = chosen || matchingWays[0];
      }
      if (chosen?.tags) {
        resolvedHouse = cleanStr(chosen.tags['addr:housenumber'] || '', 40);
        const bStreet = cleanStr(
          chosen.tags['addr:street'] || chosen.tags['addr:place'] || chosen.tags['addr:suburb'] || '',
          140
        );
        if (bStreet && (!resolvedStreet || streetsMatch(resolvedStreet, bStreet))) {
          resolvedStreet = bStreet;
        } else if (!resolvedStreet) {
          resolvedStreet = bStreet;
        }
        if (chosen.tags['addr:city']) {
          resolvedCity = cleanStr(chosen.tags['addr:city'], 80);
        }
      } else if (buildingRels.length > 0) {
        const relMatch = pickBestNearbyAddress({ lat, lon, ownStreet }, buildingRels, 140);
        if (relMatch?.house) {
          resolvedHouse = relMatch.house;
          if (relMatch.street && (!resolvedStreet || streetsMatch(resolvedStreet, relMatch.street))) {
            resolvedStreet = relMatch.street;
          } else if (!resolvedStreet) {
            resolvedStreet = relMatch.street;
          }
          if (relMatch.city) resolvedCity = relMatch.city;
        }
      }
    }

    const idx = points.length;
    const shortAddr = formatShortAddress(resolvedStreet, resolvedHouse);
    const hasHouse = Boolean(resolvedHouse && /\d/.test(resolvedHouse));

    points.push({
      id: `osm-${el.type}-${el.id}`,
      code: extractPvzCode(tags),
      name: cleanStr(tags.name || 'ПВЗ СДЭК', 100),
      city: resolvedCity,
      ownStreet,
      address: cleanStr(shortAddr || 'ПВЗ СДЭК', 200),
      workTime: cleanStr(formatOsmOpeningHours(tags.opening_hours || ''), 120),
      lat,
      lon,
      hasHouse,
      distance:
        Number.isFinite(refLat) && Number.isFinite(refLon)
          ? haversineMeters(refLat, refLon, lat, lon)
          : null,
      source: 'overpass'
    });

    if (!hasHouse) {
      unresolvedIndices.push(idx);
    }
  }

  // 2. Targeted Overpass around:45 for remaining pins outside building ways
  if (unresolvedIndices.length > 0) {
    const sortedIndices = [...unresolvedIndices].sort(
      (ia, ib) => (points[ia].distance ?? Infinity) - (points[ib].distance ?? Infinity)
    );
    const subset = sortedIndices.slice(0, 22);
    const clauses = subset
      .map((i) => {
        const p = points[i];
        return `nwr(around:45,${p.lat.toFixed(6)},${p.lon.toFixed(6)})["addr:housenumber"];`;
      })
      .join('');
    const nearQuery = `[out:json][timeout:5];(${clauses});out center;`;
    const nearEls = await postOverpass(nearQuery, 5200, true);
    if (nearEls && nearEls.length > 0) {
      for (const i of subset) {
        const p = points[i];
        const match = pickBestNearbyAddress(p, nearEls, 55);
        if (match?.house) {
          const street = p.ownStreet || match.street;
          const full = formatShortAddress(street, match.house);
          if (full) {
            p.address = cleanStr(full, 200);
            p.hasHouse = /\d/.test(match.house);
            if (!p.city && match.city) p.city = match.city;
          }
        }
      }
    }
  }

  // 3. Final Nominatim reverse enrichment for up to 4 remaining points
  const stillMissing = points.filter((p) => !p.hasHouse).slice(0, 4);
  if (stillMissing.length > 0) {
    await Promise.allSettled(
      stillMissing.map(async (p) => {
        const rev = await reverseGeocodeNominatim(p.lat, p.lon).catch(() => null);
        if (rev?.hasHouse) {
          const street = p.ownStreet || rev.street;
          const full = formatShortAddress(street, rev.house) || rev.address;
          if (full) {
            p.address = cleanStr(full, 200);
            p.hasHouse = true;
          }
          if (!p.city && rev.city) p.city = rev.city;
        }
      })
    );
  }

  // Strip temporary internal helper property before caching/returning
  return points.map(({ ownStreet: _drop, ...cleanPoint }) => cleanPoint);
}

async function queryNominatimAndPhotonFallback({ city, bbox, refLat, refLon }) {
  const nomParams = new URLSearchParams({
    format: 'jsonv2',
    addressdetails: '1',
    extratags: '1',
    countrycodes: 'ru,by,kz',
    'accept-language': 'ru',
    limit: '50',
    q: 'СДЭК'
  });
  if (bbox) {
    nomParams.set(
      'viewbox',
      `${bbox.w.toFixed(5)},${bbox.n.toFixed(5)},${bbox.e.toFixed(5)},${bbox.s.toFixed(5)}`
    );
    nomParams.set('bounded', '1');
  } else if (city) {
    nomParams.set('q', `СДЭК ${city}`);
  }

  const phoParams = new URLSearchParams({
    q: city ? `СДЭК ${city}` : 'СДЭК',
    limit: '50'
  });
  if (Number.isFinite(refLat) && Number.isFinite(refLon)) {
    phoParams.set('lat', String(refLat));
    phoParams.set('lon', String(refLon));
  }

  const [nomRes, phoRes] = await Promise.all([
    fetch(`${NOMINATIM_SEARCH_URL}?${nomParams.toString()}`, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      signal: AbortSignal.timeout(5500)
    }).catch(() => null),
    fetch(`${PHOTON_SEARCH_URL}?${phoParams.toString()}`, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      signal: AbortSignal.timeout(4500)
    }).catch(() => null)
  ]);

  const seen = new Set();
  const points = [];

  if (nomRes?.ok) {
    const nomData = await nomRes.json().catch(() => []);
    for (const item of Array.isArray(nomData) ? nomData : []) {
      const pLat = Number(item?.lat);
      const pLon = Number(item?.lon);
      if (!Number.isFinite(pLat) || !Number.isFinite(pLon)) continue;
      if (!isInsideBbox(pLat, pLon, bbox)) continue;
      const text = `${item.name || ''} ${item.display_name || ''}`;
      if (!/сдэк|cdek/i.test(text)) continue;

      const key = `${pLat.toFixed(4)}:${pLon.toFixed(4)}`;
      if (seen.has(key)) continue;
      seen.add(key);

      const addr = item.address || {};
      const pCity = cleanStr(
        addr.city || addr.town || addr.village || addr.municipality || city,
        80
      );
      const road =
        addr.road || addr.pedestrian || addr.residential || addr.square || addr.place || addr.suburb || '';
      const house = addr.house_number || '';
      const shortAddr = formatShortAddress(road, house);
      const hasHouse = Boolean(house && /\d/.test(house));

      points.push({
        id: `osm-${item.osm_id || key}`,
        code: extractPvzCode(item.extratags || {}),
        name: cleanStr(item.name || 'ПВЗ СДЭК', 100),
        city: pCity,
        address: cleanStr(shortAddr || 'ПВЗ СДЭК', 200),
        workTime: cleanStr(formatOsmOpeningHours(item.extratags?.opening_hours || ''), 120),
        lat: pLat,
        lon: pLon,
        hasHouse,
        distance:
          Number.isFinite(refLat) && Number.isFinite(refLon)
            ? haversineMeters(refLat, refLon, pLat, pLon)
            : null,
        source: 'osm'
      });
    }
  }

  if (phoRes?.ok) {
    const phoData = await phoRes.json().catch(() => null);
    for (const feat of Array.isArray(phoData?.features) ? phoData.features : []) {
      const coords = feat?.geometry?.coordinates;
      const pLon = Number(coords?.[0]);
      const pLat = Number(coords?.[1]);
      if (!Number.isFinite(pLat) || !Number.isFinite(pLon)) continue;
      if (!isInsideBbox(pLat, pLon, bbox)) continue;
      const props = feat.properties || {};
      if (!/сдэк|cdek/i.test(`${props.name || ''}`)) continue;

      const key = `${pLat.toFixed(4)}:${pLon.toFixed(4)}`;
      if (seen.has(key)) continue;
      seen.add(key);

      const road = props.street || props.district || '';
      const house = props.housenumber || '';
      const shortAddr = formatShortAddress(road, house);
      const hasHouse = Boolean(house && /\d/.test(house));

      points.push({
        id: `osm-pho-${props.osm_id || key}`,
        code: '',
        name: cleanStr(props.name || 'ПВЗ СДЭК', 100),
        city: cleanStr(props.city || city || '', 80),
        address: cleanStr(shortAddr || 'ПВЗ СДЭК', 200),
        workTime: '',
        lat: pLat,
        lon: pLon,
        hasHouse,
        distance:
          Number.isFinite(refLat) && Number.isFinite(refLon)
            ? haversineMeters(refLat, refLon, pLat, pLon)
            : null,
        source: 'osm'
      });
    }
  }

  // Enrich missing house numbers via batched Overpass around:45, then Nominatim fallback
  const missingAll = points.filter((p) => !p.hasHouse);
  if (missingAll.length > 0) {
    const batch = missingAll.slice(0, 25);
    const clauses = batch
      .map((p) => `nwr(around:45,${p.lat.toFixed(6)},${p.lon.toFixed(6)})["addr:housenumber"];`)
      .join('');
    const nearEls = await postOverpass(`[out:json][timeout:4];(${clauses});out center;`, 4500, true);
    if (nearEls && nearEls.length > 0) {
      for (const p of batch) {
        const match = pickBestNearbyAddress({ lat: p.lat, lon: p.lon, ownStreet: '' }, nearEls, 55);
        if (match?.house) {
          const full = formatShortAddress(match.street, match.house);
          if (full) {
            p.address = cleanStr(full, 200);
            p.hasHouse = /\d/.test(match.house);
            if (!p.city && match.city) p.city = match.city;
          }
        }
      }
    }
  }

  const missing = points.filter((p) => !p.hasHouse).slice(0, 6);
  if (missing.length > 0) {
    await Promise.allSettled(
      missing.map(async (p) => {
        const rev = await reverseGeocodeNominatim(p.lat, p.lon).catch(() => null);
        if (rev?.hasHouse && rev?.address) {
          p.address = rev.address;
          p.hasHouse = true;
          if (!p.city && rev.city) p.city = rev.city;
        }
      })
    );
  }

  return points;
}

function finalizePointDistances(points, refLat, refLon) {
  const withDist = points.map((p) => ({
    ...p,
    distance:
      Number.isFinite(refLat) && Number.isFinite(refLon)
        ? haversineMeters(refLat, refLon, p.lat, p.lon)
        : p.distance ?? null
  }));

  if (Number.isFinite(refLat) && Number.isFinite(refLon)) {
    withDist.sort((a, b) => (a.distance ?? Infinity) - (b.distance ?? Infinity));
  }
  return withDist;
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
  }

  const ipHash = getClientIpHash(req);
  const rate = checkRateLimit(`pvz:${ipHash}`, { windowMs: 60000, max: 35 });
  if (!rate.allowed) {
    res.setHeader('Retry-After', String(Math.ceil(rate.retryAfterMs / 1000)));
    return res.status(429).json({ ok: false, points: [], error: 'Слишком много запросов карты ПВЗ.' });
  }

  res.setHeader('Cache-Control', 'public, s-maxage=600, stale-while-revalidate=3600');

  const mode = cleanStr(req.query?.mode || 'search', 20);
  const rawLatProvided = req.query?.lat !== undefined && req.query?.lat !== '';
  const rawLonProvided = req.query?.lon !== undefined && req.query?.lon !== '';
  const lat = rawLatProvided ? Number(req.query.lat) : NaN;
  const lon = rawLonProvided ? Number(req.query.lon) : NaN;
  const coordsInRange =
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= -90 &&
    lat <= 90 &&
    lon >= -180 &&
    lon <= 180;

  if ((rawLatProvided || rawLonProvided) && !coordsInRange) {
    return res.status(400).json({ ok: false, points: [], error: 'Некорректные координаты' });
  }

  const hasCoords = coordsInRange;
  let city = cleanStr(req.query?.city || '', 80);

  try {
    if (mode === 'reverse' && hasCoords) {
      const info = await reverseGeocode(lat, lon);
      return res.status(200).json({ ok: Boolean(info), ...(info || {}) });
    }

    let center = hasCoords ? { lat, lon } : null;

    if (hasCoords && !city) {
      const rev = await reverseGeocodeNominatim(lat, lon).catch(() => null);
      if (rev?.city) city = rev.city;
    }

    // 1. Official CDEK API v2 when contract credentials are configured
    const officialPoints = await fetchOfficialCdekPoints({
      city,
      lat: hasCoords ? lat : NaN,
      lon: hasCoords ? lon : NaN
    }).catch(() => null);

    if (officialPoints && officialPoints.length > 0) {
      if (!center) {
        center = { lat: officialPoints[0].lat, lon: officialPoints[0].lon };
      }
      return res.status(200).json({
        ok: true,
        source: 'cdek',
        city,
        center,
        points: officialPoints
      });
    }

    // 2. Determine Turso cache key (area coords take priority when panning the map)
    const effectiveCity = city || (hasCoords ? '' : 'Москва');
    const cacheKey = hasCoords
      ? `v2:geo:${lat.toFixed(2)}:${lon.toFixed(2)}`
      : `v2:city:${effectiveCity.toLowerCase()}`;

    const db = isTursoConfigured() ? await getTursoDb().catch(() => null) : null;
    if (db) {
      const cached = await readCdekPvzCache(db, cacheKey, CACHE_TTL_MS);
      if (cached && cached.points.length > 0) {
        const refLat = hasCoords ? lat : cached.center.lat;
        const refLon = hasCoords ? lon : cached.center.lon;
        const sortedPoints = finalizePointDistances(cached.points, refLat, refLon);
        return res.status(200).json({
          ok: true,
          cached: true,
          source: cached.source,
          city: cached.city || effectiveCity,
          center: center || cached.center,
          points: sortedPoints
        });
      }
    }

    // 3. Resolve tight city bounding box (prevents homonym cities & keeps Overpass fast)
    let bbox = null;
    if (hasCoords) {
      bbox = buildClampedAreaBbox(lat, lon, 0.085, 0.135);
    } else {
      const geoCity = await geocodeCityCenterAndBox(effectiveCity).catch(() => null);
      if (geoCity) {
        center = { lat: geoCity.lat, lon: geoCity.lon };
        bbox = geoCity.bbox;
      }
    }

    const refLat = hasCoords ? lat : center?.lat ?? NaN;
    const refLon = hasCoords ? lon : center?.lon ?? NaN;

    let points = null;
    let resolvedSource = 'overpass';

    if (bbox) {
      points = await queryOverpassPvz({
        bbox,
        fallbackCity: effectiveCity,
        refLat,
        refLon
      }).catch(() => null);
    }

    if (!points || points.length === 0) {
      resolvedSource = 'osm';
      points = await queryNominatimAndPhotonFallback({
        city: effectiveCity,
        bbox,
        refLat,
        refLon
      });
    }

    const finalPoints = finalizePointDistances(points || [], refLat, refLon);

    if (!center && finalPoints.length > 0) {
      center = { lat: finalPoints[0].lat, lon: finalPoints[0].lon };
    }

    const responseCenter = center || { lat: 55.7558, lon: 37.6173 };

    if (db && finalPoints.length > 0) {
      await writeCdekPvzCache(db, {
        cacheKey,
        city: effectiveCity,
        center: responseCenter,
        points: finalPoints,
        source: resolvedSource
      });
    }

    return res.status(200).json({
      ok: true,
      source: resolvedSource,
      city: effectiveCity,
      center: responseCenter,
      points: finalPoints
    });
  } catch {
    return res.status(200).json({
      ok: false,
      serviceUnavailable: true,
      city,
      center: hasCoords ? { lat, lon } : { lat: 55.7558, lon: 37.6173 },
      points: []
    });
  }
}
