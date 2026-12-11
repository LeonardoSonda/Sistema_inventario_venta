import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import { tempDataDir, startServer, sessions } from './helpers.js';

const dir = tempDataDir();
process.env.GIRO = 'papeleria';
const { provisionUsers, loadData } = await import('../src/store.js');
const creds = Object.fromEntries(provisionUsers().map((row) => [row.role, row]));
const { server, base } = await startServer();
test.after(() => server.close());
const ready = sessions(base, creds);

const readData = () => loadData();
const findByCode = async (c, code) => (await c.get('/api/products')).json.find((p) => p.internal_code === code);
const lotsTotal = (productId) => readData().stock_lots.filter((l) => l.product_id === productId).reduce((s, l) => s + l.quantity_available, 0);

async function cashier() {
  const c = await ready('empleado');
  await c.post('/api/register/open', { opening_cash: 500 });
  return c;
}

test('papeleria: una instalacion nueva trae catalogo, servicios y materiales', async () => {
  const owner = await ready('dueno');
  const boot = (await owner.get('/api/bootstrap')).json;
  assert.equal(boot.settings.business_mode, 'papeleria');
  assert.equal(boot.settings.giro_features.materials, true);
  assert.ok(boot.settings.giro_fields.some((f) => f.key === 'formato'));
  const copy = await findByCode(owner, 'SERV-COP-BN');
  assert.equal(copy.materials_detail[0].name, 'Hoja blanca carta');
});

test('papeleria: vender copias descuenta hojas, registra consumo y suma el costo del material', async () => {
  const c = await cashier();
  const sheet = await findByCode(await ready('dueno'), 'PAP-HOJA-CARTA');
  const copy = await findByCode(c, 'SERV-COP-BN');
  const before = sheet.stock_current;
  const sale = await c.post('/api/sales', { amount_received: 500, items: [{ product_id: copy.id, quantity: 40 }] });
  assert.equal(sale.status, 201, sale.text);
  const after = await findByCode(await ready('dueno'), 'PAP-HOJA-CARTA');
  assert.equal(after.stock_current, before - 40);
  const data = readData();
  const item = data.sale_items.filter((row) => row.product_id === copy.id).pop();
  assert.equal(item.materials_used[0].quantity, 40);
  assert.ok(item.cost_total > 0 && item.cost_total < item.subtotal, 'la utilidad refleja el costo del papel');
  assert.ok(data.inventory_movements.some((m) => m.type === 'consumo' && m.product_id === sheet.id && m.quantity === 40));
  assert.equal(Number(lotsTotal(sheet.id).toFixed(3)), after.stock_current, 'los lotes siguen cuadrando con la existencia');
});

test('papeleria: sin material suficiente no se vende y no cambia nada', async () => {
  const c = await cashier();
  const sheet = await findByCode(await ready('dueno'), 'PAP-HOJA-CARTA');
  const copy = await findByCode(c, 'SERV-COP-BN');
  const res = await c.post('/api/sales', { amount_received: 99999, items: [{ product_id: copy.id, quantity: sheet.stock_current + 1 }] });
  assert.equal(res.status, 400);
  assert.match(res.json.error, /material de Copia blanco y negro/);
  assert.equal((await findByCode(await ready('dueno'), 'PAP-HOJA-CARTA')).stock_current, sheet.stock_current);
});

test('carrito: la hoja vendida directo y la usada en copias se suman al validar existencia', async () => {
  const c = await cashier();
  const owner = await ready('dueno');
  const sheet = await findByCode(owner, 'PAP-HOJA-CARTA');
  const copy = await findByCode(c, 'SERV-COP-BN');
  const res = await c.post('/api/sales', {
    amount_received: 99999,
    items: [{ product_id: sheet.id, quantity: sheet.stock_current - 10 }, { product_id: copy.id, quantity: 20 }]
  });
  assert.equal(res.status, 400, 'pedir 10 de mas entre venta directa y copias debe fallar');
});

test('vender un paquete convierte unidades y la devolucion regresa 500 hojas, no 1', async () => {
  const c = await cashier();
  const owner = await ready('dueno');
  const sheet = await findByCode(owner, 'PAP-HOJA-CARTA');
  const made = await c.post('/api/sales', { amount_received: 9999, items: [{ product_id: sheet.id, quantity: 1, unit: 'paquete' }] });
  assert.equal(made.status, 201, made.text);
  assert.equal((await findByCode(owner, 'PAP-HOJA-CARTA')).stock_current, sheet.stock_current - 500);
  const sale = (await c.get('/api/sales/recent')).json.find((row) => row.id === made.json.sale.id);
  const body = { sale_id: sale.id, sale_item_id: sale.items[0].id, quantity: 1, destination: 'inventario', reason: 'Se equivoco', supervisor_username: creds.dueno.username, supervisor_password: creds.dueno.password };
  assert.equal((await c.post('/api/returns', body)).status, 201);
  assert.equal((await findByCode(owner, 'PAP-HOJA-CARTA')).stock_current, sheet.stock_current);
});

test('devolver como merma no vuelve a descontar existencia', async () => {
  const c = await cashier();
  const owner = await ready('dueno');
  const pen = await findByCode(owner, 'ESC-PLU-AZUL');
  const made = await c.post('/api/sales', { amount_received: 100, items: [{ product_id: pen.id, quantity: 2 }] });
  const afterSale = (await findByCode(owner, 'ESC-PLU-AZUL')).stock_current;
  const sale = (await c.get('/api/sales/recent')).json.find((row) => row.id === made.json.sale.id);
  const res = await c.post('/api/returns', { sale_id: sale.id, sale_item_id: sale.items[0].id, quantity: 1, destination: 'merma', reason: 'Defectuosa', supervisor_username: creds.dueno.username, supervisor_password: creds.dueno.password });
  assert.equal(res.status, 201, res.text);
  assert.equal((await findByCode(owner, 'ESC-PLU-AZUL')).stock_current, afterSale);
});

test('merma y consumo interno descuentan lotes y existencia', async () => {
  const owner = await ready('dueno');
  const sheet = await findByCode(owner, 'PAP-HOJA-OFICIO');
  const loss = await owner.post(`/api/products/${sheet.id}/stock`, { type: 'merma', quantity: 25, reason: 'Humedad' });
  assert.equal(loss.status, 200, loss.text);
  const own = await owner.post(`/api/products/${sheet.id}/stock`, { type: 'consumo', quantity: 10, reason: 'Impresion de carteles propios' });
  assert.equal(own.status, 200, own.text);
  const after = await findByCode(owner, 'PAP-HOJA-OFICIO');
  assert.equal(after.stock_current, sheet.stock_current - 35);
  assert.equal(Number(lotsTotal(sheet.id).toFixed(3)), after.stock_current);
});

test('dashboard muestra el consumo de materiales y cuantos dias alcanza', async () => {
  const owner = await ready('dueno');
  const usage = (await owner.get('/api/dashboard')).json.materialsUsage;
  const sheet = usage.find((row) => row.name === 'Hoja blanca carta');
  assert.ok(sheet && sheet.used >= 40 && sheet.days_left > 0);
});

test('servicios: materiales validos, sin duplicados y sin usarse a si mismo', async () => {
  const owner = await ready('dueno');
  const sheet = await findByCode(owner, 'PAP-HOJA-CARTA');
  const base = { internal_code: 'SERV-TEST', name: 'Impresion de tesis', item_type: 'servicio', sale_price: 5, purchase_price: 0, unit_measure: 'servicio' };
  const ok = await owner.post('/api/products', { ...base, materials: [{ product_id: sheet.id, quantity: 1 }] });
  assert.equal(ok.status, 201, ok.text);
  assert.equal(ok.json.materials.length, 1);
  assert.equal((await owner.post('/api/products', { ...base, internal_code: 'S2', name: 'Dup', materials: [{ product_id: sheet.id, quantity: 1 }, { product_id: sheet.id, quantity: 2 }] })).status, 400);
  assert.equal((await owner.post('/api/products', { ...base, internal_code: 'S3', name: 'Neg', materials: [{ product_id: sheet.id, quantity: -1 }] })).status, 400);
  assert.equal((await owner.post('/api/products', { ...base, internal_code: 'S4', name: 'Fantasma', materials: [{ product_id: 99999, quantity: 1 }] })).status, 400);
});

test('atributos del giro: se validan, se guardan y se buscan junto con la marca', async () => {
  const owner = await ready('dueno');
  const made = await owner.post('/api/products', { internal_code: 'ATR-1', name: 'Papel bond', brand: 'Marca Z', item_type: 'producto', sale_price: 2, purchase_price: 1, stock_current: 5, unit_measure: 'hoja', attributes: { formato: 'Oficio', color: 'Crema', inventado: 'x' } });
  assert.equal(made.status, 201, made.text);
  assert.equal(made.json.attributes.formato, 'Oficio');
  assert.equal(made.json.attributes.inventado, undefined);
  assert.equal((await owner.post('/api/products', { internal_code: 'ATR-2', name: 'Malo', item_type: 'producto', sale_price: 2, attributes: { formato: 'Pergamino' } })).status, 400);
  const byBrand = (await owner.get('/api/products?q=marca z')).json;
  assert.equal(byBrand.length, 1);
  const byAttr = (await owner.get('/api/products?q=crema')).json;
  assert.ok(byAttr.some((p) => p.internal_code === 'ATR-1'));
});

test('mascotas: al cambiar el giro se cargan alimentos a granel; se vende por kilo y por bulto', async () => {
  const admin = await ready('superadmin');
  const changed = await admin.post('/api/system/giro', { business_mode: 'mascotas', password: creds.superadmin.password, load_starter_catalog: true });
  assert.equal(changed.status, 200, changed.text);
  assert.ok(changed.json.addedProducts >= 10);
  assert.equal(changed.json.settings.giro_features.bulk, true);
  const c = await cashier();
  const food = await findByCode(c, 'ALI-CROQ-PERRO-A');
  assert.equal(food.allow_decimal, true);
  const kilos = await c.post('/api/sales', { amount_received: 999, items: [{ product_id: food.id, quantity: 2.5 }] });
  assert.equal(kilos.status, 201, kilos.text);
  assert.equal(kilos.json.sale.total, 105);
  const bag = await c.post('/api/sales', { amount_received: 9999, items: [{ product_id: food.id, quantity: 1, unit: 'bulto' }] });
  assert.equal(bag.status, 201, bag.text);
  assert.equal(bag.json.sale.total, 756, '20 kg a $42 con 10% de promocion');
  assert.equal((await findByCode(c, 'ALI-CROQ-PERRO-A')).stock_current, food.stock_current - 22.5);
  const ball = await findByCode(c, 'JUG-PELOTA');
  const fraction = await c.post('/api/sales', { amount_received: 999, items: [{ product_id: ball.id, quantity: 1.5 }] });
  assert.equal(fraction.status, 400);
  assert.match(fraction.json.error, /cantidades completas/);
  assert.equal((await c.post('/api/sales', { amount_received: 999, items: [{ product_id: food.id, quantity: 0.0001 }] })).status, 400);
});

test('productos que caducan exigen fecha de caducidad al entrar', async () => {
  const owner = await ready('dueno');
  const food = await findByCode(owner, 'ALI-CROQ-GATO-A');
  assert.equal(food.perishable, true);
  const missing = await owner.post(`/api/products/${food.id}/stock`, { type: 'entrada', quantity: 10, reason: 'Compra' });
  assert.equal(missing.status, 400);
  assert.match(missing.json.error, /caduca/);
  const withDate = await owner.post(`/api/products/${food.id}/stock`, { type: 'entrada', quantity: 10, reason: 'Compra', expires_at: '2027-12-31' });
  assert.equal(withDate.status, 200, withDate.text);
  const noDate = await owner.post('/api/products', { internal_code: 'PER-1', name: 'Yogur', item_type: 'producto', sale_price: 10, purchase_price: 6, stock_current: 4, perishable: true, unit_measure: 'pieza' });
  assert.equal(noDate.status, 400);
  const withInitial = await owner.post('/api/products', { internal_code: 'PER-1', name: 'Yogur', item_type: 'producto', sale_price: 10, purchase_price: 6, stock_current: 4, perishable: true, expires_at: '2027-01-15', unit_measure: 'pieza' });
  assert.equal(withInitial.status, 201, withInitial.text);
  assert.equal(readData().stock_lots.find((l) => l.product_id === withInitial.json.id).expires_at, '2027-01-15');
});

test('se vende primero el lote que caduca antes', async () => {
  const owner = await ready('dueno');
  const c = await cashier();
  const food = await findByCode(owner, 'ALI-CROQ-GATO-A');
  const sold = await c.post('/api/sales', { amount_received: 9999, items: [{ product_id: food.id, quantity: 45 }] });
  assert.equal(sold.status, 201, sold.text);
  const lots = readData().stock_lots.filter((l) => l.product_id === food.id).sort((a, b) => a.id - b.id);
  assert.equal(lots[0].expires_at < lots[1].expires_at || lots[0].quantity_available === 0, true);
});
