import { now } from './security.js';
import { giroProfile } from './giros.js';

export const defaultPromotions = (timestamp = now()) => [
  {
    id: 1,
    name: 'Promocion de temporada',
    description: '10% de descuento en compras desde $500.',
    type: 'ticket_percent',
    percent: 10,
    min_total: 500,
    active: true,
    starts_at: null,
    ends_at: null,
    created_at: timestamp,
    updated_at: timestamp
  }
];

const COUNTER_TABLES = [
  'users', 'sessions', 'categories', 'suppliers', 'products', 'inventory_movements', 'register_sessions',
  'sales', 'sale_items', 'notifications', 'promotions', 'synced_operations', 'purchase_orders',
  'purchase_order_items', 'purchase_receipts', 'purchase_receipt_items', 'stock_lots', 'lot_consumptions',
  'physical_counts', 'physical_count_items', 'returns', 'return_items', 'activity_logs', 'customers', 'credit_movements', 'cash_movements', 'formulas', 'production_orders'
];

function bump(data, table) {
  const id = data.counters[table] || 1;
  data.counters[table] = id + 1;
  return id;
}

export function loadGiroCatalog(data, giroId, { withProducts = true, username = 'sistema' } = {}) {
  const profile = giroProfile(giroId);
  const timestamp = now();
  const categoryIds = [];
  let addedCategories = 0;
  let addedProducts = 0;

  for (const [name, description] of profile.categories) {
    let category = data.categories.find((row) => row.name.toLowerCase() === name.toLowerCase());
    if (!category) {
      category = { id: bump(data, 'categories'), name, description, business_mode: profile.id, active: true, created_at: timestamp, updated_at: timestamp };
      data.categories.push(category);
      addedCategories += 1;
    } else if (category.active === false) {
      category.active = true;
    }
    categoryIds.push(category.id);
  }

  if (withProducts) {
    const byCode = new Map(data.products.map((product) => [String(product.internal_code).toUpperCase(), product]));
    const created = [];
    for (const row of profile.products || []) {
      if (byCode.has(row.code)) continue;
      const type = row.type || 'producto';
      const tracks = type !== 'servicio';
      const stock = tracks ? row.stock || 0 : 0;
      const product = {
        id: bump(data, 'products'),
        internal_code: row.code,
        barcode: row.barcode || null,
        name: row.name,
        brand: row.brand || '',
        description: row.description || '',
        item_type: type,
        business_mode: profile.id,
        category_id: categoryIds[row.category - 1] || null,
        supplier_id: null,
        purchase_price: row.cost,
        sale_price: row.price,
        stock_current: stock,
        stock_min: tracks ? row.min || 0 : 0,
        stock_max: tracks ? row.max || 0 : 0,
        reorder_point: tracks ? row.reorder || 0 : 0,
        unit_measure: row.unit || (tracks ? 'pieza' : 'servicio'),
        tracks_inventory: tracks,
        perishable: row.perishable === true,
        allow_decimal: row.allowDecimal === true,
        shelf_life_days: row.shelfLifeDays || null,
        equivalences: row.equivalences || [],
        attributes: row.attributes || {},
        materials: [],
        active: true,
        created_at: timestamp,
        updated_at: timestamp,
        created_by: username,
        updated_by: username,
        notes: 'Producto de muestra'
      };
      data.products.push(product);
      byCode.set(row.code, product);
      created.push({ row, product });
      addedProducts += 1;
      if (tracks && stock > 0) {
        data.inventory_movements.push({
          id: bump(data, 'inventory_movements'), product_id: product.id, type: 'entrada', quantity: stock,
          previous_stock: 0, new_stock: stock, user: username, reason: 'Alta inicial', notes: 'Producto de muestra', created_at: timestamp
        });
        data.stock_lots.push({
          id: bump(data, 'stock_lots'), lot_number: `INI-${String(product.id).padStart(4, '0')}`, product_id: product.id,
          supplier_id: null, purchase_order_id: null, receipt_id: null, quantity_initial: stock, quantity_available: stock,
          unit_cost: row.cost, entered_at: timestamp,
          expires_at: row.perishable ? new Date(Date.now() + (row.shelfDays || 90) * 86400000).toISOString().slice(0, 10) : null,
          notes: 'Lote inicial', active: true, created_by: username, created_at: timestamp
        });
      }
    }
    for (const { row, product } of created) {
      product.materials = (row.materials || [])
        .map((material) => ({ product_id: byCode.get(material.code)?.id, quantity: material.quantity }))
        .filter((material) => material.product_id);
    }
  }
  let addedFormulas = 0;
  if (withProducts) {
    const byCode = new Map(data.products.map((product) => [String(product.internal_code).toUpperCase(), product]));
    for (const row of profile.formulas || []) {
      if (data.formulas.some((f) => f.name.toLowerCase() === row.name.toLowerCase())) continue;
      const output = byCode.get(row.product);
      const ingredients = row.ingredients
        .map((line) => ({ product_id: byCode.get(line.code)?.id, quantity: line.quantity, alternatives: (line.alternatives || []).map((code) => byCode.get(code)?.id).filter(Boolean) }))
        .filter((line) => line.product_id);
      if (!output || !ingredients.length) continue;
      data.formulas.push({
        id: bump(data, 'formulas'), name: row.name, product_id: output.id, base_quantity: row.base_quantity, ingredients,
        notes: row.notes || '', active: true, created_by: username, created_at: timestamp, updated_at: timestamp
      });
      addedFormulas += 1;
    }
  }
  return { addedCategories, addedProducts, addedFormulas };
}

export function baseData(giroId = 'abarrotes') {
  const profile = giroProfile(giroId);
  const timestamp = now();
  const data = {
    settings: { business_name: profile.default_business_name, business_mode: profile.id, giro_locked: false, default_credit_limit: 500, cash_withdraw_limit: 500, ...(profile.default_settings || {}) },
    users: [],
    sessions: [],
    categories: [],
    suppliers: [{
      id: 1, name: 'Proveedor general', company: 'Proveedor general', contact: 'Mostrador', phone: '', email: '', address: '',
      payment_terms: 'Contado', lead_time_days: 1, notes: 'Proveedor inicial para compras de prueba', active: true,
      created_at: timestamp, updated_at: timestamp
    }],
    products: [],
    inventory_movements: [],
    register_sessions: [],
    sales: [],
    sale_items: [],
    notifications: [],
    promotions: defaultPromotions(timestamp),
    synced_operations: [],
    purchase_orders: [],
    purchase_order_items: [],
    purchase_receipts: [],
    purchase_receipt_items: [],
    stock_lots: [],
    lot_consumptions: [],
    physical_counts: [],
    physical_count_items: [],
    returns: [],
    return_items: [],
    activity_logs: [],
    customers: [],
    credit_movements: [],
    cash_movements: [],
    formulas: [],
    production_orders: [],
    counters: Object.fromEntries(COUNTER_TABLES.map((table) => [table, 1]))
  };
  data.counters.suppliers = 2;
  data.counters.promotions = 2;
  loadGiroCatalog(data, profile.id, { withProducts: true, username: 'sistema' });
  return data;
}
