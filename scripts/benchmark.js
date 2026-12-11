import fs from 'fs';
import os from 'os';
import path from 'path';

const sales = Number(process.argv[2] || 20000);
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'tienda-bench-'));
const { provisionUsers, loadData, saveData, storageName } = await import('../src/store.js');
provisionUsers();

const data = loadData();
const product = data.products[0];
for (let i = 1; i <= sales; i += 1) {
  const created = new Date(Date.now() - Math.random() * 90 * 86400000).toISOString();
  data.sales.push({ id: i, sale_number: `V-${i}`, user: 'empleado', subtotal: 50, discount: 0, total: 50, status: 'completada', created_at: created });
  for (let k = 0; k < 3; k += 1) {
    data.sale_items.push({ id: i * 3 + k, sale_id: i, product_id: product.id, name: product.name, quantity: 1, unit_price: 17, subtotal: 17, cost_total: 11, profit: 6 });
  }
  data.inventory_movements.push({ id: i, product_id: product.id, type: 'venta', quantity: 3, created_at: created });
}
data.counters.sales = sales + 1;
const t0 = performance.now();
saveData(data);
const bulk = performance.now() - t0;

const t1 = performance.now();
const loaded = loadData();
const load = performance.now() - t1;

loaded.products[0].name = `${loaded.products[0].name}.`;
const t2 = performance.now();
saveData(loaded);
const small = performance.now() - t2;

console.log(`motor ${storageName()} | ${sales} ventas, ${sales * 3} partidas, ${sales} movimientos`);
console.log(`guardado inicial masivo: ${bulk.toFixed(0)} ms`);
console.log(`leer todo (cada peticion): ${load.toFixed(0)} ms`);
console.log(`guardar un cambio pequeno: ${small.toFixed(0)} ms`);
const size = fs.readdirSync(process.env.DATA_DIR).filter((f) => /tienda\.(db|json)$/.test(f)).map((f) => fs.statSync(path.join(process.env.DATA_DIR, f)).size);
console.log(`tamano del archivo: ${(size[0] / 1048576).toFixed(1)} MB`);
