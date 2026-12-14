import test from 'node:test';
import assert from 'node:assert/strict';
import { tempDataDir, startServer, sessions } from './helpers.js';

tempDataDir();
process.env.GIRO = 'industrial';
const { provisionUsers, loadData } = await import('../src/store.js');
const creds = Object.fromEntries(provisionUsers().map((row) => [row.role, row]));
const { server, base } = await startServer();
test.after(() => server.close());
const ready = sessions(base, creds);

const sku = async (c, code) => (await c.get('/api/products')).json.find((p) => p.internal_code === code);
const formula = async (c, name) => (await c.get('/api/formulas')).json.find((f) => f.name === name);
const boss = () => ({ supervisor_username: creds.dueno.username, supervisor_password: creds.dueno.password });

test('giro industrial: trae materias primas, productos terminados y las 5 formulas del cliente', async () => {
  const owner = await ready('dueno');
  const boot = (await owner.get('/api/bootstrap')).json;
  assert.equal(boot.settings.business_mode, 'industrial');
  assert.equal(boot.settings.giro_modules.production, true);
  assert.equal(boot.settings.giro_modules.pos, false);
  assert.equal(boot.settings.default_credit_limit, 100000);
  const formulas = (await owner.get('/api/formulas')).json;
  assert.equal(formulas.length, 5);
  const neutro = formulas.find((f) => f.name === 'Detergente neutro');
  assert.equal(neutro.base_quantity, 100);
  assert.equal(neutro.product_name, 'Detergente neutro');
  assert.deepEqual(neutro.ingredients.map((i) => [i.name, i.quantity]), [['Lauril', 18], ['Amida de coco', 1], ['Oxido de amina', 1], ['Sal', 4], ['Acido dodecil benceno', 1], ['Sosa caustica', 0.1], ['Conservador', 0.1]]);
  const pisos = formulas.find((f) => f.name === 'Limpiador de pisos');
  assert.equal(pisos.ingredients.find((i) => i.name === 'Fragancia limon').alternatives.length, 4, 'las 5 fragancias a elegir');
});

test('lo que no es de este giro no existe: ni caja, ni venta rapida, ni modo luz', async () => {
  const emp = await ready('empleado');
  for (const [method, url] of [['post', '/api/sales'], ['post', '/api/register/open'], ['post', '/api/cash/withdrawals'], ['post', '/api/power/manual-operation'], ['post', '/api/sync/offline'], ['get', '/api/promotions']]) {
    const res = await emp[method](url, {});
    assert.equal(res.status, 404, url);
    assert.equal(res.json.code, 'MODULE_OFF');
  }
});

test('la formula de 100 L se escala sola: producir 50 L usa la mitad', async () => {
  const emp = await ready('empleado');
  const neutro = await formula(emp, 'Detergente neutro');
  const preview = await emp.post('/api/production/preview', { formula_id: neutro.id, quantity: 50 });
  assert.equal(preview.status, 200, preview.text);
  assert.deepEqual(preview.json.lines.map((l) => l.required), [9, 0.5, 0.5, 2, 0.5, 0.05, 0.05]);
  assert.equal(preview.json.can_produce, true);
  assert.equal(preview.json.suggested_expiry.length, 10);
  const tiny = await emp.post('/api/production/preview', { formula_id: neutro.id, quantity: 0.01 });
  assert.equal(tiny.status, 400);
  assert.match(tiny.json.error, /muy pequena/);
});

test('producir 50 L: descuenta ingredientes, da de alta el producto con lote, caducidad y costo real', async () => {
  const emp = await ready('empleado');
  const neutro = await formula(emp, 'Detergente neutro');
  const lauril = await sku(emp, 'MP-LAURIL');
  const done = await emp.post('/api/production/orders', { formula_id: neutro.id, quantity: 50, notes: 'Primer lote' });
  assert.equal(done.status, 201, done.text);
  const order = done.json;
  assert.equal(order.folio, 'OP-00001');
  assert.equal(order.actual_quantity, 50);
  assert.equal(order.yield_percent, 100);
  assert.equal(order.total_cost, 456.5);
  assert.equal(order.unit_cost, 9.13);
  assert.match(order.lot_number, /^L\d{6}-01$/);
  const data = loadData();
  assert.equal(data.products.find((p) => p.id === lauril.id).stock_current, 391);
  const out = data.products.find((p) => p.internal_code === 'PT-DET-NEUTRO');
  assert.equal(out.stock_current, 50);
  assert.equal(out.purchase_price, 9.13, 'el costo del producto terminado es el de produccion');
  const lot = data.stock_lots.find((l) => l.product_id === out.id);
  assert.equal(lot.quantity_available, 50);
  assert.equal(lot.unit_cost, 9.13);
  assert.equal(lot.lot_number, order.lot_number);
  const days = Math.round((Date.parse(lot.expires_at) - Date.now()) / 86400000);
  assert.ok(days >= 364 && days <= 366, 'caduca segun la vida util del producto (365 dias)');
  assert.ok(data.inventory_movements.some((m) => m.type === 'consumo' && m.product_id === lauril.id && m.quantity === 9));
  for (const p of data.products.filter((row) => row.tracks_inventory)) {
    const lots = data.stock_lots.filter((l) => l.product_id === p.id).reduce((s, l) => s + l.quantity_available, 0);
    assert.equal(Number(lots.toFixed(3)), p.stock_current, `los lotes de ${p.name} cuadran`);
  }
});

test('sin materia prima suficiente no se produce nada', async () => {
  const emp = await ready('empleado');
  const neutro = await formula(emp, 'Detergente neutro');
  const before = loadData().products.find((p) => p.internal_code === 'MP-LAURIL').stock_current;
  const res = await emp.post('/api/production/orders', { formula_id: neutro.id, quantity: 100000 });
  assert.equal(res.status, 400);
  assert.match(res.json.error, /Falta .* de Lauril/);
  assert.equal(loadData().products.find((p) => p.internal_code === 'MP-LAURIL').stock_current, before);
});

test('fragancia a elegir: sustituye entre las 5 y rechaza lo que no es alternativa', async () => {
  const emp = await ready('empleado');
  const pisos = await formula(emp, 'Limpiador de pisos');
  const limon = await sku(emp, 'MP-FRAG-LIMON');
  const lavanda = await sku(emp, 'MP-FRAG-LAVANDA');
  const sal = await sku(emp, 'MP-SAL');
  const bad = await emp.post('/api/production/orders', { formula_id: pisos.id, quantity: 20, substitutions: { [limon.id]: sal.id } });
  assert.equal(bad.status, 400);
  const ok = await emp.post('/api/production/orders', { formula_id: pisos.id, quantity: 20, substitutions: { [limon.id]: lavanda.id } });
  assert.equal(ok.status, 201, ok.text);
  assert.equal(ok.json.ingredients.find((i) => i.name === 'Fragancia lavanda').quantity, 0.1);
  const data = loadData();
  assert.equal(data.products.find((p) => p.id === lavanda.id).stock_current, 9.9);
  assert.equal(data.products.find((p) => p.id === limon.id).stock_current, 10, 'la fragancia elegida no es la de limon');
});

test('rendimiento real distinto al teorico: el costo unitario sale del real', async () => {
  const emp = await ready('empleado');
  const autos = await formula(emp, 'Shampoo para autos');
  const res = await emp.post('/api/production/orders', { formula_id: autos.id, quantity: 100, actual_quantity: 96 });
  assert.equal(res.status, 201, res.text);
  assert.equal(res.json.yield_percent, 96);
  assert.equal(res.json.unit_cost, Number((res.json.total_cost / 96).toFixed(4)));
  assert.equal((await emp.post('/api/production/orders', { formula_id: autos.id, quantity: 10, actual_quantity: 99 })).status, 400, 'no puede salir mas del doble');
});

test('formulas: el cajero las usa pero no las cambia; se validan los ingredientes', async () => {
  const emp = await ready('empleado');
  const owner = await ready('dueno');
  const neutro = await sku(owner, 'PT-DET-NEUTRO');
  const lauril = await sku(owner, 'MP-LAURIL');
  const body = { name: 'Formula nueva', product_id: neutro.id, base_quantity: 100, ingredients: [{ product_id: lauril.id, quantity: 5 }] };
  assert.equal((await emp.post('/api/formulas', body)).status, 403);
  assert.equal((await owner.post('/api/formulas', { ...body, name: 'x' })).status, 400);
  assert.equal((await owner.post('/api/formulas', { ...body, ingredients: [] })).status, 400);
  assert.equal((await owner.post('/api/formulas', { ...body, ingredients: [{ product_id: neutro.id, quantity: 1 }] })).status, 400, 'el producto no es su propio ingrediente');
  assert.equal((await owner.post('/api/formulas', { ...body, ingredients: [{ product_id: lauril.id, quantity: 1 }, { product_id: lauril.id, quantity: 2 }] })).status, 400);
  assert.equal((await owner.post('/api/formulas', { ...body, ingredients: [{ product_id: lauril.id, quantity: -1 }] })).status, 400);
  assert.equal((await owner.post('/api/formulas', { ...body, name: 'Detergente neutro' })).status, 400, 'nombre repetido');
  const created = await owner.post('/api/formulas', body);
  assert.equal(created.status, 201, created.text);
  assert.equal((await owner.patch(`/api/formulas/${created.json.id}`, { ...body, base_quantity: 200 })).json.base_quantity, 200);
  assert.equal((await owner.del(`/api/formulas/${created.json.id}`)).status, 204);
  assert.ok(!(await emp.get('/api/formulas')).json.some((f) => f.id === created.json.id));
});

test('ventas por remision: sin caja, sin promociones, contado o a credito con dias', async () => {
  const owner = await ready('dueno');
  const emp = await ready('empleado');
  const neutro = await sku(emp, 'PT-DET-NEUTRO');
  const stockBefore = neutro.stock_current;
  const cash = await emp.post('/api/orders', { terms: 'contado', new_customer: { name: 'Lavanderia Central' }, items: [{ product_id: neutro.id, quantity: 30 }] });
  assert.equal(cash.status, 201, cash.text);
  assert.equal(cash.json.sale.sale_number, 'R-00001');
  assert.equal(cash.json.sale.total, 660, '30 L x $22 sin descuentos de mostrador');
  assert.equal(cash.json.sale.payment_method, 'contado');
  assert.equal(cash.json.sale.customer_name, 'Lavanderia Central');
  assert.equal(loadData().products.find((p) => p.id === neutro.id).stock_current, stockBefore - 30);
  assert.equal((await emp.get('/api/customers?debt=1')).json.length, 0, 'de contado no queda deuda');

  const customer = (await emp.get('/api/customers')).json.find((c) => c.name === 'Lavanderia Central');
  assert.equal((await owner.patch(`/api/customers/${customer.id}`, { credit_limit: 300 })).status, 200);
  const items = [{ product_id: neutro.id, quantity: 10 }];
  const over = await emp.post('/api/orders', { terms: 'credito', credit_days: 30, customer_id: customer.id, items: [{ product_id: neutro.id, quantity: 15 }] });
  assert.equal(over.status, 403);
  assert.equal(over.json.code, 'SUPERVISOR_REQUIRED');
  assert.equal((await emp.post('/api/orders', { terms: 'credito', credit_days: 0, customer_id: customer.id, items })).status, 400, 'credito sin dias');
  assert.equal((await emp.post('/api/orders', { terms: 'credito', credit_days: 30, items })).status, 400, 'credito sin cliente');
  const credit = await emp.post('/api/orders', { terms: 'credito', credit_days: 30, customer_id: customer.id, items });
  assert.equal(credit.status, 201, credit.text);
  assert.equal(credit.json.sale.credit_amount, 220);
  assert.equal(credit.json.sale.promised_date, new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10));
  assert.equal((await emp.get(`/api/customers/${customer.id}`)).json.customer.balance, 220);
  const authorized = await emp.post('/api/orders', { terms: 'credito', credit_days: 15, customer_id: customer.id, items: [{ product_id: neutro.id, quantity: 5 }], ...boss() });
  assert.equal(authorized.status, 201, authorized.text);
  assert.equal((await emp.get('/api/orders')).json.length, 3);
});

test('devolucion de una remision a credito baja la deuda sin caja', async () => {
  const emp = await ready('empleado');
  const customer = (await emp.get('/api/customers')).json.find((c) => c.name === 'Lavanderia Central');
  const sale = (await emp.get('/api/orders')).json.find((s) => s.credit_amount === 220);
  const res = await emp.post('/api/returns', { sale_id: sale.id, sale_item_id: sale.items[0].id, quantity: 2, destination: 'inventario', reason: 'Producto equivocado', ...boss() });
  assert.equal(res.status, 201, res.text);
  assert.equal(res.json.credit_relief, 44);
  assert.equal((await emp.get(`/api/customers/${customer.id}`)).json.customer.balance, 220 - 44 + 110);
});

test('el dashboard del dueno resume la produccion del mes', async () => {
  const owner = await ready('dueno');
  const dash = (await owner.get('/api/dashboard')).json;
  assert.equal(dash.production.orders_month, 3);
  assert.ok(dash.production.cost_month > 456);
  assert.equal(dash.production.last[0].folio, 'OP-00003');
  assert.ok(dash.production.by_product.some((p) => p.name === 'Detergente neutro' && p.quantity === 50));
});

test('la plantilla de Excel del giro industrial trae la vida util y no la hoja de materiales', async () => {
  const owner = await ready('dueno');
  const { readWorkbook } = await import('../src/xlsx.js');
  const res = await fetch(`${base}/api/import/template`, { headers: { Cookie: owner.cookie } });
  const sheets = readWorkbook(Buffer.from(await res.arrayBuffer()));
  assert.ok(sheets.find((s) => s.name === 'Productos').rows[0].cells.includes('vida_util_dias'));
  assert.ok(sheets.find((s) => s.name === 'Productos').rows[0].cells.includes('attr_hoja_seguridad'));
  assert.ok(!sheets.some((s) => s.name === 'Materiales'));
});

test('el nombre del negocio se cambia solo (sin tocar el giro) y solo lo hace el superadmin', async () => {
  const admin = await ready('superadmin');
  const owner = await ready('dueno');
  assert.equal((await owner.post('/api/system/business-name', { business_name: 'Pirata SA' })).status, 403);
  assert.equal((await admin.post('/api/system/business-name', { business_name: 'Q' })).status, 400);
  const ok = await admin.post('/api/system/business-name', { business_name: 'Quimicos del Sureste' });
  assert.equal(ok.status, 200, ok.text);
  assert.equal(ok.json.settings.business_name, 'Quimicos del Sureste');
  assert.equal(ok.json.settings.business_mode, 'industrial', 'el giro no cambia');
  assert.equal((await owner.get('/api/bootstrap')).json.settings.business_name, 'Quimicos del Sureste');
});

test('al cambiar de giro, el nombre por defecto corresponde al giro nuevo', async () => {
  const admin = await ready('superadmin');
  const changed = await admin.post('/api/system/giro', { business_mode: 'papeleria', password: creds.superadmin.password, business_name: '' });
  assert.equal(changed.status, 200, changed.text);
  assert.equal(changed.json.settings.business_name, 'Papeleria Demo');
  assert.equal(changed.json.settings.giro_modules.production, false, 'papeleria no tiene produccion');
  const back = await admin.post('/api/system/giro', { business_mode: 'industrial', password: creds.superadmin.password, business_name: 'Quimicos del Sureste' });
  assert.equal(back.json.settings.business_name, 'Quimicos del Sureste');
});

test('el encargado solo ve lo suyo: nada de inventario, compras, dashboard ni usuarios', async () => {
  const emp = await ready('empleado');
  for (const url of ['/api/dashboard', '/api/users', '/api/system', '/api/movements', '/api/suppliers', '/api/import/template']) {
    assert.equal((await emp.get(url)).status, 403, url);
  }
  assert.equal((await emp.get('/api/formulas')).status, 200, 'si puede producir');
  assert.equal((await emp.get('/api/orders')).status, 200, 'si puede vender');
  assert.equal((await emp.get('/api/customers')).status, 200);
});
