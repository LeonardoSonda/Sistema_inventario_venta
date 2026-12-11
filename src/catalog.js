import { CATALOG_TIMEOUT_MS, CATALOG_CACHE_HOURS } from './config.js';

const SOURCES = {
  abarrotes: [['openfoodfacts.org', 'Open Food Facts'], ['openbeautyfacts.org', 'Open Beauty Facts']],
  papeleria: [['openproductsfacts.org', 'Open Products Facts']],
  mascotas: [['openpetfoodfacts.org', 'Open Pet Food Facts'], ['openfoodfacts.org', 'Open Food Facts']]
};

const IMAGE_HOST = /^(images|static)\.(openfoodfacts|openbeautyfacts|openproductsfacts|openpetfoodfacts)\.org$/;
const FIELDS = 'code,product_name,brands,quantity,image_front_small_url,image_small_url';
const MAX_REMOTE_IMAGE = 400 * 1024;

let fetchImpl = (...args) => globalThis.fetch(...args);
export const setFetch = (fn) => { fetchImpl = fn; };

const cache = new Map();
const cacheGet = (key) => {
  const hit = cache.get(key);
  if (!hit) return undefined;
  if (hit.expires < Date.now()) { cache.delete(key); return undefined; }
  return hit.value;
};
const cacheSet = (key, value, limit = 500) => {
  if (cache.size >= limit) cache.delete(cache.keys().next().value);
  cache.set(key, { value, expires: Date.now() + CATALOG_CACHE_HOURS * 3600 * 1000 });
};
export const clearCatalogCache = () => cache.clear();

async function request(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CATALOG_TIMEOUT_MS);
  try {
    const response = await fetchImpl(url, { signal: controller.signal, headers: { 'User-Agent': 'TiendaCore/0.13 (inventario y punto de venta)', Accept: 'application/json' } });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response;
  } finally {
    clearTimeout(timer);
  }
}

const text = (value, max) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

export function isAllowedImageUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && IMAGE_HOST.test(url.hostname);
  } catch (_error) {
    return false;
  }
}

function normalize(product, source) {
  const name = text(product?.product_name, 120);
  const barcode = text(product?.code, 14);
  if (!name || !/^\d{6,14}$/.test(barcode)) return null;
  const image = product.image_front_small_url || product.image_small_url || '';
  return {
    barcode,
    name,
    brand: text(String(product.brands || '').split(',')[0], 60),
    quantity: text(product.quantity, 40),
    image_url: isAllowedImageUrl(image) ? image : null,
    source
  };
}

const hostsFor = (giro) => SOURCES[giro] || SOURCES.abarrotes;

export async function searchCatalog(query, giro) {
  const q = text(query, 60);
  const key = `s|${giro}|${q.toLowerCase()}`;
  const cached = cacheGet(key);
  if (cached) return cached;
  const run = async (host, label, withCountry) => {
    const params = new URLSearchParams({ search_terms: q, search_simple: '1', action: 'process', json: '1', page_size: '12', fields: FIELDS });
    if (withCountry) {
      params.set('tagtype_0', 'countries');
      params.set('tag_contains_0', 'contains');
      params.set('tag_0', 'mexico');
    }
    const response = await request(`https://world.${host}/cgi/search.pl?${params}`);
    return ((await response.json()).products || []).map((item) => normalize(item, label)).filter(Boolean);
  };
  const collect = async (withCountry) => {
    const settled = await Promise.allSettled(hostsFor(giro).map(([host, label]) => run(host, label, withCountry)));
    return { rows: settled.flatMap((item) => (item.status === 'fulfilled' ? item.value : [])), failed: settled.every((item) => item.status === 'rejected') };
  };
  let { rows, failed } = await collect(true);
  if (rows.length < 4 && !failed) {
    const wide = await collect(false);
    rows = [...rows, ...wide.rows];
  }
  const seen = new Set();
  const results = rows.filter((row) => !seen.has(row.barcode) && seen.add(row.barcode)).slice(0, 12);
  const value = { results, offline: failed };
  if (!failed) cacheSet(key, value);
  return value;
}

export async function lookupBarcode(code, giro) {
  const key = `b|${giro}|${code}`;
  const cached = cacheGet(key);
  if (cached) return cached;
  let failures = 0;
  const sources = hostsFor(giro);
  for (const [host, label] of sources) {
    try {
      const response = await request(`https://world.${host}/api/v2/product/${code}.json?fields=${FIELDS}`);
      const body = await response.json();
      const product = body?.status === 1 ? normalize({ ...body.product, code: body.product?.code || code }, label) : null;
      if (product) {
        const value = { found: true, product, offline: false };
        cacheSet(key, value);
        return value;
      }
    } catch (_error) {
      failures += 1;
    }
  }
  const value = { found: false, product: null, offline: failures === sources.length };
  if (!value.offline) cacheSet(key, value);
  return value;
}

export async function downloadImage(url) {
  if (!isAllowedImageUrl(url)) throw new Error('Solo se aceptan imagenes del catalogo en linea');
  const key = `i|${url}`;
  const cached = cacheGet(key);
  if (cached) return cached;
  const response = await request(url);
  const declared = Number(response.headers.get('content-length') || 0);
  if (declared > MAX_REMOTE_IMAGE) throw new Error('La imagen es demasiado grande');
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length > MAX_REMOTE_IMAGE) throw new Error('La imagen es demasiado grande');
  cacheSet(key, buffer, 150);
  return buffer;
}
