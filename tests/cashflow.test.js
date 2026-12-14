import test from 'node:test';
import assert from 'node:assert/strict';
import { tempDataDir, startServer, sessions } from './helpers.js';

tempDataDir();
const { provisionUsers, loadData, saveData } = await import('../src/store.js');
const { _resetLoginAttempts } = await import('../src/security.js');
const creds = Object.fromEntries(provisionUsers().map((row) => [row.role, row]));
const { server, base } = await startServer();
test.after(() => server.close());
const ready = sessions(base, creds);

const bySku = async (c, code) => (await c.get('/api/products')).json.find((p) => p.internal_code === code);
const register = async (c) => (await c.get('/api/bootstrap')).json.register;
const due = new Date(Date.now() + 20 * 86400000).toISOString().slice(0, 10);
const boss = () => ({ supervisor_username: creds.dueno.username, supervisor_password: creds.dueno.password });

test('salida de caja: exige caja abierta', async () => {
  const emp = await ready('empleado');
  const res = await emp.post('/api/cash/withdrawals', { kind: 'proveedor', supplier_name: 'Sabritas', amount: 100 });
  assert.equal(res.status, 400);
  assert.match(res.json.error, /Abre la caja/);
});

test('el cajero registra el pago a un proveedor y la caja esperada baja', async () => {
  const emp = await ready('empleado');
  await emp.post('/api/register/open', { opening_cash: 5000 });
  const before = (await register(emp)).expected_cash;
  const res = await emp.post('/api/cash/withdrawals', { kind: 'proveedor', supplier_name: 'Distribuidora Lala', amount: 320.5, concept: 'Pago de leche', reference: 'F-1042' });
  assert.equal(res.status, 201, res.text);
  assert.equal(res.json.movement.folio, 'SC-00001');
  assert.equal(res.json.expected_cash, before - 320.5);
  const list = (await emp.get('/api/cash/withdrawals')).json;
  assert.equal(list.rows.length, 1);
  assert.equal(list.summary.total, 320.5);
  assert.equal(list.summary.by_kind.find((k) => k.kind === 'proveedor').total, 320.5);
});

test('salida de caja: validaciones', async () => {
  const emp = await ready('empleado');
  const post = (body) => emp.post('/api/cash/withdrawals', body);
  assert.equal((await post({ kind: 'proveedor', amount: 50 })).status, 400, 'proveedor sin nombre');
  assert.equal((await post({ kind: 'gasto', amount: 50, concept: 'a' })).status, 400, 'concepto corto');
  assert.equal((await post({ kind: 'gasto', amount: -5, concept: 'Bolsas' })).status, 400);
  assert.equal((await post({ kind: 'gasto', amount: 'abc', concept: 'Bolsas' })).status, 400);
  assert.equal((await post({ kind: 'robo', amount: 5, concept: 'xx' })).status, 400);
  const tooMuch = await post({ kind: 'gasto', amount: 99999, concept: 'Compra grande' });
  assert.equal(tooMuch.status, 400);
  assert.match(tooMuch.json.error, /No hay tanto efectivo/);
});

test('salidas mayores al limite necesitan al dueno y los intentos se limitan', async () => {
  _resetLoginAttempts();
  const emp = await ready('empleado');
  const body = { kind: 'proveedor', supplier_name: 'Bimbo', amount: 800, concept: 'Pan del dia' };
  const none = await emp.post('/api/cash/withdrawals', body);
  assert.equal(none.status, 403);
  assert.equal(none.json.code, 'SUPERVISOR_REQUIRED');
  const wrong = await emp.post('/api/cash/withdrawals', { ...body, supervisor_username: creds.dueno.username, supervisor_password: 'mala' });
  assert.equal(wrong.status, 403);
  const ok = await emp.post('/api/cash/withdrawals', { ...body, ...boss() });
  assert.equal(ok.status, 201, ok.text);
  assert.equal(ok.json.movement.authorized_by, creds.dueno.username);
  for (let i = 0; i < 5; i += 1) await emp.post('/api/cash/withdrawals', { ...body, supervisor_username: creds.dueno.username, supervisor_password: `x${i}` });
  const locked = await emp.post('/api/cash/withdrawals', { ...body, ...boss() });
  assert.equal(locked.status, 429, 'tras 5 fallos ni la clave correcta pasa');
  _resetLoginAttempts();
});

test('solo el dueno cancela una salida y cambia el limite', async () => {
  const emp = await ready('empleado');
  const owner = await ready('dueno');
  const rows = (await emp.get('/api/cash/withdrawals')).json.rows;
  const target = rows.find((r) => r.amount === 320.5);
  assert.equal((await emp.post(`/api/cash/withdrawals/${target.id}/void`, { reason: 'Error' })).status, 403);
  const before = (await register(emp)).expected_cash;
  assert.equal((await owner.post(`/api/cash/withdrawals/${target.id}/void`, { reason: 'Captura equivocada' })).status, 200);
  assert.equal((await register(emp)).expected_cash, before + 320.5);
  assert.equal((await owner.post(`/api/cash/withdrawals/${target.id}/void`, { reason: 'Otra vez' })).status, 400);
  assert.equal((await emp.patch('/api/settings', { cash_withdraw_limit: 5000 })).status, 403);
  assert.equal((await owner.patch('/api/settings', { cash_withdraw_limit: 1000 })).json.cash_withdraw_limit, 1000);
  assert.equal((await emp.get('/api/bootstrap')).json.settings.cash_withdraw_limit, 1000);
});

test('fiado: exige cliente y no acepta pagar completo como fiado', async () => {
  const emp = await ready('empleado');
  const water = await bySku(emp, 'BEB-AGUA-1L');
  const items = [{ product_id: water.id, quantity: 2 }];
  assert.equal((await emp.post('/api/sales', { credit: true, amount_received: 0, items })).status, 400);
  assert.equal((await emp.post('/api/sales', { credit: true, amount_received: 100, items, new_customer: { name: 'Juanito' } })).status, 400);
  assert.equal((await emp.post('/api/sales', { credit: true, amount_received: 0, items, new_customer: { name: 'J' } })).status, 400);
  assert.equal((await emp.post('/api/sales', { credit: true, amount_received: 0, items, customer_id: 999 })).status, 400);
});

test('venta a fiado: crea al cliente, registra la deuda y solo el efectivo recibido entra a caja', async () => {
  const emp = await ready('empleado');
  const oil = await bySku(emp, 'SEC-ACEITE-1L');
  const before = await register(emp);
  const sale = await emp.post('/api/sales', { credit: true, amount_received: 10, items: [{ product_id: oil.id, quantity: 2 }], new_customer: { name: 'Juanito Perez', phone: '999 123 4567' }, promised_date: due });
  assert.equal(sale.status, 201, sale.text);
  assert.equal(sale.json.sale.total, 98);
  assert.equal(sale.json.sale.payment_method, 'mixto');
  assert.equal(sale.json.sale.credit_amount, 88);
  assert.equal(sale.json.sale.customer_balance, 88);
  const after = await register(emp);
  assert.equal(after.expected_cash - before.expected_cash, 10, 'solo $10 entran a caja');
  const customers = (await emp.get('/api/customers')).json;
  const juan = customers.find((c) => c.name === 'Juanito Perez');
  assert.equal(juan.balance, 88);
  assert.equal(juan.phone, '9991234567');
  assert.equal(juan.next_due, due);
  const stock = (await bySku(emp, 'SEC-ACEITE-1L')).stock_current;
  assert.equal(stock, oil.stock_current - 2, 'el producto si salio del inventario');
});

test('limite de fiado: el cajero no lo excede, el dueno si o lo autoriza', async () => {
  const emp = await ready('empleado');
  const owner = await ready('dueno');
  const oil = await bySku(emp, 'SEC-ACEITE-1L');
  const juan = (await emp.get('/api/customers')).json.find((c) => c.name === 'Juanito Perez');
  const items = [{ product_id: oil.id, quantity: 9 }];
  const over = await emp.post('/api/sales', { credit: true, amount_received: 0, items, customer_id: juan.id });
  assert.equal(over.status, 403);
  assert.equal(over.json.code, 'SUPERVISOR_REQUIRED');
  assert.match(over.json.error, /limite es \$500/);
  assert.equal((await emp.post('/api/sales', { credit: true, amount_received: 0, items, customer_id: juan.id, ...boss() })).status, 201);
  assert.equal((await owner.get(`/api/customers/${juan.id}`)).json.customer.balance, 88 + 441);
  assert.equal((await emp.patch(`/api/customers/${juan.id}`, { credit_limit: 9999 })).status, 403);
  assert.equal((await owner.patch(`/api/customers/${juan.id}`, { credit_limit: 2000 })).json.credit_limit_effective, 2000);
  assert.equal((await emp.post('/api/customers', { name: 'Pedrito', credit_limit: 99999 })).json.credit_limit, null, 'el cajero no fija limites');
});

test('abonos: se aplican a la deuda mas vieja, entran a caja y no pasan del saldo', async () => {
  const emp = await ready('empleado');
  const water = await bySku(emp, 'BEB-AGUA-1L');
  const maria = (await emp.post('/api/customers', { name: 'Maria Lopez', phone: '9995550000' })).json;
  const first = await emp.post('/api/sales', { credit: true, amount_received: 0, items: [{ product_id: water.id, quantity: 2 }], customer_id: maria.id });
  const second = await emp.post('/api/sales', { credit: true, amount_received: 0, items: [{ product_id: water.id, quantity: 4 }], customer_id: maria.id });
  assert.equal(first.json.sale.credit_amount, 26);
  assert.equal(second.json.sale.credit_amount, 52);
  const before = await register(emp);
  const pay = await emp.post(`/api/customers/${maria.id}/payments`, { amount: 40 });
  assert.equal(pay.status, 201, pay.text);
  assert.equal(pay.json.customer.balance, 38);
  assert.equal((await register(emp)).expected_cash - before.expected_cash, 40);
  const debts = loadData().credit_movements.filter((m) => m.customer_id === maria.id && m.type === 'cargo').sort((a, b) => a.id - b.id);
  assert.equal(debts[0].paid, 26, 'la deuda vieja se liquido primero');
  assert.equal(debts[1].paid, 14);
  assert.equal((await emp.post(`/api/customers/${maria.id}/payments`, { amount: 999 })).status, 400);
  assert.equal((await emp.post(`/api/customers/${maria.id}/payments`, { amount: 0 })).status, 400);
  assert.equal((await emp.post(`/api/customers/${maria.id}/payments`, { amount: -5 })).status, 400);
  assert.equal((await emp.post(`/api/customers/${maria.id}/payments`, { amount: 38 })).json.customer.balance, 0);
});

test('abonar exige caja abierta', async () => {
  const emp = await ready('empleado');
  const owner = await ready('dueno');
  const juan = (await emp.get('/api/customers')).json.find((c) => c.name === 'Juanito Perez');
  await owner.post('/api/register/close', { closing_cash: 0 });
  const res = await emp.post(`/api/customers/${juan.id}/payments`, { amount: 10 });
  assert.equal(res.status, 400);
  assert.match(res.json.error, /Abre la caja/);
  await owner.post('/api/register/open', { opening_cash: 1000 });
});

test('devolver un producto fiado baja la deuda y no saca efectivo de la caja', async () => {
  const emp = await ready('empleado');
  const water = await bySku(emp, 'BEB-AGUA-1L');
  const cliente = (await emp.post('/api/customers', { name: 'Rosa Devoluciones' })).json;
  const made = await emp.post('/api/sales', { credit: true, amount_received: 0, items: [{ product_id: water.id, quantity: 2 }], customer_id: cliente.id });
  const sale = (await emp.get('/api/sales/recent')).json.find((row) => row.id === made.json.sale.id);
  const before = await register(emp);
  const ret = await emp.post('/api/returns', { sale_id: sale.id, sale_item_id: sale.items[0].id, quantity: 1, destination: 'inventario', reason: 'No lo queria', ...boss() });
  assert.equal(ret.status, 201, ret.text);
  assert.equal(ret.json.credit_relief, 13);
  assert.equal((await emp.get(`/api/customers/${cliente.id}`)).json.customer.balance, 13);
  assert.equal((await register(emp)).expected_cash, before.expected_cash, 'no salio efectivo');
});

test('condonar: solo el dueno, con motivo, sin mover la caja', async () => {
  const emp = await ready('empleado');
  const owner = await ready('dueno');
  const rosa = (await emp.get('/api/customers')).json.find((c) => c.name === 'Rosa Devoluciones');
  assert.equal((await emp.post(`/api/customers/${rosa.id}/forgive`, { amount: 5, reason: 'Amigo' })).status, 403);
  assert.equal((await owner.post(`/api/customers/${rosa.id}/forgive`, { amount: 5 })).status, 400);
  const before = await register(owner);
  const ok = await owner.post(`/api/customers/${rosa.id}/forgive`, { amount: 5, reason: 'Cliente frecuente' });
  assert.equal(ok.status, 201, ok.text);
  assert.equal(ok.json.customer.balance, 8);
  assert.equal((await register(owner)).expected_cash, before.expected_cash);
});

test('recordatorios: detecta fiados vencidos y el dashboard resume lo que se debe', async () => {
  const emp = await ready('empleado');
  const owner = await ready('dueno');
  const data = loadData();
  const juan = data.customers.find((c) => c.name === 'Juanito Perez');
  data.credit_movements.find((m) => m.customer_id === juan.id && m.type === 'cargo').promised_date = '2020-01-01';
  saveData(data);
  const list = (await emp.get('/api/customers?debt=1')).json;
  assert.ok(list.every((c) => c.balance > 0));
  assert.equal(list.find((c) => c.name === 'Juanito Perez').overdue, true);
  assert.equal((await emp.get('/api/customers?q=juan')).json.length, 1);
  const dash = (await owner.get('/api/dashboard')).json.receivables;
  assert.ok(dash.total > 500 && dash.customers >= 2 && dash.overdue >= 1);
  assert.equal(dash.top[0].name, 'Juanito Perez');
});

test('no se desactiva a un cliente con saldo y el fiado no entra por el modo sin conexion', async () => {
  const emp = await ready('empleado');
  const owner = await ready('dueno');
  const juan = (await emp.get('/api/customers')).json.find((c) => c.name === 'Juanito Perez');
  assert.equal((await owner.patch(`/api/customers/${juan.id}`, { active: false })).status, 400);
  const water = await bySku(emp, 'BEB-AGUA-1L');
  const res = await emp.post('/api/sync/offline', { operations: [{ client_id: `fiado-${Date.now()}`, kind: 'sale', payload: { credit: true, amount_received: 0, customer_id: juan.id, items: [{ product_id: water.id, quantity: 1 }] } }] });
  assert.equal(res.json.results[0].ok, false);
});

test('cierre de caja: esperado = apertura + efectivo + abonos - devoluciones - salidas', async () => {
  const owner = await ready('dueno');
  const open = await register(owner);
  const expected = open.opening_cash + (open.sales_total - open.credit_sales_total) + open.credit_payments_total - open.returns_total - open.withdrawals_total;
  assert.equal(Number(expected.toFixed(2)), open.expected_cash);
  const closed = await owner.post('/api/register/close', { closing_cash: open.expected_cash - 20 });
  assert.equal(closed.json.difference, -20);
});

test('en un giro de tienda no existe el modulo de produccion ni de remisiones', async () => {
  const emp = await ready('empleado');
  for (const url of ['/api/formulas', '/api/production/orders', '/api/orders']) {
    const res = await emp.get(url);
    assert.equal(res.status, 404, url);
    assert.equal(res.json.code, 'MODULE_OFF');
  }
});
