import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import { tempDataDir, startServer, client, rawStoreText } from './helpers.js';

const dir = tempDataDir();
const { provisionUsers, loadData } = await import('../src/store.js');
const { _resetLoginAttempts } = await import('../src/security.js');
const creds = Object.fromEntries(provisionUsers().map((row) => [row.role, row]));
const { server, base } = await startServer();
test.after(() => server.close());

const NEW_PASS = 'Clave-Nueva-2026';

async function login(role, password = creds[role].password) {
  const c = client(base);
  const res = await c.post('/api/login', { username: creds[role].username, password });
  assert.equal(res.status, 200, `login ${role}: ${res.text}`);
  return { c, res };
}

async function ready(role) {
  const first = await login(role);
  if (first.res.json.user.must_change_password) {
    const change = await first.c.post('/api/profile/password', { current_password: creds[role].password, new_password: NEW_PASS });
    assert.equal(change.status, 204);
    creds[role].password = NEW_PASS;
  }
  return (await login(role)).c;
}

test('las contrasenas iniciales son aleatorias y no son las de la v9', () => {
  for (const row of Object.values(creds)) {
    assert.ok(row.password.length >= 12);
    assert.notEqual(row.password, 'dueno123');
    assert.notEqual(row.password, 'empleado123');
  }
  assert.ok(fs.existsSync(path.join(dir, 'CREDENCIALES-INICIALES.txt')));
});

test('login: cookie HttpOnly, sin token en el cuerpo, y token guardado solo como hash', async () => {
  const { c, res } = await login('dueno');
  assert.equal(res.json.token, undefined);
  const raw = await c.raw('POST', '/api/login', { username: creds.dueno.username, password: creds.dueno.password });
  const cookie = raw.headers.get('set-cookie');
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Strict/);
  const token = cookie.split(';')[0].split('=')[1];
  const file = await rawStoreText();
  assert.ok(!file.includes(token), 'el token no debe aparecer en claro en la base');
  assert.ok(!/"password"\s*:/.test(file), 'no debe haber contrasenas en texto plano');
});

test('cambio de contrasena obligatorio antes de usar el sistema', async () => {
  const { c } = await login('empleado');
  const blocked = await c.get('/api/products');
  assert.equal(blocked.status, 403);
  assert.equal(blocked.json.code, 'PASSWORD_CHANGE_REQUIRED');
  const weak = await c.post('/api/profile/password', { current_password: creds.empleado.password, new_password: 'empleado123' });
  assert.equal(weak.status, 400);
  const short = await c.post('/api/profile/password', { current_password: creds.empleado.password, new_password: 'abc12' });
  assert.equal(short.status, 400);
  const ok = await c.post('/api/profile/password', { current_password: creds.empleado.password, new_password: NEW_PASS });
  assert.equal(ok.status, 204);
  creds.empleado.password = NEW_PASS;
  assert.equal((await c.get('/api/products')).status, 401, 'cambiar la contrasena cierra las sesiones');
});

test('bloqueo tras 5 intentos fallidos', async () => {
  _resetLoginAttempts();
  const c = client(base);
  for (let i = 0; i < 5; i += 1) {
    const res = await c.post('/api/login', { username: 'dueno', password: `mala-${i}` });
    assert.equal(res.status, 401);
  }
  const locked = await c.post('/api/login', { username: 'dueno', password: creds.dueno.password });
  assert.equal(locked.status, 429);
  assert.equal(locked.json.code, 'LOGIN_LOCKED');
  _resetLoginAttempts();
});

test('proteccion CSRF: se exige el encabezado propio y un Origin valido', async () => {
  const c = await ready('dueno');
  const noHeader = await c.raw('POST', '/api/backups', {}, { 'X-Requested-With': '' });
  assert.equal(noHeader.status, 403);
  const badOrigin = await c.raw('POST', '/api/backups', {}, { Origin: 'https://evil.example' });
  assert.equal(badOrigin.status, 403);
  assert.equal((await c.post('/api/backups')).status, 201);
});

test('cabeceras de seguridad y rutas desconocidas', async () => {
  const c = client(base);
  const res = await c.get('/api/nada');
  assert.equal(res.status, 404);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('x-frame-options'), 'DENY');
  assert.match(res.headers.get('content-security-policy'), /script-src 'self'/);
  assert.equal(res.headers.get('cache-control'), 'no-store');
});

test('roles: el empleado no ve dashboard, usuarios ni sistema; el dueno no ve sistema', async () => {
  const emp = await ready('empleado');
  for (const url of ['/api/dashboard', '/api/users', '/api/system', '/api/backups', '/api/movements', '/api/suppliers']) {
    assert.equal((await emp.get(url)).status, 403, url);
  }
  const owner = await ready('dueno');
  assert.equal((await owner.get('/api/system')).status, 403);
  assert.equal((await owner.post('/api/system/giro', { business_mode: 'mascotas', password: creds.dueno.password })).status, 403);
  assert.equal((await owner.get('/api/dashboard')).status, 200);
});

test('el empleado no ve costos, margenes ni proveedor de los productos', async () => {
  const emp = await ready('empleado');
  const list = (await emp.get('/api/products')).json;
  assert.ok(list.length > 0);
  for (const key of ['purchase_price', 'margin', 'supplier_name']) assert.equal(list[0][key], undefined, key);
  const owner = await ready('dueno');
  assert.notEqual((await owner.get('/api/products')).json[0].purchase_price, undefined);
});

test('el superadmin es invisible e intocable para el dueno', async () => {
  const owner = await ready('dueno');
  const users = (await owner.get('/api/users')).json;
  assert.ok(!users.users.some((u) => u.role === 'superadmin'));
  assert.deepEqual(users.creatable_roles, ['empleado']);
  const admin = await ready('superadmin');
  const all = (await admin.get('/api/users')).json.users;
  const adminRow = all.find((u) => u.role === 'superadmin');
  assert.ok(adminRow);
  assert.equal((await owner.patch(`/api/users/${adminRow.id}`, { active: false })).status, 404);
  assert.equal((await owner.post(`/api/users/${adminRow.id}/reset-password`, { admin_password: creds.dueno.password, new_password: 'Otra-clave-99' })).status, 404);
  const sneaky = await owner.post('/api/users', { name: 'X', username: 'sneaky', role: 'superadmin', password: 'Clave-Segura-77' });
  assert.equal(sneaky.status, 403);
});

test('el dueno crea y administra empleados', async () => {
  const owner = await ready('dueno');
  const created = await owner.post('/api/users', { name: 'Cajera Ana', username: 'ana', role: 'empleado', password: 'Clave-Segura-2026' });
  assert.equal(created.status, 201);
  assert.equal(created.json.must_change_password, true);
  assert.equal((await owner.post('/api/users', { name: 'Otra', username: 'ana', role: 'empleado', password: 'Clave-Segura-2026' })).status, 400);
  assert.equal((await owner.post('/api/users', { name: 'Dbl', username: 'otro-dueno', role: 'dueno', password: 'Clave-Segura-2026' })).status, 403);
  const off = await owner.patch(`/api/users/${created.json.id}`, { active: false });
  assert.equal(off.json.active, false);
  const ana = client(base);
  assert.equal((await ana.post('/api/login', { username: 'ana', password: 'Clave-Segura-2026' })).status, 401);
});

test('solo el superadmin cambia el giro (con contrasena) y puede bloquearlo', async () => {
  const admin = await ready('superadmin');
  const wrong = await admin.post('/api/system/giro', { business_mode: 'mascotas', password: 'incorrecta' });
  assert.equal(wrong.status, 400);
  const changed = await admin.post('/api/system/giro', { business_mode: 'mascotas', password: creds.superadmin.password, load_starter_catalog: true, lock: true });
  assert.equal(changed.status, 200);
  assert.equal(changed.json.settings.business_mode, 'mascotas');
  assert.ok(changed.json.addedProducts > 0);
  const locked = await admin.post('/api/system/giro', { business_mode: 'abarrotes', password: creds.superadmin.password });
  assert.equal(locked.status, 423);
  const unlock = await admin.post('/api/system/giro-lock', { locked: false, password: creds.superadmin.password });
  assert.equal(unlock.json.giro_locked, false);
  const back = await admin.post('/api/system/giro', { business_mode: 'abarrotes', password: creds.superadmin.password, business_name: 'Abarrotes Don Pepe' });
  assert.equal(back.json.settings.business_name, 'Abarrotes Don Pepe');
  const emp = await ready('empleado');
  assert.equal((await emp.get('/api/bootstrap')).json.settings.business_mode, 'abarrotes');
  assert.equal((await emp.get('/api/bootstrap')).json.settings.giro_locked, undefined);
});

async function openRegister(c) {
  const res = await c.post('/api/register/open', { opening_cash: 500 });
  assert.ok([200, 201, 400].includes(res.status), res.text);
}

test('ventas: valida existencia, cantidades y efectivo', async () => {
  const emp = await ready('empleado');
  await openRegister(emp);
  const product = (await emp.get('/api/products')).json.find((p) => p.tracks_inventory);
  const ok = await emp.post('/api/sales', { amount_received: 1000, items: [{ product_id: product.id, quantity: 1 }] });
  assert.equal(ok.status, 201, ok.text);
  assert.equal((await emp.post('/api/sales', { amount_received: 1000, items: [{ product_id: product.id, quantity: -2 }] })).status, 400);
  assert.equal((await emp.post('/api/sales', { amount_received: 1000, items: [{ product_id: product.id, quantity: 1e9 }] })).status, 400);
  assert.equal((await emp.post('/api/sales', { amount_received: 0, items: [{ product_id: product.id, quantity: 1 }] })).status, 400);
  assert.equal((await emp.post('/api/sales', { amount_received: 1000, items: [] })).status, 400);
});

test('devoluciones: no se puede devolver mas de lo vendido y el cajero necesita autorizacion', async () => {
  const emp = await ready('empleado');
  await openRegister(emp);
  const product = (await emp.get('/api/products')).json.find((p) => p.tracks_inventory);
  const made = (await emp.post('/api/sales', { amount_received: 5000, items: [{ product_id: product.id, quantity: 2 }] })).json;
  const sale = (await emp.get('/api/sales/recent')).json.find((row) => row.id === made.sale.id);
  const item = sale.items[0];
  const body = { sale_id: sale.id, sale_item_id: item.id, quantity: 1, destination: 'inventario', reason: 'Error' };
  const noAuth = await emp.post('/api/returns', body);
  assert.equal(noAuth.status, 403);
  assert.equal(noAuth.json.code, 'SUPERVISOR_REQUIRED');
  const badAuth = await emp.post('/api/returns', { ...body, supervisor_username: creds.dueno.username, supervisor_password: 'no-es' });
  assert.equal(badAuth.status, 403);
  const auth = { supervisor_username: creds.dueno.username, supervisor_password: creds.dueno.password };
  const first = await emp.post('/api/returns', { ...body, ...auth });
  assert.equal(first.status, 201, first.text);
  assert.equal(first.json.authorized_by, creds.dueno.username);
  const second = await emp.post('/api/returns', { ...body, ...auth });
  assert.equal(second.status, 201);
  const third = await emp.post('/api/returns', { ...body, ...auth });
  assert.equal(third.status, 400, 'ya se devolvieron las 2 piezas vendidas');
  assert.match(third.json.error, /devuelto completo/);
});

test('modo energia: la fecha manipulada se ajusta y los duplicados se ignoran', async () => {
  const emp = await ready('empleado');
  await openRegister(emp);
  const product = (await emp.get('/api/products')).json.find((p) => p.tracks_inventory);
  const op = { client_id: `t-${Date.now()}`, kind: 'sale', created_at: '2001-01-01T00:00:00Z', payload: { amount_received: 5000, items: [{ product_id: product.id, quantity: 1 }] } };
  const res = await emp.post('/api/sync/offline', { operations: [op, op] });
  assert.equal(res.status, 200);
  assert.equal(res.json.results[0].ok, true);
  assert.equal(res.json.results[1].skipped, true);
  const stored = loadData();
  const sale = stored.sales.find((s) => s.offline_client_id === op.client_id);
  assert.ok(new Date(sale.created_at).getFullYear() >= 2026, 'la fecha de 2001 no debe aceptarse');
  const future = await emp.post('/api/power/manual-operation', { product_id: product.id, type: 'venta', quantity: 1, occurred_at: '2999-01-01T00:00' });
  assert.equal(future.status, 400);
});

test('JSON hostil: __proto__, textos enormes y cuerpo gigante', async () => {
  const owner = await ready('dueno');
  const proto = await owner.raw('POST', '/api/suppliers', JSON.parse('{"name":"x","__proto__":{"admin":true}}'));
  assert.equal(proto.status, 400);
  const raw = await fetch(`${base}/api/suppliers`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'tienda', Cookie: owner.cookie }, body: '{"constructor":{"x":1}}' });
  assert.equal(raw.status, 400);
  assert.equal((await owner.post('/api/suppliers', { name: 'A'.repeat(5000) })).status, 400);
});

test('exportar CSV neutraliza formulas de Excel', async () => {
  const owner = await ready('dueno');
  const made = await owner.post('/api/products', { internal_code: 'CSV-1', name: '=HYPERLINK("http://x")', item_type: 'producto', sale_price: 10, purchase_price: 5, stock_current: 1, stock_min: 0, stock_max: 5, unit_measure: 'pieza' });
  assert.equal(made.status, 201, made.text);
  const csv = (await owner.get('/api/products/export')).text;
  assert.ok(csv.includes(`"'=HYPERLINK`), csv.slice(0, 400));
});

test('respaldos: sin usuarios, sin path traversal, restaurar exige contrasena y conserva usuarios', async () => {
  const owner = await ready('dueno');
  const { filename } = (await owner.post('/api/backups')).json;
  const backup = JSON.parse(fs.readFileSync(path.join(dir, 'backups', filename), 'utf8'));
  assert.equal(backup.users, undefined);
  assert.equal(backup.sessions, undefined);
  assert.equal((await owner.get('/api/backups/..%2F..%2Ftienda.json')).status, 404);
  assert.equal((await owner.get('/api/backups/..%2F..%2Ftienda.json/preview')).status, 404);
  const noPass = await owner.post(`/api/backups/${filename}/restore`, { confirm: filename });
  assert.equal(noPass.status, 400);
  const restored = await owner.post(`/api/backups/${filename}/restore`, { confirm: filename, password: creds.dueno.password });
  assert.equal(restored.status, 200, restored.text);
  const again = client(base);
  assert.equal((await again.post('/api/login', { username: creds.dueno.username, password: creds.dueno.password })).status, 200, 'los usuarios sobreviven a la restauracion');
});

test('logout invalida la sesion', async () => {
  const { c } = await login('dueno');
  assert.equal((await c.get('/api/bootstrap')).status, 200);
  await c.post('/api/logout');
  const stale = client(base);
  assert.equal((await stale.get('/api/bootstrap')).status, 401);
});
