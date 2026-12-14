import test from 'node:test';
import assert from 'node:assert/strict';
import { tempDataDir, startServer, sessions } from './helpers.js';

tempDataDir();
process.env.GIRO = 'papeleria';
const { provisionUsers, loadData } = await import('../src/store.js');
const { buildWorkbook } = await import('../src/xlsx.js');
const creds = Object.fromEntries(provisionUsers().map((row) => [row.role, row]));
const { server, base } = await startServer();
test.after(() => server.close());
const ready = sessions(base, creds);

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const upload = (c, buffer) => fetch(`${base}/api/import/validate`, { method: 'POST', headers: { 'Content-Type': XLSX, 'X-Requested-With': 'tienda', Cookie: c.cookie }, body: buffer }).then(async (r) => ({ status: r.status, json: await r.json() }));
const cols = (names) => names.map((header) => ({ header }));

const book = buildWorkbook([
  {
    name: 'Productos',
    columns: cols(['codigo_interno', 'nombre', 'tipo', 'unidad_base', 'precio_compra', 'precio_venta', 'existencia_actual', 'attr_formato']),
    rows: [
      ['IMP-HOJA', 'Hoja tamano carta', 'producto', 'hoja', 0.1, 0.5, 1000, 'Carta'],
      ['IMP-COPIA', 'Copia carta', 'servicio', 'servicio', 0, 1, '', 'Carta'],
      ['IMP-IMPRESION', 'Impresion oficio', 'servicio', 'servicio', 0, 3, '', 'Oficio']
    ]
  },
  { name: 'Equivalencias', columns: cols(['codigo_interno', 'unidad', 'factor']), rows: [['IMP-HOJA', 'paquete', 500]] },
  { name: 'Materiales', columns: cols(['servicio_codigo', 'material_codigo', 'cantidad_por_unidad']), rows: [['IMP-COPIA', 'IMP-HOJA', 1], ['IMP-IMPRESION', 'PAP-HOJA-OFICIO', 1], ['IMP-COPIA', 'NO-EXISTE', 1], ['IMP-HOJA', 'IMP-HOJA', 1]] }
]);

test('importar servicios con materiales: ligas dentro del archivo y hacia productos que ya existen', async () => {
  const owner = await ready('dueno');
  const report = await upload(owner, book);
  assert.equal(report.status, 200, JSON.stringify(report.json));
  assert.equal(report.json.summary.materials, 2);
  assert.ok(report.json.issues.some((i) => i.sheet === 'Materiales' && i.row === 4 && i.message.includes('NO-EXISTE')));
  assert.ok(report.json.issues.some((i) => i.sheet === 'Materiales' && i.row === 5 && i.message.includes('no es un servicio')));
  const done = await owner.post('/api/import/commit', { token: report.json.token, mode: 'create', only_valid: true });
  assert.equal(done.status, 200, done.text);
  assert.equal(done.json.result.created, 3);
  const copy = (await owner.get('/api/products')).json.find((p) => p.internal_code === 'IMP-COPIA');
  assert.equal(copy.materials_detail[0].name, 'Hoja tamano carta');
  const printing = (await owner.get('/api/products')).json.find((p) => p.internal_code === 'IMP-IMPRESION');
  assert.equal(printing.materials_detail[0].name, 'Hoja blanca oficio', 'el material puede ser un producto que ya tenias');
});

test('lo importado funciona en la venta: la copia gasta la hoja y el paquete convierte unidades', async () => {
  const emp = await ready('empleado');
  await emp.post('/api/register/open', { opening_cash: 300 });
  const products = (await emp.get('/api/products')).json;
  const copy = products.find((p) => p.internal_code === 'IMP-COPIA');
  const sheet = products.find((p) => p.internal_code === 'IMP-HOJA');
  const sold = await emp.post('/api/sales', { amount_received: 100, items: [{ product_id: copy.id, quantity: 25 }] });
  assert.equal(sold.status, 201, sold.text);
  assert.equal(loadData().products.find((p) => p.id === sheet.id).stock_current, 975);
  const pack = await emp.post('/api/sales', { amount_received: 500, items: [{ product_id: sheet.id, quantity: 1, unit: 'paquete' }] });
  assert.equal(pack.status, 201, pack.text);
  assert.equal(loadData().products.find((p) => p.id === sheet.id).stock_current, 475);
  assert.equal(loadData().products.find((p) => p.id === sheet.id).attributes.formato, 'Carta');
});

test('la plantilla de papeleria trae la hoja Materiales y no la de Lotes', async () => {
  const owner = await ready('dueno');
  const res = await fetch(`${base}/api/import/template`, { headers: { Cookie: owner.cookie } });
  const { readWorkbook } = await import('../src/xlsx.js');
  const names = readWorkbook(Buffer.from(await res.arrayBuffer())).map((s) => s.name);
  assert.ok(names.includes('Materiales'));
  assert.ok(!names.includes('Lotes'));
});
