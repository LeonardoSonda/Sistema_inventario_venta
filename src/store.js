import fs from 'fs';
import { CREDENTIALS_FILE, ROLES } from './config.js';
import { DataStoreError, PRIVATE_FILE, TABLES, readJsonFile, writeJsonAtomic } from './storage/common.js';
import { backend } from './storage/index.js';
import { now, hashPassword, verifyPassword, needsRehash, randomPassword } from './security.js';
import { defaultPromotions } from './seed.js';
import { giroProfile, GIRO_IDS, GRANEL_UNITS } from './giros.js';

export { DataStoreError, writeJsonAtomic, readJsonFile, TABLES };

export function nextId(data, table) {
  const id = data.counters[table] || 1;
  data.counters[table] = id + 1;
  return id;
}


// IMPORTANTE: normalizeData corre en CADA peticion; no meter hashing ni trabajo pesado aqui.
export function normalizeData(data) {
  const settings = { business_name: 'Mi negocio', business_mode: 'abarrotes', giro_locked: false, default_credit_limit: 500, cash_withdraw_limit: 500, ...(data.settings || {}) };
  delete settings.show_business_mode_selector;
  if (!GIRO_IDS.includes(settings.business_mode)) settings.business_mode = 'abarrotes';
  settings.giro_locked = settings.giro_locked === true;
  settings.default_credit_limit = Number.isFinite(Number(settings.default_credit_limit)) ? Number(settings.default_credit_limit) : 500;
  settings.cash_withdraw_limit = Number.isFinite(Number(settings.cash_withdraw_limit)) ? Number(settings.cash_withdraw_limit) : 500;
  data.settings = settings;

  for (const table of TABLES) data[table] ||= [];
  data.promotions = data.promotions.length ? data.promotions : defaultPromotions(now());
  data.counters ||= {};

  data.sessions = data.sessions.filter((session) => session.token_hash);

  if (!data.suppliers.length) {
    const timestamp = now();
    data.suppliers.push({ id: 1, name: 'Proveedor general', company: 'Proveedor general', contact: 'Mostrador', phone: '', email: '', address: '', payment_terms: 'Contado', lead_time_days: 1, notes: 'Proveedor inicial', active: true, created_at: timestamp, updated_at: timestamp });
  }

  for (const user of data.users) {
    if (user.role === 'administrador') user.role = 'dueno';
    if (!ROLES.includes(user.role)) user.role = 'empleado';
    user.active = user.active !== false;
    user.theme = user.theme === 'dark' ? 'dark' : 'light';
    user.must_change_password = user.must_change_password === true;
  }

  for (const product of data.products) {
    product.active = product.active !== false;
    product.business_mode ||= settings.business_mode;
    product.item_type ||= product.tracks_inventory === false ? 'servicio' : 'producto';
    product.equivalences ||= [];
    product.brand ||= '';
    product.shelf_life_days = Number.isInteger(product.shelf_life_days) && product.shelf_life_days > 0 ? product.shelf_life_days : null;
    product.attributes ||= {};
    product.materials ||= [];
    product.perishable = product.perishable === true;
    product.unit_measure ||= product.tracks_inventory === false ? 'servicio' : 'pieza';
    product.allow_decimal = product.allow_decimal ?? GRANEL_UNITS.includes(String(product.unit_measure || '').toLowerCase());
    product.created_by ||= 'dueno';
    product.updated_by ||= product.created_by;
  }

  if (!data.stock_lots.length) {
    const timestamp = now();
    for (const product of data.products) {
      if (!product.active || !product.tracks_inventory || Number(product.stock_current || 0) <= 0) continue;
      data.stock_lots.push({
        id: data.stock_lots.length + 1, lot_number: `INI-${String(product.id).padStart(4, '0')}`, product_id: product.id,
        supplier_id: product.supplier_id || null, purchase_order_id: null, receipt_id: null,
        quantity_initial: Number(product.stock_current || 0), quantity_available: Number(product.stock_current || 0),
        unit_cost: Number(product.purchase_price || 0), entered_at: product.created_at || timestamp, expires_at: null,
        notes: 'Lote inicial migrado desde existencia actual', active: true, created_at: timestamp
      });
    }
  }

  for (const promotion of data.promotions) {
    promotion.active = promotion.active !== false;
    promotion.type ||= 'ticket_percent';
    promotion.percent = Number(promotion.percent || 0);
    promotion.min_total = Number(promotion.min_total || 0);
  }

  for (const item of data.sale_items) {
    if (item.unit_cost === undefined) {
      const product = data.products.find((p) => p.id === item.product_id);
      item.unit_cost = Number(product?.purchase_price || 0);
      item.cost_total = Number((Number(item.unit_cost) * Number(item.quantity || 0)).toFixed(2));
      item.discount_share ||= 0;
      item.net_subtotal = Number((Number(item.subtotal || 0) - Number(item.discount_share || 0)).toFixed(2));
      item.profit = Number((Number(item.net_subtotal || 0) - Number(item.cost_total || 0)).toFixed(2));
    }
  }

  for (const table of TABLES) {
    data.counters[table] = Math.max(Number(data.counters[table] || 1), ...data[table].map((row) => Number(row.id || 0) + 1), 1);
  }
  return data;
}

export function loadData() {
  return normalizeData(backend.read());
}

export function saveData(data) {
  backend.write(normalizeData(data));
}

export const storageName = () => backend.name;
export const createFullSnapshot = (destination) => backend.snapshot(destination);
export const storageRawFiles = () => backend.rawFiles();

const LEGACY_DEFAULTS = { dueno: ['dueno123'], empleado: ['empleado123'], admin: ['admin123', 'dueno123'] };

export function provisionUsers() {
  const data = loadData();
  const created = [];
  const env = process.env;
  const addUser = (name, username, role, envPassword) => {
    const password = envPassword || randomPassword();
    data.users.push({
      id: nextId(data, 'users'), name, username, role, password_hash: hashPassword(password), theme: 'light',
      active: true, must_change_password: true, last_access: null, created_at: now()
    });
    created.push({ username, role, password });
  };

  let changed = false;
  for (const user of data.users) {
    if (user.password && !user.password_hash) {
      user.password_hash = hashPassword(user.password);
      delete user.password;
      user.must_change_password = true;
      changed = true;
    }
    const known = LEGACY_DEFAULTS[user.username] || [];
    if (!user.must_change_password && known.some((candidate) => verifyPassword(candidate, user.password_hash))) {
      user.must_change_password = true;
      changed = true;
    }
  }

  if (!data.users.length) {
    addUser('Dueno', 'dueno', 'dueno', env.DUENO_PASSWORD);
    addUser('Empleado', 'empleado', 'empleado', env.EMPLEADO_PASSWORD);
  }
  if (!data.users.some((user) => user.role === 'superadmin' && user.active)) {
    let username = 'admin';
    while (data.users.some((user) => user.username === username)) username += '_';
    addUser('Administrador del sistema', username, 'superadmin', env.ADMIN_PASSWORD);
  }

  if (created.length || changed) {
    saveData(data);
  }
  if (created.length) writeCredentialsFile(created);
  return created;
}

function writeCredentialsFile(created) {
  const lines = [
    'CREDENCIALES INICIALES - GUARDALAS EN UN LUGAR SEGURO Y BORRA ESTE ARCHIVO',
    'Cada usuario debe cambiar su contrasena en el primer inicio de sesion.',
    '',
    ...created.map((row) => `${row.role.padEnd(10)} usuario: ${row.username}   contrasena: ${row.password}`),
    ''
  ];
  fs.writeFileSync(CREDENTIALS_FILE, lines.join('\n'), { mode: PRIVATE_FILE });
}

export { needsRehash, giroProfile };
