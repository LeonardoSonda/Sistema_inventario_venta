import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';
import { tempDataDir, startServer, sessions } from './helpers.js';

const dir = tempDataDir();
const here = path.dirname(fileURLToPath(import.meta.url));
const { provisionUsers, loadData } = await import('../src/store.js');
const { readWorkbook, buildWorkbook, readZip } = await import('../src/xlsx.js');
const creds = Object.fromEntries(provisionUsers().map((row) => [row.role, row]));
const { server, base } = await startServer();
test.after(() => server.close());
const ready = sessions(base, creds);

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const fixture = fs.readFileSync(path.join(here, 'fixtures', 'inventario-abarrotes.xlsx'));
const upload = (c, buffer, type = XLSX) => fetch(`${base}/api/import/validate`, { method: 'POST', headers: { 'Content-Type': type, 'X-Requested-With': 'tienda', Cookie: c.cookie }, body: buffer }).then(async (r) => ({ status: r.status, json: await r.json().catch(() => null) }));
const download = async (c, url) => {
  const res = await fetch(base + url, { headers: { Cookie: c.cookie } });
  return { status: res.status, type: res.headers.get('content-type'), buffer: Buffer.from(await res.arrayBuffer()) };
};

test('la plantilla se descarga, se lee y trae listas desplegables y ejemplos', async () => {
  const owner = await ready('dueno');
  const res = await download(owner, '/api/import/template');
  assert.equal(res.status, 200);
  assert.equal(res.type, XLSX);
  const sheets = readWorkbook(res.buffer);
  const names = sheets.map((s) => s.name);
  for (const expected of ['Leeme', 'Productos', 'Equivalencias', 'Proveedores', 'Categorias', 'Lotes', 'Clientes', 'Control']) assert.ok(names.includes(expected), expected);
  assert.ok(!names.includes('Materiales'), 'abarrotes no usa materiales');
  const headers = sheets.find((s) => s.name === 'Productos').rows[0].cells;
  assert.ok(headers.includes('attr_contenido') && headers.includes('fecha_caducidad') && headers.includes('codigo_barras'));
  const zip = readZip(res.buffer);
  const productsXml = zip.read('xl/worksheets/sheet2.xml').toString('utf8');
  assert.match(productsXml, /<dataValidation type="list"/);
  assert.match(productsXml, /producto,servicio/);
});

test('subir la plantilla sin tocar no importa nada y no marca errores', async () => {
  const owner = await ready('dueno');
  const template = (await download(owner, '/api/import/template')).buffer;
  const report = await upload(owner, template);
  assert.equal(report.status, 200, JSON.stringify(report.json));
  assert.equal(report.json.summary.errors, 0);
  assert.ok(report.json.summary.examples_ignored >= 3);
  assert.equal(report.json.summary.products.new, 0);
});

test('un Excel real con errores: el reporte dice fila por fila que corregir', async () => {
  const owner = await ready('dueno');
  const report = await upload(owner, fixture);
  assert.equal(report.status, 200, JSON.stringify(report.json));
  const { summary, issues, control } = report.json;
  assert.equal(summary.products.rows, 14);
  assert.equal(summary.products.new, 5);
  assert.equal(summary.products.existing, 1);
  assert.equal(summary.products.errors, 8);
  assert.equal(summary.errors, 12);
  assert.equal(summary.examples_ignored, 1);
  assert.equal(summary.lots, 3);
  const has = (sheet, row, fragment) => issues.some((i) => i.sheet === sheet && i.row === row && i.message.includes(fragment));
  assert.ok(has('Productos', 5, 'precio de venta es obligatorio'));
  assert.ok(has('Productos', 6, 'precio de venta no es un numero'));
  assert.ok(has('Productos', 7, 'galones'));
  assert.ok(has('Productos', 8, 'falta la fecha de caducidad'));
  assert.ok(has('Productos', 9, 'ya aparece en la fila 2'));
  assert.ok(has('Productos', 11, 'solo numeros'));
  assert.ok(has('Productos', 13, 'suma de lotes (7)'));
  assert.ok(has('Productos', 16, 'Tibio'));
  assert.ok(has('Equivalencias', 3, 'A-1000'));
  assert.ok(has('Proveedores', 3, 'repetido'));
  assert.ok(has('Clientes', 4, 'repetido'));
  assert.ok(has('Clientes', 5, 'telefono'));
  assert.ok(has('Productos', 1, 'columna_rara'));
  assert.ok(!issues.some((i) => i.row === 5 && i.message.includes('menor al de compra')), 'sin avisos de ruido cuando ya hay error de precio');
  assert.deepEqual(control.computed, { products: 5, services: 1, inventory_value: 1651, zero_stock: 0 });
  assert.deepEqual(control.expected, { products: 9, services: 1, inventory_value: 1234, zero_stock: 0 }, 'se lee la hoja Control del cliente');
});

test('con errores no se importa nada, salvo que se pida importar solo las filas validas', async () => {
  const owner = await ready('dueno');
  const report = (await upload(owner, fixture)).json;
  const before = loadData().products.length;
  const refused = await owner.post('/api/import/commit', { token: report.token, mode: 'create' });
  assert.equal(refused.status, 409);
  assert.match(refused.json.error, /errores/);
  assert.equal(loadData().products.length, before, 'no se guardo nada');
  assert.equal((await owner.post('/api/import/commit', { token: 'x'.repeat(32) })).status, 404);
  assert.equal((await ready('empleado').then((c) => c.post('/api/import/commit', { token: report.token }))).status, 403);
});

test('importar solo las filas validas crea productos, lotes, categorias, proveedores y clientes', async () => {
  const owner = await ready('dueno');
  const report = (await upload(owner, fixture)).json;
  const done = await owner.post('/api/import/commit', { token: report.token, mode: 'create', only_valid: true });
  assert.equal(done.status, 200, done.text);
  assert.equal(done.json.result.created, 5);
  assert.equal(done.json.result.skipped, 1);
  assert.equal(done.json.result.categories, 2);
  assert.equal(done.json.result.suppliers, 1);
  assert.equal(done.json.result.customers, 2);
  assert.equal(done.json.result.balance, 150);
  assert.match(done.json.backup, /respaldo-antes-de-importar/);
  assert.ok(fs.existsSync(path.join(dir, 'backups', done.json.backup)), 'hay respaldo antes de importar');

  const data = loadData();
  const find = (code) => data.products.find((p) => p.internal_code === code);
  const galletas = find('A-100');
  assert.equal(galletas.barcode, '7501055300076', 'el codigo de barras numerico no se deforma');
  assert.equal(galletas.stock_current, 24);
  assert.equal(galletas.perishable, true);
  assert.equal(galletas.attributes.contenido, '85 g');
  assert.deepEqual(galletas.equivalences, [{ unit: 'caja', factor: 12 }]);
  assert.equal(data.stock_lots.find((l) => l.product_id === galletas.id).expires_at, '2027-05-20');
  assert.equal(find('A-101').stock_current, 12);
  assert.equal(data.stock_lots.find((l) => l.product_id === find('A-101').id).expires_at, '2027-02-01', 'las fechas de Excel se convierten');
  assert.equal(find('A-102').allow_decimal, true);
  assert.deepEqual(find('A-102').equivalences, [{ unit: 'costal', factor: 25 }]);
  const lots = data.stock_lots.filter((l) => l.product_id === find('A-108').id);
  assert.equal(lots.length, 2);
  assert.equal(lots.reduce((s, l) => s + l.quantity_available, 0), 30);
  assert.equal(find('A-110').tracks_inventory, false);
  assert.equal(find('A-103'), undefined, 'las filas con error no entran');
  assert.equal(find('BEB-AGUA-1L').sale_price, 13, 'el existente no se toca en modo crear');
  assert.ok(data.inventory_movements.some((m) => m.product_id === galletas.id && m.reason.includes('Alta inicial')));
  assert.ok(data.categories.some((c) => c.name === 'Dulces regionales'));
  assert.equal(data.suppliers.filter((s) => s.name === 'Distribuidora Gamesa').length, 1);
  assert.equal(find('A-100').supplier_id, data.suppliers.find((s) => s.name === 'Distribuidora Gamesa').id);

  assert.deepEqual(done.json.result.control_after, { products: 4, services: 1, inventory_value: 1606, zero_stock: 0 });

  const customers = (await owner.get('/api/customers?debt=1')).json;
  assert.equal(customers.find((c) => c.name === 'Juanito Pérez').balance, 150);
  assert.equal(customers.find((c) => c.name === 'Juanito Pérez').next_due, '2027-01-15');
  assert.equal(data.customers.find((c) => c.name === 'Juanito Pérez').phone, '9991234567');

  const rep = await download(owner, `/api/import/report/${report.token}`);
  assert.equal(rep.status, 200);
  const detail = readWorkbook(rep.buffer).find((s) => s.name === 'Detalle');
  assert.ok(detail.rows.length > 10);
});

test('importar otra vez lo mismo no duplica nada', async () => {
  const owner = await ready('dueno');
  const before = loadData();
  const report = (await upload(owner, fixture)).json;
  assert.equal(report.summary.products.new, 0, 'ahora todo existe');
  assert.equal(report.summary.customers.new, 0);
  assert.ok(report.issues.some((i) => i.message.includes('El codigo de barras') || i.message.includes('ya existe')) || report.summary.products.existing >= 5);
  const done = await owner.post('/api/import/commit', { token: report.token, mode: 'create', only_valid: true });
  assert.equal(done.json.result.created, 0);
  assert.equal(loadData().products.length, before.products.length);
  assert.equal(loadData().customers.length, before.customers.length);
});

test('modo actualizar: cambia precios pero respeta la existencia salvo que se pida', async () => {
  const owner = await ready('dueno');
  const report = (await upload(owner, fixture)).json;
  const stockBefore = loadData().products.find((p) => p.internal_code === 'BEB-AGUA-1L').stock_current;
  const done = await owner.post('/api/import/commit', { token: report.token, mode: 'upsert', only_valid: true });
  assert.equal(done.status, 200, done.text);
  assert.ok(done.json.result.updated >= 1);
  const water = loadData().products.find((p) => p.internal_code === 'BEB-AGUA-1L');
  assert.equal(water.sale_price, 14);
  assert.equal(water.stock_current, stockBefore, 'la existencia no cambia por defecto');

  const second = (await upload(owner, fixture)).json;
  const withStock = await owner.post('/api/import/commit', { token: second.token, mode: 'upsert', only_valid: true, update_stock: true });
  assert.equal(withStock.status, 200, withStock.text);
  const after = loadData();
  const adjusted = after.products.find((p) => p.internal_code === 'BEB-AGUA-1L');
  assert.equal(adjusted.stock_current, 5);
  const lotSum = after.stock_lots.filter((l) => l.product_id === adjusted.id).reduce((s, l) => s + l.quantity_available, 0);
  assert.equal(Number(lotSum.toFixed(3)), 5, 'los lotes siguen cuadrando con la existencia');
  assert.ok(after.inventory_movements.some((m) => m.product_id === adjusted.id && m.reason.includes('importacion')));
});

test('archivos malos se rechazan con mensajes claros', async () => {
  const owner = await ready('dueno');
  assert.equal((await upload(owner, Buffer.alloc(0))).status, 400);
  const text = await upload(owner, Buffer.from('esto no es un excel, solo texto suficientemente largo para parecer algo'));
  assert.equal(text.status, 400);
  assert.match(text.json.error, /Excel/);
  const noProducts = buildWorkbook([{ name: 'Otra', columns: [{ header: 'a' }], rows: [['1']] }]);
  const res = await upload(owner, noProducts);
  assert.equal(res.status, 400);
  assert.match(res.json.error, /Productos/);
  const bomb = Buffer.concat([Buffer.from(fixture)]);
  const tampered = Buffer.from(bomb);
  const eocd = tampered.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const central = tampered.readUInt32LE(eocd + 16);
  tampered.writeUInt32LE(0x7fffffff, central + 24);
  const huge = await upload(owner, tampered);
  assert.equal(huge.status, 400, 'un tamano declarado absurdo no se descomprime');
  const deflated = zlib.deflateRawSync(Buffer.alloc(1024));
  assert.ok(deflated.length > 0);
  assert.equal((await ready('empleado').then((c) => upload(c, fixture))).status, 403);
  assert.equal((await ready('empleado').then((c) => download(c, '/api/import/template'))).status, 403);
});

test('el lector de Excel entiende texto con acentos, entidades y numeros', () => {
  const buffer = buildWorkbook([{ name: 'Hoja', columns: [{ header: 'a' }, { header: 'b' }], rows: [['Ñandú & "café" <5>', 12.5], ['línea\ndos', 'x']] }]);
  const rows = readWorkbook(buffer)[0].rows.map((r) => r.cells);
  assert.deepEqual(rows[1], ['Ñandú & "café" <5>', 12.5]);
  assert.deepEqual(rows[2], ['línea\ndos', 'x']);
});
