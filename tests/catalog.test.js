import test from 'node:test';
import assert from 'node:assert/strict';
import { tempDataDir, startServer, sessions } from './helpers.js';

tempDataDir();
const { provisionUsers } = await import('../src/store.js');
const { setFetch, clearCatalogCache } = await import('../src/catalog.js');
const creds = Object.fromEntries(provisionUsers().map((row) => [row.role, row]));
const { server, base } = await startServer();
test.after(() => server.close());
const ready = sessions(base, creds);

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(40, 7), Buffer.from([0xff, 0xd9])]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40, 1)]);
const GOOD_IMAGE = 'https://images.openfoodfacts.org/images/products/750/101/110/1159/front_es.small.jpg';

let calls = [];
let online = true;
const json = (body) => ({ ok: true, status: 200, headers: new Map(), json: async () => body });
setFetch(async (url) => {
  calls.push(String(url));
  if (!online) throw new Error('sin internet');
  const u = new URL(url);
  if (u.hostname === 'images.openfoodfacts.org') return { ok: true, status: 200, headers: { get: () => String(JPEG.length) }, arrayBuffer: async () => JPEG };
  if (u.pathname === '/cgi/search.pl') {
    return json({
      products: [
        { code: '7501011101159', product_name: 'Papas Sabritas Original', brands: 'Sabritas, Pepsico', quantity: '45 g', image_front_small_url: GOOD_IMAGE },
        { code: '7501011101160', product_name: 'Sabritas Adobadas', brands: 'Sabritas', quantity: '170 g', image_front_small_url: 'https://evil.example/x.jpg' },
        { code: 'abc', product_name: 'Codigo malo', brands: 'X' },
        { code: '7501011101177', product_name: '', brands: 'Sin nombre' }
      ]
    });
  }
  if (u.pathname === '/api/v2/product/7501011101159.json') {
    return json({ status: 1, product: { code: '7501011101159', product_name: 'Papas Sabritas Original', brands: 'Sabritas', quantity: '45 g', image_front_small_url: GOOD_IMAGE } });
  }
  return json({ status: 0 });
});

const send = (c, method, url, body, type) => fetch(base + url, { method, headers: { 'Content-Type': type, 'X-Requested-With': 'tienda', Cookie: c.cookie }, body });

test('solo quien administra inventario consulta el catalogo en linea', async () => {
  const emp = await ready('empleado');
  assert.equal((await emp.get('/api/catalog/search?q=sabritas')).status, 403);
  assert.equal((await emp.get('/api/catalog/barcode/7501011101159')).status, 403);
  assert.equal((await emp.get(`/api/catalog/image?url=${encodeURIComponent(GOOD_IMAGE)}`)).status, 403);
});

test('busqueda por marca: normaliza, descarta basura y quita imagenes de hosts no permitidos', async () => {
  clearCatalogCache();
  const owner = await ready('dueno');
  assert.equal((await owner.get('/api/catalog/search?q=sa')).status, 400);
  const res = await owner.get('/api/catalog/search?q=sabritas');
  assert.equal(res.status, 200, res.text);
  assert.equal(res.json.offline, false);
  assert.equal(res.json.results.length, 2);
  assert.equal(res.json.results[0].brand, 'Sabritas');
  assert.equal(res.json.results[0].image_url, GOOD_IMAGE);
  assert.equal(res.json.results[1].image_url, null);
  assert.ok(calls.some((u) => u.includes('world.openfoodfacts.org') && u.includes('mexico')));
});

test('las respuestas se guardan en memoria: la segunda busqueda no sale a internet', async () => {
  const owner = await ready('dueno');
  await owner.get('/api/catalog/search?q=sabritas');
  calls = [];
  await owner.get('/api/catalog/search?q=sabritas');
  assert.equal(calls.length, 0);
});

test('sin internet responde offline y no falla', async () => {
  clearCatalogCache();
  online = false;
  const owner = await ready('dueno');
  const res = await owner.get('/api/catalog/search?q=galletas');
  assert.equal(res.status, 200);
  assert.deepEqual(res.json, { results: [], offline: true });
  const code = await owner.get('/api/catalog/barcode/7501011101159');
  assert.equal(code.json.offline, true);
  online = true;
});

test('codigo de barras: valida formato, reconoce productos propios y consulta el catalogo', async () => {
  clearCatalogCache();
  const owner = await ready('dueno');
  assert.equal((await owner.get('/api/catalog/barcode/abc')).status, 400);
  assert.equal((await owner.get('/api/catalog/barcode/123')).status, 400);
  const remote = await owner.get('/api/catalog/barcode/7501011101159');
  assert.equal(remote.json.found, true);
  assert.equal(remote.json.product.name, 'Papas Sabritas Original');
  assert.equal((await owner.get('/api/catalog/barcode/7500000000017')).json.found, false);
  const made = await owner.post('/api/products', { barcode: '7500000000017', name: 'Mi producto', item_type: 'producto', sale_price: 10, purchase_price: 5, stock_current: 1, unit_measure: 'pieza' });
  assert.equal(made.status, 201, made.text);
  assert.equal(made.json.internal_code, '7500000000017', 'sin codigo interno usa el de barras');
  const local = await owner.get('/api/catalog/barcode/7500000000017');
  assert.equal(local.json.local.name, 'Mi producto');
  const auto = await owner.post('/api/products', { name: 'Sin ningun codigo', item_type: 'producto', sale_price: 5, purchase_price: 2, stock_current: 0, unit_measure: 'pieza' });
  assert.match(auto.json.internal_code, /^P\d{5}$/);
});

test('el catalogo marca los productos que ya existen en la tienda', async () => {
  const owner = await ready('dueno');
  await owner.post('/api/products', { barcode: '7501011101159', name: 'Papas ya registradas', item_type: 'producto', sale_price: 17, purchase_price: 11, stock_current: 0, unit_measure: 'pieza' });
  const res = await owner.get('/api/catalog/search?q=sabritas');
  assert.ok(res.json.results[0].local_id);
  assert.equal(res.json.results[1].local_id, null);
});

test('imagenes del catalogo: solo hosts permitidos y solo si son imagenes', async () => {
  const owner = await ready('dueno');
  const ok = await owner.raw('GET', `/api/catalog/image?url=${encodeURIComponent(GOOD_IMAGE)}`);
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get('content-type'), 'image/jpeg');
  assert.equal((await owner.get(`/api/catalog/image?url=${encodeURIComponent('https://evil.example/a.jpg')}`)).status, 400);
  assert.equal((await owner.get(`/api/catalog/image?url=${encodeURIComponent('http://images.openfoodfacts.org/a.jpg')}`)).status, 400);
  assert.equal((await owner.get(`/api/catalog/image?url=${encodeURIComponent('https://images.openfoodfacts.org.evil.example/a.jpg')}`)).status, 400);
  assert.equal((await owner.get(`/api/catalog/image?url=${encodeURIComponent('http://169.254.169.254/latest')}`)).status, 400);
});

test('foto de producto: subir, ver, validar y borrar', async () => {
  const owner = await ready('dueno');
  const emp = await ready('empleado');
  const product = (await owner.get('/api/products')).json[0];
  assert.equal((await emp.get(`/api/products/${product.id}/image`)).status, 404);

  const up = await send(owner, 'POST', `/api/products/${product.id}/image`, JPEG, 'image/jpeg');
  assert.equal(up.status, 201);
  const shown = await fetch(`${base}/api/products/${product.id}/image`, { headers: { Cookie: emp.cookie } });
  assert.equal(shown.status, 200, 'el cajero puede ver la foto');
  assert.equal(shown.headers.get('content-type'), 'image/jpeg');
  assert.deepEqual(Buffer.from(await shown.arrayBuffer()), JPEG);
  assert.equal((await owner.get('/api/products')).json[0].image.mime, 'image/jpeg');

  assert.equal((await send(emp, 'POST', `/api/products/${product.id}/image`, JPEG, 'image/jpeg')).status, 403);
  assert.equal((await send(owner, 'POST', `/api/products/${product.id}/image`, Buffer.from('<svg onload=alert(1)>'), 'image/svg+xml')).status, 400);
  assert.equal((await send(owner, 'POST', `/api/products/${product.id}/image`, Buffer.from('esto no es una imagen, solo texto largo'), 'image/jpeg')).status, 400);
  assert.equal((await send(owner, 'POST', `/api/products/${product.id}/image`, Buffer.concat([JPEG, Buffer.alloc(210 * 1024)]), 'image/jpeg')).status, 413);
  assert.equal((await send(owner, 'POST', '/api/products/99999/image', JPEG, 'image/jpeg')).status, 404);

  const png = await send(owner, 'POST', `/api/products/${product.id}/image`, PNG, 'image/png');
  assert.equal(png.status, 201);
  assert.equal((await owner.get('/api/products')).json[0].image.mime, 'image/png');

  assert.equal((await owner.del(`/api/products/${product.id}/image`)).status, 204);
  assert.equal((await emp.get(`/api/products/${product.id}/image`)).status, 404);
});

test('foto desde el catalogo en linea: descarga solo de hosts permitidos', async () => {
  const owner = await ready('dueno');
  const product = (await owner.get('/api/products')).json[1];
  const good = await owner.post(`/api/products/${product.id}/image`, { url: GOOD_IMAGE });
  assert.equal(good.status, 201, good.text);
  const bad = await owner.post(`/api/products/${product.id}/image`, { url: 'https://evil.example/a.jpg' });
  assert.equal(bad.status, 400);
  assert.equal((await owner.post(`/api/products/${product.id}/image`, {})).status, 400);
});

test('el giro decide en que catalogos en linea se busca', async () => {
  clearCatalogCache();
  const admin = await ready('superadmin');
  const changed = await admin.post('/api/system/giro', { business_mode: 'mascotas', password: creds.superadmin.password });
  assert.equal(changed.status, 200, changed.text);
  calls = [];
  const owner = await ready('dueno');
  await owner.get('/api/catalog/search?q=croquetas');
  assert.ok(calls.some((u) => u.includes('openpetfoodfacts.org')));
  assert.ok(!calls.some((u) => u.includes('openbeautyfacts.org')));
});
