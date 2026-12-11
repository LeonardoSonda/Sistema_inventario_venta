import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import { tempDataDir } from './helpers.js';

const dir = tempDataDir();
const { provisionUsers, loadData, saveData, storageName, createFullSnapshot } = await import('../src/store.js');
provisionUsers();
const sqlite = storageName() === 'sqlite';

test('los cambios se guardan y se leen de nuevo', () => {
  const data = loadData();
  const original = data.products[0].name;
  data.products[0].name = 'Nombre cambiado';
  data.products.push({ ...data.products[1], id: 9000, internal_code: 'NUEVO-1', name: 'Producto nuevo' });
  saveData(data);
  const again = loadData();
  assert.equal(again.products[0].name, 'Nombre cambiado');
  assert.ok(again.products.some((p) => p.id === 9000));
  again.products = again.products.filter((p) => p.id !== 9000);
  again.products[0].name = original;
  saveData(again);
  const last = loadData();
  assert.ok(!last.products.some((p) => p.id === 9000));
  assert.equal(last.products[0].name, original);
});

test('si falla a la mitad no se guarda nada (transaccion)', { skip: !sqlite }, () => {
  const data = loadData();
  data.products[0].name = 'No debe quedar';
  const circular = { id: 99999 };
  circular.self = circular;
  data.categories.push(circular);
  assert.throws(() => saveData(data));
  assert.notEqual(loadData().products[0].name, 'No debe quedar');
});

test('la base impide dos usuarios con el mismo nombre', { skip: !sqlite }, () => {
  const data = loadData();
  data.users.push({ ...data.users[0], id: 777 });
  assert.throws(() => saveData(data));
  assert.equal(loadData().users.filter((u) => u.username === data.users[0].username).length, 1);
});

test('copia completa de la base consistente (VACUUM INTO)', { skip: !sqlite }, async () => {
  const file = path.join(dir, 'copia.db');
  assert.equal(createFullSnapshot(file), true);
  const { DatabaseSync } = await import('node:sqlite');
  const copy = new DatabaseSync(file);
  const products = copy.prepare('SELECT COUNT(*) AS n FROM products').get().n;
  copy.close();
  assert.equal(products, loadData().products.length);
});

test('varias lecturas y escrituras seguidas conservan todo', () => {
  for (let i = 0; i < 25; i += 1) {
    const data = loadData();
    data.activity_logs.push({ id: data.counters.activity_logs++, user: 'prueba', action: 'x', detail: String(i), created_at: new Date().toISOString() });
    saveData(data);
  }
  assert.ok(loadData().activity_logs.filter((row) => row.user === 'prueba').length === 25);
});

test('los archivos de datos quedan privados', { skip: !sqlite || process.platform === 'win32' }, () => {
  const mode = fs.statSync(path.join(dir, 'tienda.db')).mode & 0o777;
  assert.equal(mode, 0o600);
  for (const extra of ['tienda.db-wal', 'tienda.db-shm']) {
    const file = path.join(dir, extra);
    if (fs.existsSync(file)) assert.equal(fs.statSync(file).mode & 0o777, 0o600, extra);
  }
});
