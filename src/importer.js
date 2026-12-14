import crypto from 'crypto';
import { readWorkbook, buildWorkbook, STYLE } from './xlsx.js';
import { giroProfile, GRANEL_UNITS } from './giros.js';
import { nextId } from './store.js';
import { now } from './security.js';
import { cleanCode, createStockLot, logActivity, MAX_MONEY, MAX_QUANTITY } from './domain.js';
import { addCharge } from './credit.js';
import { cleanAttributes } from './product-fields.js';

const MAX_ISSUES = 1000;

const norm = (value) => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
const isExample = (value) => /^ejemplo/i.test(String(value ?? '').trim());

const text = (value, max = 200) => {
  if (value === null || value === undefined) return '';
  const raw = typeof value === 'number' ? (Number.isInteger(value) ? String(Math.round(value)) : String(value)) : String(value);
  return raw.replace(/\s+/g, ' ').trim().slice(0, max);
};

function num(value) {
  if (value === null || value === undefined || value === '') return { value: null };
  if (typeof value === 'number') return Number.isFinite(value) ? { value } : { error: true };
  let raw = String(value).replace(/[$\s]/g, '');
  if (raw.includes(',') && raw.includes('.')) raw = raw.replace(/,/g, '');
  else if (raw.includes(',')) raw = raw.replace(',', '.');
  return /^-?\d+(\.\d+)?$/.test(raw) ? { value: Number(raw) } : { error: true };
}

function yesNo(value) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'boolean') return value;
  const v = norm(value);
  if (['si', 's', 'yes', 'y', '1', 'true', 'x'].includes(v)) return true;
  if (['no', 'n', '0', 'false'].includes(v)) return false;
  return undefined;
}

function dateValue(value) {
  if (value === null || value === undefined || value === '') return { value: null };
  const raw = String(value).trim();
  let iso = null;
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) iso = raw.slice(0, 10);
  else {
    const m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(raw);
    if (m) iso = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  if (!iso || Number.isNaN(Date.parse(iso))) return { error: true };
  return { value: iso };
}

function table(sheet) {
  if (!sheet) return null;
  const rows = sheet.rows.filter((row) => row.cells.some((cell) => cell !== null && cell !== ''));
  if (!rows.length) return { headers: [], records: [] };
  const headers = rows[0].cells.map((cell) => norm(cell));
  const records = rows.slice(1).map((row) => {
    const values = {};
    headers.forEach((header, index) => { if (header) values[header] = row.cells[index] ?? null; });
    return { row: row.number, values };
  });
  return { headers, records };
}

const BASE_COLUMNS = ['codigo_interno', 'codigo_barras', 'nombre', 'marca', 'tipo', 'categoria', 'unidad_base', 'precio_compra', 'precio_venta', 'existencia_actual', 'stock_minimo', 'stock_maximo', 'punto_reorden', 'proveedor', 'fraccionado', 'caduca', 'fecha_caducidad', 'vida_util_dias', 'notas', 'descripcion'];

export function buildPlan(data, sheetsList, mode = 'create') {
  const profile = giroProfile(data.settings.business_mode);
  const byName = new Map(sheetsList.map((sheet) => [norm(sheet.name), sheet]));
  const issues = [];
  let truncated = false;
  const issue = (sheet, row, level, message) => {
    if (issues.length >= MAX_ISSUES) { truncated = true; return; }
    issues.push({ sheet, row, level, message });
  };

  const productsTable = table(byName.get('productos'));
  if (!productsTable) throw Object.assign(new Error('El archivo no tiene la hoja "Productos". Descarga la plantilla y llena esa hoja.'), { status: 400 });
  const known = new Set([...BASE_COLUMNS, ...profile.fields.map((f) => `attr_${f.key}`)]);
  for (const header of productsTable.headers) if (header && !known.has(header)) issue('Productos', 1, 'warn', `La columna "${header}" no es de la plantilla y se ignora`);
  for (const required of ['nombre', 'precio_venta']) if (!productsTable.headers.includes(required)) issue('Productos', 1, 'error', `Falta la columna obligatoria "${required}"`);

  const unitSet = new Set([...profile.units, 'pieza', 'servicio']);
  const existingByCode = new Map(data.products.map((p) => [String(p.internal_code).toUpperCase(), p]));
  const existingByBarcode = new Map(data.products.filter((p) => p.barcode).map((p) => [p.barcode, p]));
  const seenCodes = new Map();
  const seenBarcodes = new Map();
  const products = [];
  let ignoredExamples = 0;

  for (const record of productsTable.records) {
    const v = record.values;
    if (isExample(v.codigo_interno) || isExample(v.nombre)) { ignoredExamples += 1; continue; }
    if (!text(v.nombre) && !text(v.codigo_interno) && !text(v.codigo_barras) && num(v.precio_venta).value === null) continue;
    const errors = [];
    const warnings = [];
    const item = { row: record.row, errors, warnings };

    item.name = text(v.nombre, 200);
    if (!item.name) errors.push('El nombre es obligatorio');
    else if (item.name.length > 120) errors.push('El nombre pasa de 120 caracteres');

    item.code = cleanCode(text(v.codigo_interno, 60));
    if (item.code && item.code.length > 40) errors.push('El codigo interno pasa de 40 caracteres');
    item.barcode = text(v.codigo_barras, 30) || null;
    if (item.barcode) {
      if (!/^\d{6,14}$/.test(item.barcode)) errors.push('El codigo de barras debe tener solo numeros (6 a 14 digitos)');
      else if (typeof v.codigo_barras === 'number' && ![8, 12, 13, 14].includes(item.barcode.length)) warnings.push('El codigo de barras llego como numero y quiza perdio ceros al inicio; formatea la columna como Texto');
    }
    if (item.code) {
      if (seenCodes.has(item.code)) errors.push(`El codigo interno ${item.code} ya aparece en la fila ${seenCodes.get(item.code)}`);
      else seenCodes.set(item.code, record.row);
    }
    if (item.barcode && /^\d{6,14}$/.test(item.barcode)) {
      if (seenBarcodes.has(item.barcode)) errors.push(`El codigo de barras ya aparece en la fila ${seenBarcodes.get(item.barcode)}`);
      else seenBarcodes.set(item.barcode, record.row);
    }

    const typeRaw = norm(v.tipo);
    if (!typeRaw) { item.type = 'producto'; warnings.push('Tipo vacio: se uso "producto"'); }
    else if (['producto', 'servicio'].includes(typeRaw)) item.type = typeRaw;
    else { item.type = 'producto'; errors.push('El tipo debe ser "producto" o "servicio"'); }
    const isService = item.type === 'servicio';

    const unit = text(v.unidad_base, 30).toLowerCase();
    if (!unit) { item.unit = isService ? 'servicio' : 'pieza'; warnings.push(`Unidad vacia: se uso "${item.unit}"`); }
    else if (!unitSet.has(unit)) { item.unit = unit; errors.push(`La unidad "${unit}" no es valida. Usa: ${[...unitSet].join(', ')}`); }
    else item.unit = unit;

    for (const [key, label] of [['precio_compra', 'precio de compra'], ['precio_venta', 'precio de venta'], ['existencia_actual', 'existencia'], ['stock_minimo', 'stock minimo'], ['stock_maximo', 'stock maximo'], ['punto_reorden', 'punto de reorden']]) {
      const parsed = num(v[key]);
      if (parsed.error || (parsed.value !== null && (parsed.value < 0 || parsed.value > (key === 'existencia_actual' ? MAX_QUANTITY : MAX_MONEY)))) {
        errors.push(`El ${label} no es un numero valido`);
        item[key] = 0;
      } else item[key] = parsed.value ?? 0;
    }
    if (num(v.precio_venta).value === null && !errors.some((e) => e.includes('precio de venta'))) errors.push('El precio de venta es obligatorio');
    if (!errors.some((e) => e.includes('precio')) && item.precio_venta < item.precio_compra && !isService) warnings.push('El precio de venta es menor al de compra');
    if (isService && item.existencia_actual > 0) { warnings.push('Los servicios no llevan existencia: se ignora'); item.existencia_actual = 0; }
    if (!isService && item.stock_maximo > 0 && item.existencia_actual > item.stock_maximo) warnings.push('La existencia pasa del stock maximo');

    item.brand = text(v.marca, 60);
    item.category = text(v.categoria, 80);
    item.supplier = text(v.proveedor, 80);
    item.notes = text(v.notas, 300);
    item.description = text(v.descripcion, 500);

    const fractional = yesNo(v.fraccionado);
    if (fractional === undefined) { errors.push('"fraccionado" debe ser si o no'); item.allow_decimal = false; }
    else item.allow_decimal = isService ? false : fractional ?? GRANEL_UNITS.includes(item.unit);

    const perishable = yesNo(v.caduca);
    if (perishable === undefined) { errors.push('"caduca" debe ser si o no'); item.perishable = false; }
    else if (perishable && !profile.features.expiry) { warnings.push('Este giro no maneja caducidad: se ignora'); item.perishable = false; }
    else item.perishable = !isService && perishable === true;
    const expiry = dateValue(v.fecha_caducidad);
    if (expiry.error) errors.push('La fecha de caducidad debe ser AAAA-MM-DD');
    item.expires_at = expiry.value || null;
    const shelf = num(v.vida_util_dias);
    if (shelf.error || (shelf.value !== null && (!Number.isInteger(shelf.value) || shelf.value < 1 || shelf.value > 3650))) errors.push('La vida util debe ser un numero entero de dias (1 a 3650)');
    item.shelf_life_days = shelf.value && !shelf.error ? shelf.value : null;
    if (item.expires_at && item.expires_at < now().slice(0, 10)) warnings.push('La fecha de caducidad ya paso');

    const attributes = {};
    for (const field of profile.fields) {
      const value = text(v[`attr_${field.key}`], 60);
      if (!value) continue;
      if (field.type === 'select' && !field.options.some((o) => norm(o) === norm(value))) errors.push(`${field.label}: "${value}" no esta en la lista (${field.options.join(', ')})`);
      else attributes[field.key] = field.type === 'select' ? field.options.find((o) => norm(o) === norm(value)) : value;
    }
    item.attributes = attributes;

    const found = (item.code && existingByCode.get(item.code)) || (item.barcode && existingByBarcode.get(item.barcode)) || null;
    item.existing_id = found?.id || null;
    if (item.barcode && existingByBarcode.get(item.barcode) && found && existingByBarcode.get(item.barcode).id !== found.id) errors.push('El codigo de barras pertenece a otro producto de tu inventario');
    if (item.barcode && !found && existingByBarcode.has(item.barcode)) errors.push('El codigo de barras ya existe en tu inventario');
    item.equivalences = [];
    item.materials = [];
    item.lots = [];
    products.push(item);
  }

  const fileByCode = new Map();
  for (const item of products) {
    const key = item.code || (item.barcode ? `#${item.barcode}` : null);
    if (key && !fileByCode.has(key)) fileByCode.set(key, item);
  }
  const lookupFile = (value) => fileByCode.get(cleanCode(text(value, 60))) || null;

  const eq = table(byName.get('equivalencias'));
  const eqSeen = new Set();
  for (const record of eq?.records || []) {
    const v = record.values;
    if (isExample(v.codigo_interno)) continue;
    if (!text(v.codigo_interno) && !text(v.unidad) && num(v.factor).value === null) continue;
    const product = lookupFile(v.codigo_interno);
    const unit = text(v.unidad, 20).toLowerCase();
    const factor = num(v.factor);
    if (!product) { issue('Equivalencias', record.row, 'error', `El codigo ${text(v.codigo_interno) || '(vacio)'} no esta en la hoja Productos`); continue; }
    if (!unit || factor.error || !(factor.value > 0) || factor.value > 100000) { issue('Equivalencias', record.row, 'error', 'Falta la unidad o el factor es invalido (mayor a 0)'); continue; }
    const key = `${product.code}|${unit}`;
    if (eqSeen.has(key)) { issue('Equivalencias', record.row, 'error', 'Equivalencia repetida'); continue; }
    eqSeen.add(key);
    if (product.equivalences.length >= 12) { issue('Equivalencias', record.row, 'warn', 'Un producto admite hasta 12 equivalencias'); continue; }
    product.equivalences.push({ unit, factor: factor.value });
  }

  const mat = table(byName.get('materiales'));
  for (const record of mat?.records || []) {
    const v = record.values;
    if (isExample(v.servicio_codigo)) continue;
    if (!text(v.servicio_codigo) && !text(v.material_codigo)) continue;
    const service = lookupFile(v.servicio_codigo);
    const materialCode = cleanCode(text(v.material_codigo, 60));
    const materialInFile = lookupFile(v.material_codigo);
    const materialInDb = existingByCode.get(materialCode);
    const quantity = num(v.cantidad_por_unidad);
    if (!service || service.type !== 'servicio') { issue('Materiales', record.row, 'error', `${text(v.servicio_codigo) || '(vacio)'} no es un servicio de la hoja Productos`); continue; }
    if (!(materialInFile && materialInFile.type === 'producto') && !(materialInDb && materialInDb.tracks_inventory)) { issue('Materiales', record.row, 'error', `El material ${materialCode || '(vacio)'} no existe como producto con inventario`); continue; }
    if (quantity.error || !(quantity.value > 0) || quantity.value > 10000) { issue('Materiales', record.row, 'error', 'La cantidad por unidad debe ser mayor a 0'); continue; }
    if (!profile.features.materials) { issue('Materiales', record.row, 'warn', 'Este giro no usa materiales: se ignora'); continue; }
    if (service.materials.length >= 8 || service.materials.some((m) => m.code === materialCode)) { issue('Materiales', record.row, 'error', 'Material repetido o mas de 8 materiales en el servicio'); continue; }
    service.materials.push({ code: materialCode, quantity: Number(quantity.value.toFixed(3)) });
  }

  const lots = table(byName.get('lotes'));
  for (const record of lots?.records || []) {
    const v = record.values;
    if (isExample(v.codigo_interno)) continue;
    if (!text(v.codigo_interno) && num(v.cantidad).value === null) continue;
    const product = lookupFile(v.codigo_interno);
    const quantity = num(v.cantidad);
    const expiry = dateValue(v.fecha_caducidad);
    const cost = num(v.costo_unitario);
    if (!product || product.type !== 'producto') { issue('Lotes', record.row, 'error', `El codigo ${text(v.codigo_interno) || '(vacio)'} no es un producto de la hoja Productos`); continue; }
    if (quantity.error || !(quantity.value > 0)) { issue('Lotes', record.row, 'error', 'La cantidad del lote debe ser mayor a 0'); continue; }
    if (expiry.error) { issue('Lotes', record.row, 'error', 'La fecha del lote debe ser AAAA-MM-DD'); continue; }
    if (product.perishable && !expiry.value) { issue('Lotes', record.row, 'error', 'El producto caduca: el lote necesita fecha de caducidad'); continue; }
    product.lots.push({ lot_number: text(v.lote, 40) || null, quantity: quantity.value, expires_at: expiry.value, unit_cost: cost.value ?? product.precio_compra });
  }

  for (const item of products) {
    if (item.type === 'producto' && item.lots.length) {
      const sum = Number(item.lots.reduce((s, l) => s + l.quantity, 0).toFixed(3));
      if (Math.abs(sum - item.existencia_actual) > 0.0005) item.errors.push(`La suma de lotes (${sum}) no coincide con la existencia (${item.existencia_actual})`);
    } else if (item.type === 'producto' && item.perishable && item.existencia_actual > 0 && !item.expires_at) {
      item.errors.push('El producto caduca y tiene existencia: falta la fecha de caducidad (o la hoja Lotes)');
    }
    for (const message of item.errors) issue('Productos', item.row, 'error', message);
    for (const message of item.warnings) issue('Productos', item.row, 'warn', message);
    if (item.existing_id && !item.errors.length) issue('Productos', item.row, 'warn', mode === 'upsert' ? 'Ya existe: se actualizara' : 'Ya existe: se omitira (elige "crear y actualizar" para cambiarla)');
  }

  const categoryNames = new Map(data.categories.map((c) => [c.name.toLowerCase(), c]));
  const newCategories = new Map();
  const categorySheet = table(byName.get('categorias'));
  for (const record of categorySheet?.records || []) {
    const name = text(record.values.nombre, 80);
    if (!name || isExample(name)) continue;
    if (!categoryNames.has(name.toLowerCase())) newCategories.set(name.toLowerCase(), { name, description: text(record.values.descripcion, 200), row: record.row });
  }
  for (const item of products) if (!item.errors.length && item.category && !categoryNames.has(item.category.toLowerCase()) && !newCategories.has(item.category.toLowerCase())) {
    newCategories.set(item.category.toLowerCase(), { name: item.category, description: '', row: item.row });
    issue('Productos', item.row, 'warn', `La categoria "${item.category}" no existe: se creara`);
  }

  const supplierNames = new Map(data.suppliers.map((s) => [s.name.toLowerCase(), s]));
  const newSuppliers = new Map();
  const supplierSheet = table(byName.get('proveedores'));
  const supplierSeen = new Set();
  for (const record of supplierSheet?.records || []) {
    const v = record.values;
    const name = text(v.nombre, 80);
    if (!name || isExample(name)) continue;
    if (supplierSeen.has(name.toLowerCase())) { issue('Proveedores', record.row, 'error', 'Proveedor repetido en el archivo'); continue; }
    supplierSeen.add(name.toLowerCase());
    if (supplierNames.has(name.toLowerCase())) { issue('Proveedores', record.row, 'warn', 'El proveedor ya existe: se conserva el actual'); continue; }
    const days = num(v.dias_entrega);
    newSuppliers.set(name.toLowerCase(), {
      name, company: text(v.empresa, 80) || name, contact: text(v.contacto, 80), phone: text(v.telefono, 30), email: text(v.correo, 80),
      address: text(v.direccion, 150), payment_terms: text(v.condiciones_pago, 60) || 'Contado', lead_time_days: days.value ?? 1
    });
  }
  for (const item of products) if (!item.errors.length && item.supplier && !supplierNames.has(item.supplier.toLowerCase()) && !newSuppliers.has(item.supplier.toLowerCase())) {
    newSuppliers.set(item.supplier.toLowerCase(), { name: item.supplier, company: item.supplier, contact: '', phone: '', email: '', address: '', payment_terms: 'Contado', lead_time_days: 1 });
    issue('Productos', item.row, 'warn', `El proveedor "${item.supplier}" no existe: se creara`);
  }

  const customers = [];
  const customerSheet = table(byName.get('clientes'));
  const customerSeen = new Set();
  const dbCustomers = new Set(data.customers.map((c) => c.name.toLowerCase()));
  for (const record of customerSheet?.records || []) {
    const v = record.values;
    const name = text(v.nombre, 80);
    if (!name || isExample(name)) continue;
    const errors = [];
    if (name.length < 2) errors.push('El nombre del cliente es muy corto');
    if (customerSeen.has(name.toLowerCase())) errors.push('Cliente repetido en el archivo');
    customerSeen.add(name.toLowerCase());
    const phone = String(v.telefono ?? '').replace(/\D/g, '');
    if (phone && (phone.length < 8 || phone.length > 13)) errors.push('El telefono no es valido');
    const limit = num(v.limite_credito);
    const balance = num(v.saldo_inicial);
    const promised = dateValue(v.fecha_promesa);
    if (limit.error || (limit.value !== null && limit.value < 0)) errors.push('El limite de credito no es valido');
    if (balance.error || (balance.value !== null && (balance.value < 0 || balance.value > MAX_MONEY))) errors.push('El saldo inicial no es valido');
    if (promised.error) errors.push('La fecha de promesa debe ser AAAA-MM-DD');
    const exists = dbCustomers.has(name.toLowerCase());
    for (const message of errors) issue('Clientes', record.row, 'error', message);
    if (exists && !errors.length) issue('Clientes', record.row, 'warn', 'El cliente ya existe: se omite');
    customers.push({ row: record.row, name, phone, credit_limit: limit.value, balance: balance.value || 0, promised_date: promised.value, errors, exists });
  }

  const control = table(byName.get('control'));
  let expected = null;
  if (control) {
    expected = {};
    for (const record of control.records) {
      const label = norm(Object.values(record.values)[0]);
      const value = num(Object.values(record.values)[1]);
      if (value.value === null) continue;
      if (label.includes('servicio')) expected.services = value.value;
      else if (label.includes('valor')) expected.inventory_value = value.value;
      else if (label.includes('cero') || label.includes('sin_existencia') || label.includes('existencia_0')) expected.zero_stock = value.value;
      else if (label.includes('producto')) expected.products = value.value;
    }
    if (!Object.keys(expected).length) expected = null;
  }

  const valid = products.filter((item) => !item.errors.length);
  const stockOf = (item) => (item.type === 'producto' ? item.existencia_actual : 0);
  const computed = {
    products: valid.filter((i) => i.type === 'producto').length,
    services: valid.filter((i) => i.type === 'servicio').length,
    inventory_value: Number(valid.reduce((sum, i) => sum + stockOf(i) * i.precio_compra, 0).toFixed(2)),
    zero_stock: valid.filter((i) => i.type === 'producto' && i.existencia_actual === 0).length
  };
  const errorRows = products.filter((i) => i.errors.length).length;
  return {
    products,
    newCategories: [...newCategories.values()],
    newSuppliers: [...newSuppliers.values()],
    customers,
    issues,
    truncated,
    control: { expected, computed },
    summary: {
      products: { rows: products.length, new: valid.filter((i) => !i.existing_id).length, existing: valid.filter((i) => i.existing_id).length, errors: errorRows, warnings: products.filter((i) => !i.errors.length && i.warnings.length).length },
      customers: { rows: customers.length, new: customers.filter((c) => !c.errors.length && !c.exists).length, existing: customers.filter((c) => !c.errors.length && c.exists).length, errors: customers.filter((c) => c.errors.length).length, initial_balance: Number(customers.filter((c) => !c.errors.length && !c.exists).reduce((s, c) => s + c.balance, 0).toFixed(2)) },
      categories_new: newCategories.size,
      suppliers_new: newSuppliers.size,
      equivalences: products.reduce((s, i) => s + i.equivalences.length, 0),
      materials: products.reduce((s, i) => s + i.materials.length, 0),
      lots: products.reduce((s, i) => s + i.lots.length, 0),
      examples_ignored: ignoredExamples,
      errors: issues.filter((i) => i.level === 'error').length,
      warnings: issues.filter((i) => i.level === 'warn').length
    }
  };
}

export function publicReport(plan, extra = {}) {
  return { summary: plan.summary, issues: plan.issues, truncated: plan.truncated, control: plan.control, ...extra };
}

export function applyPlan(data, plan, { mode = 'create', onlyValid = false, updateStock = false }, username) {
  if (!onlyValid && plan.summary.errors > 0) {
    throw Object.assign(new Error('Hay filas con errores. Corrigelas en el Excel o elige importar solo las filas validas.'), { status: 409 });
  }
  const timestamp = now();
  const mark = `Importacion Excel ${timestamp.slice(0, 10)}`;
  const result = { created: 0, updated: 0, skipped: 0, customers: 0, categories: 0, suppliers: 0, balance: 0 };

  const categoryId = new Map(data.categories.map((c) => [c.name.toLowerCase(), c.id]));
  for (const row of plan.newCategories) {
    if (categoryId.has(row.name.toLowerCase())) continue;
    const id = nextId(data, 'categories');
    data.categories.push({ id, name: row.name, description: row.description, business_mode: data.settings.business_mode, active: true, created_at: timestamp, updated_at: timestamp });
    categoryId.set(row.name.toLowerCase(), id);
    result.categories += 1;
  }
  const supplierId = new Map(data.suppliers.map((s) => [s.name.toLowerCase(), s.id]));
  for (const row of plan.newSuppliers) {
    if (supplierId.has(row.name.toLowerCase())) continue;
    const id = nextId(data, 'suppliers');
    data.suppliers.push({ id, ...row, notes: mark, active: true, created_at: timestamp, updated_at: timestamp });
    supplierId.set(row.name.toLowerCase(), id);
    result.suppliers += 1;
  }

  const imported = [];
  const codeToProduct = new Map(data.products.map((p) => [String(p.internal_code).toUpperCase(), p]));
  const profile = giroProfile(data.settings.business_mode);

  for (const item of plan.products) {
    if (item.errors.length) continue;
    const tracks = item.type === 'producto';
    const common = {
      name: item.name, brand: item.brand, description: item.description, item_type: item.type, barcode: item.barcode,
      category_id: categoryId.get(item.category.toLowerCase()) || null, supplier_id: supplierId.get(item.supplier.toLowerCase()) || null,
      purchase_price: item.precio_compra, sale_price: item.precio_venta,
      stock_min: tracks ? item.stock_minimo : 0, stock_max: tracks ? item.stock_maximo : 0, reorder_point: tracks ? item.punto_reorden : 0,
      unit_measure: item.unit, tracks_inventory: tracks, perishable: item.perishable, allow_decimal: item.allow_decimal, shelf_life_days: item.shelf_life_days,
      notes: item.notes, updated_at: timestamp, updated_by: username
    };
    if (item.existing_id) {
      if (mode !== 'upsert') { result.skipped += 1; continue; }
      const product = data.products.find((p) => p.id === item.existing_id);
      Object.assign(product, common);
      product.attributes = cleanAttributes(profile, item.attributes, product.attributes);
      if (item.equivalences.length) product.equivalences = item.equivalences;
      if (updateStock && tracks && item.existencia_actual !== product.stock_current) {
        const diff = Number((item.existencia_actual - product.stock_current).toFixed(3));
        const previous = product.stock_current;
        product.stock_current = item.existencia_actual;
        data.inventory_movements.push({
          id: nextId(data, 'inventory_movements'), product_id: product.id, type: diff > 0 ? 'entrada' : 'salida', quantity: Math.abs(diff),
          previous_stock: previous, new_stock: product.stock_current, user: username, reason: `Ajuste por importacion Excel`, notes: mark, created_at: timestamp
        });
        if (diff > 0) createStockLot(data, product, { quantity: diff, expires_at: item.expires_at, lot_number: `IMP-${timestamp.slice(0, 10)}`, notes: mark }, username, timestamp);
        else {
          let pending = -diff;
          for (const lot of data.stock_lots.filter((l) => l.product_id === product.id && l.active && l.quantity_available > 0).sort((a, b) => a.id - b.id)) {
            const take = Math.min(pending, lot.quantity_available);
            lot.quantity_available = Number((lot.quantity_available - take).toFixed(3));
            pending = Number((pending - take).toFixed(3));
            if (pending <= 0) break;
          }
        }
      }
      result.updated += 1;
      imported.push({ item, product });
      continue;
    }
    const id = nextId(data, 'products');
    let code = item.code || item.barcode || `P${String(id).padStart(5, '0')}`;
    while (codeToProduct.has(code)) code = `${code}-${id}`;
    const stock = tracks ? item.existencia_actual : 0;
    const product = {
      id, internal_code: code, ...common, business_mode: data.settings.business_mode, stock_current: stock,
      equivalences: item.equivalences, attributes: cleanAttributes(profile, item.attributes, {}), materials: [], active: true,
      created_at: timestamp, created_by: username
    };
    data.products.push(product);
    codeToProduct.set(code, product);
    if (tracks && stock > 0) {
      data.inventory_movements.push({
        id: nextId(data, 'inventory_movements'), product_id: id, type: 'entrada', quantity: stock, previous_stock: 0, new_stock: stock,
        user: username, reason: 'Alta inicial (importacion Excel)', notes: mark, created_at: timestamp
      });
      const lots = item.lots.length ? item.lots : [{ lot_number: null, quantity: stock, expires_at: item.expires_at, unit_cost: item.precio_compra }];
      lots.forEach((lot, index) => createStockLot(data, product, {
        quantity: lot.quantity, expires_at: lot.expires_at, unit_cost: lot.unit_cost, lot_number: lot.lot_number || `INI-${String(id).padStart(4, '0')}${lots.length > 1 ? `-${index + 1}` : ''}`, notes: mark
      }, username, timestamp));
    }
    result.created += 1;
    imported.push({ item, product });
  }

  for (const { item, product } of imported) {
    if (item.type !== 'servicio' || !item.materials.length) continue;
    product.materials = item.materials
      .map((m) => ({ product_id: codeToProduct.get(m.code)?.id, quantity: m.quantity }))
      .filter((m) => m.product_id && m.product_id !== product.id);
  }

  for (const customer of plan.customers) {
    if (customer.errors.length || customer.exists) continue;
    const id = nextId(data, 'customers');
    const created = { id, name: customer.name, phone: customer.phone, notes: mark, credit_limit: customer.credit_limit, active: true, created_by: username, created_at: timestamp };
    data.customers.push(created);
    result.customers += 1;
    if (customer.balance > 0) {
      addCharge(data, created, { amount: customer.balance, source: 'saldo_inicial', promisedDate: customer.promised_date, user: username, note: 'Saldo inicial (importacion Excel)' });
      result.balance = Number((result.balance + customer.balance).toFixed(2));
    }
  }

  const rows = imported.map(({ product }) => product);
  result.control_after = {
    products: rows.filter((p) => p.tracks_inventory).length,
    services: rows.filter((p) => !p.tracks_inventory).length,
    inventory_value: Number(rows.reduce((sum, p) => sum + (p.tracks_inventory ? p.stock_current * p.purchase_price : 0), 0).toFixed(2)),
    zero_stock: rows.filter((p) => p.tracks_inventory && p.stock_current === 0).length
  };
  logActivity(data, username, 'importacion_excel', `Importo ${result.created} productos nuevos, ${result.updated} actualizados, ${result.customers} clientes`, result);
  return result;
}

export function parseUpload(buffer) {
  return readWorkbook(buffer);
}

export const newToken = () => crypto.randomBytes(16).toString('hex');

export function buildTemplate(data) {
  const profile = giroProfile(data.settings.business_mode);
  const fields = profile.fields;
  const features = profile.features;
  const productColumns = [
    { header: 'codigo_interno', width: 18, text: true },
    { header: 'codigo_barras', width: 18, text: true },
    { header: 'nombre', width: 34 },
    { header: 'marca', width: 16 },
    { header: 'tipo', width: 11, list: ['producto', 'servicio'] },
    { header: 'categoria', width: 20 },
    { header: 'unidad_base', width: 13, list: [...new Set([...profile.units, 'pieza', 'servicio'])] },
    { header: 'precio_compra', width: 14 },
    { header: 'precio_venta', width: 14 },
    { header: 'existencia_actual', width: 16 },
    { header: 'stock_minimo', width: 13 },
    { header: 'stock_maximo', width: 13 },
    { header: 'punto_reorden', width: 14 },
    { header: 'proveedor', width: 20 },
    { header: 'fraccionado', width: 12, list: ['si', 'no'] },
    ...(features.expiry ? [{ header: 'caduca', width: 10, list: ['si', 'no'] }, { header: 'fecha_caducidad', width: 16, text: true }, { header: 'vida_util_dias', width: 15 }] : []),
    ...fields.map((f) => ({ header: `attr_${f.key}`, width: 18, ...(f.type === 'select' ? { list: f.options } : {}) })),
    { header: 'notas', width: 24 },
    { header: 'descripcion', width: 28 }
  ];
  const examples = profile.products.slice(0, 3).map((p, i) => {
    const cells = {
      codigo_interno: `EJEMPLO-${String(i + 1).padStart(3, '0')}`, codigo_barras: p.barcode || '', nombre: p.name, marca: p.brand || '', tipo: p.type || 'producto',
      categoria: profile.categories[p.category - 1]?.[0] || '', unidad_base: p.unit || 'pieza', precio_compra: p.cost, precio_venta: p.price, existencia_actual: p.stock ?? '',
      stock_minimo: p.min ?? '', stock_maximo: p.max ?? '', punto_reorden: p.reorder ?? '', proveedor: 'Proveedor de ejemplo', fraccionado: p.allowDecimal ? 'si' : 'no',
      caduca: p.perishable ? 'si' : 'no', fecha_caducidad: p.perishable ? '2027-12-31' : '', vida_util_dias: p.shelfLifeDays || '', notas: 'Fila de ejemplo: borrala', descripcion: ''
    };
    for (const f of fields) cells[`attr_${f.key}`] = p.attributes?.[f.key] || '';
    return productColumns.map((c) => cells[c.header] ?? '');
  });
  const first = profile.products[0];
  const sheets = [
    {
      name: 'Leeme',
      rows: [
        [{ v: 'Plantilla de carga de inventario', s: STYLE.bold }],
        [`Giro: ${profile.label}. Llena la hoja Productos y, si aplica, las demas. Despues sube este archivo en Importar.`],
        [''],
        [{ v: 'Reglas', s: STYLE.bold }],
        ['1. No cambies los encabezados (fila 1) ni agregues columnas propias.'],
        ['2. Las filas cuyo codigo empieza con EJEMPLO se ignoran: puedes dejarlas o borrarlas.'],
        ['3. Obligatorios: nombre y precio_venta. Lo demas es opcional.'],
        ['4. Decimales con punto (12.50). Fechas AAAA-MM-DD. Si/No como "si" o "no".'],
        ['5. Los codigos (interno y de barras) estan en formato Texto: no pierden ceros.'],
        ['6. La existencia va en la UNIDAD BASE (hojas, piezas, kilos...). Los paquetes/cajas se definen en Equivalencias.'],
        ['7. Servicios: tipo = servicio, sin existencia. Si gastan material, usa la hoja Materiales.'],
        ['8. Antes de subir, llena la hoja Control con tus totales para verificar que todo se paso bien.'],
        ['9. Las fotos no se importan: agregalas despues con la Alta rapida.']
      ],
      columns: []
    },
    { name: 'Productos', columns: productColumns, rows: examples, examples: examples.length },
    { name: 'Equivalencias', columns: [{ header: 'codigo_interno', width: 18, text: true }, { header: 'unidad', width: 14 }, { header: 'factor', width: 12 }], rows: first?.equivalences?.length ? [['EJEMPLO-001', first.equivalences[0].unit, first.equivalences[0].factor]] : [['EJEMPLO-001', 'caja', 12]], examples: 1 },
    ...(features.materials ? [{ name: 'Materiales', columns: [{ header: 'servicio_codigo', width: 20, text: true }, { header: 'material_codigo', width: 20, text: true }, { header: 'cantidad_por_unidad', width: 20 }], rows: [['EJEMPLO-002', 'EJEMPLO-001', 1]], examples: 1 }] : []),
    { name: 'Proveedores', columns: ['nombre', 'empresa', 'contacto', 'telefono', 'correo', 'direccion', 'condiciones_pago', 'dias_entrega'].map((header) => ({ header, width: 20 })), rows: [['EJEMPLO Distribuidora', 'Distribuidora SA', 'Juan', '9990000000', 'ventas@ejemplo.com', 'Calle 1', 'Contado', 2]], examples: 1 },
    { name: 'Categorias', columns: [{ header: 'nombre', width: 28 }, { header: 'descripcion', width: 46 }], rows: profile.categories.map(([name, description]) => [name, description]) },
    ...(features.expiry ? [{ name: 'Lotes', columns: [{ header: 'codigo_interno', width: 18, text: true }, { header: 'lote', width: 14 }, { header: 'cantidad', width: 12 }, { header: 'fecha_caducidad', width: 16, text: true }, { header: 'costo_unitario', width: 14 }], rows: [['EJEMPLO-001', 'L-001', 10, '2027-06-30', 11]], examples: 1 }] : []),
    { name: 'Clientes', columns: [{ header: 'nombre', width: 28 }, { header: 'telefono', width: 16, text: true }, { header: 'limite_credito', width: 16 }, { header: 'saldo_inicial', width: 16 }, { header: 'fecha_promesa', width: 16, text: true }], rows: [['EJEMPLO Juanito Perez', '9991234567', 500, 150, '2027-01-15']], examples: 1 },
    { name: 'Control', columns: [{ header: 'concepto', width: 46 }, { header: 'valor', width: 18 }], rows: [['Total de productos (con inventario)', ''], ['Total de servicios', ''], ['Valor del inventario a costo (existencia x precio de compra)', ''], ['Productos con existencia 0', '']] }
  ];
  return buildWorkbook(sheets);
}

export function buildReportWorkbook(report, result = null) {
  const rows = [];
  const add = (label, value) => rows.push([{ v: label, s: STYLE.bold }, value]);
  const s = report.summary;
  add('Filas de productos', s.products.rows);
  add('Productos nuevos', s.products.new);
  add('Productos que ya existen', s.products.existing);
  add('Filas con error', s.products.errors);
  add('Clientes nuevos', s.customers.new);
  add('Saldo inicial de fiado', s.customers.initial_balance);
  const c = report.control;
  add('Control: productos (calculado del Excel)', c.computed.products);
  add('Control: servicios (calculado del Excel)', c.computed.services);
  add('Control: valor del inventario a costo (calculado)', c.computed.inventory_value);
  add('Control: productos con existencia 0 (calculado)', c.computed.zero_stock);
  if (c.expected) {
    add('Control: productos (tu Excel)', c.expected.products ?? '');
    add('Control: servicios (tu Excel)', c.expected.services ?? '');
    add('Control: valor del inventario (tu Excel)', c.expected.inventory_value ?? '');
    add('Control: productos en cero (tu Excel)', c.expected.zero_stock ?? '');
  }
  if (result) {
    add('RESULTADO: productos creados', result.created);
    add('RESULTADO: productos actualizados', result.updated);
    add('RESULTADO: omitidos', result.skipped);
    add('RESULTADO: clientes creados', result.customers);
    add('RESULTADO en el sistema: valor del inventario', result.control_after.inventory_value);
  }
  return buildWorkbook([
    { name: 'Resumen', columns: [{ header: 'Concepto', width: 52 }, { header: 'Valor', width: 18 }], rows },
    {
      name: 'Detalle',
      columns: [{ header: 'Hoja', width: 16 }, { header: 'Fila', width: 8 }, { header: 'Nivel', width: 10 }, { header: 'Mensaje', width: 90 }],
      rows: report.issues.map((i) => {
        const style = i.level === 'error' ? STYLE.bad : STYLE.warn;
        return [{ v: i.sheet, s: style }, { v: i.row, s: style }, { v: i.level === 'error' ? 'Error' : 'Aviso', s: style }, { v: i.message, s: style }];
      })
    }
  ]);
}
