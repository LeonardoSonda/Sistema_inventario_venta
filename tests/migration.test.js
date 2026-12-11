import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { tempDataDir } from './helpers.js';

const dir = tempDataDir();
const here = path.dirname(fileURLToPath(import.meta.url));
fs.copyFileSync(path.join(here, 'fixtures', 'datos-v9.json'), path.join(dir, 'papeleria.json'));
const original = fs.readFileSync(path.join(dir, 'papeleria.json'), 'utf8');

const { provisionUsers, loadData, storageName } = await import('../src/store.js');
const security = await import('../src/security.js');

test('migracion desde v9: conserva datos, fuerza cambio de contrasenas conocidas y crea superadmin', () => {
  const created = provisionUsers();
  assert.equal(created.length, 1, 'solo se crea el superadmin; dueno y empleado ya existian');
  assert.equal(created[0].role, 'superadmin');
  const data = loadData();
  assert.ok(data.products.length >= 7, 'los productos de la v9 se conservan');
  assert.equal(data.settings.business_mode, 'abarrotes', 'el giro guardado en tus datos v9 se respeta');
  const dueno = data.users.find((u) => u.username === 'dueno');
  const empleado = data.users.find((u) => u.username === 'empleado');
  assert.equal(dueno.must_change_password, true, 'dueno123 es una clave conocida');
  assert.equal(empleado.must_change_password, true);
  if (storageName() === 'sqlite') {
    assert.ok(fs.existsSync(path.join(dir, 'tienda.db')));
    const archived = fs.readdirSync(dir).find((name) => name.startsWith('papeleria.json.migrado-'));
    assert.ok(archived, 'el JSON original se conserva archivado');
    assert.equal(fs.readFileSync(path.join(dir, archived), 'utf8'), original, 'el contenido original no cambia');
    assert.equal(data.products.length, JSON.parse(original).products.length, 'no se pierde ningun producto');
  } else {
    assert.equal(fs.readFileSync(path.join(dir, 'papeleria.json'), 'utf8'), original, 'el archivo v9 no se toca');
    assert.ok(fs.existsSync(path.join(dir, 'tienda.json')));
  }
});

test('los hashes pbkdf2 de la v9 siguen funcionando y se detectan para actualizar', () => {
  const salt = 'abc123';
  const hash = crypto.pbkdf2Sync('MiClave-2026', salt, 120000, 32, 'sha256').toString('hex');
  const legacy = `pbkdf2:${salt}:${hash}`;
  assert.equal(security.verifyPassword('MiClave-2026', legacy), true);
  assert.equal(security.verifyPassword('otra', legacy), false);
  assert.equal(security.needsRehash(legacy), true);
  assert.equal(security.needsRehash(security.hashPassword('x1y2z3w4')), false);
});

test('ya no se aceptan contrasenas en texto plano', () => {
  assert.equal(security.verifyPassword('dueno123', 'dueno123'), false);
  assert.equal(security.verifyPassword('', ''), false);
});

test('politica de contrasenas', () => {
  assert.ok(security.passwordProblem('corta1'));
  assert.ok(security.passwordProblem('soloLetrasAqui'));
  assert.ok(security.passwordProblem('12345678'));
  assert.ok(security.passwordProblem('dueno123'));
  assert.ok(security.passwordProblem('MiDueno2026', 'dueno'));
  assert.equal(security.passwordProblem('Tortilla-Fresca-26', 'dueno'), null);
});
