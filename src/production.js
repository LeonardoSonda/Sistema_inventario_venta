import { nextId } from './store.js';
import { now } from './security.js';
import { applyStockMovement, consumeFifoLots, logActivity, MAX_QUANTITY } from './domain.js';

const round3 = (value) => Number(Number(value).toFixed(3));

export function cleanFormula(data, body, selfId = null) {
  const name = String(body.name || '').trim();
  if (name.length < 3 || name.length > 80) throw new Error('El nombre de la formula debe tener de 3 a 80 caracteres');
  if (data.formulas.some((f) => f.active && f.id !== selfId && f.name.toLowerCase() === name.toLowerCase())) throw new Error('Ya existe una formula con ese nombre');
  const output = data.products.find((p) => p.id === Number(body.product_id) && p.active && p.tracks_inventory);
  if (!output) throw new Error('Elige el producto terminado que produce esta formula');
  const base = Number(body.base_quantity);
  if (!Number.isFinite(base) || base <= 0 || base > MAX_QUANTITY) throw new Error('La cantidad base de la formula debe ser mayor a cero');
  const rows = Array.isArray(body.ingredients) ? body.ingredients : [];
  if (!rows.length || rows.length > 30) throw new Error('La formula necesita de 1 a 30 ingredientes');
  const used = new Set();
  const ingredients = rows.map((row) => {
    const product = data.products.find((p) => p.id === Number(row.product_id) && p.active && p.tracks_inventory);
    const quantity = Number(row.quantity);
    if (!product || product.id === output.id) throw new Error('Un ingrediente no es valido (debe ser una materia prima con inventario, distinta del producto terminado)');
    if (!Number.isFinite(quantity) || quantity <= 0 || quantity > MAX_QUANTITY) throw new Error(`La cantidad de ${product.name} debe ser mayor a cero`);
    if (used.has(product.id)) throw new Error(`${product.name} esta repetido en la formula`);
    used.add(product.id);
    const alternatives = [...new Set((Array.isArray(row.alternatives) ? row.alternatives : []).map(Number))].filter((id) => id !== product.id && id !== output.id);
    if (alternatives.length > 10) throw new Error('Maximo 10 alternativas por ingrediente');
    for (const id of alternatives) if (!data.products.some((p) => p.id === id && p.active && p.tracks_inventory)) throw new Error('Una alternativa no es valida');
    return { product_id: product.id, quantity: round3(quantity), alternatives };
  });
  return { name, product_id: output.id, base_quantity: round3(base), ingredients, notes: String(body.notes || '').trim().slice(0, 500) };
}

export function formulaView(data, formula) {
  const output = data.products.find((p) => p.id === formula.product_id);
  return {
    ...formula,
    product_name: output?.name || 'Producto eliminado',
    unit: output?.unit_measure || '',
    shelf_life_days: output?.shelf_life_days || null,
    ingredients: formula.ingredients.map((line) => {
      const product = data.products.find((p) => p.id === line.product_id);
      return {
        ...line,
        name: product?.name || 'Eliminado',
        unit: product?.unit_measure || '',
        alternatives_detail: line.alternatives.map((id) => {
          const alt = data.products.find((p) => p.id === id);
          return { id, name: alt?.name || 'Eliminado', stock_current: alt?.stock_current || 0 };
        })
      };
    })
  };
}

export function planProduction(data, formula, quantity, substitutions = {}) {
  const planned = Number(quantity);
  if (!Number.isFinite(planned) || planned <= 0 || planned > MAX_QUANTITY) throw new Error('La cantidad a producir debe ser mayor a cero');
  const factor = planned / formula.base_quantity;
  const lines = formula.ingredients.map((line) => {
    const chosenId = Number(substitutions[line.product_id] || line.product_id);
    if (chosenId !== line.product_id && !line.alternatives.includes(chosenId)) throw new Error('Ese ingrediente no esta permitido como sustituto en esta formula');
    const product = data.products.find((p) => p.id === chosenId && p.active && p.tracks_inventory);
    if (!product) throw new Error('Un ingrediente ya no esta disponible');
    const required = round3(line.quantity * factor);
    if (required < 0.001) throw new Error('La cantidad a producir es muy pequena para esta formula: un ingrediente queda en menos de 0.001');
    return { line_product_id: line.product_id, product_id: product.id, name: product.name, unit: product.unit_measure, required, stock: product.stock_current };
  });
  const totals = new Map();
  for (const line of lines) totals.set(line.product_id, round3((totals.get(line.product_id) || 0) + line.required));
  for (const line of lines) {
    line.enough = Number(line.stock) + 1e-9 >= totals.get(line.product_id);
    line.missing = line.enough ? 0 : round3(totals.get(line.product_id) - line.stock);
  }
  return { planned, factor, lines, can_produce: lines.every((line) => line.enough) };
}

const addDays = (iso, days) => new Date(Date.parse(iso) + days * 86400000).toISOString().slice(0, 10);

export function runProduction(data, body, username) {
  const formula = data.formulas.find((f) => f.id === Number(body.formula_id) && f.active);
  if (!formula) throw new Error('Formula no encontrada');
  const output = data.products.find((p) => p.id === formula.product_id && p.active && p.tracks_inventory);
  if (!output) throw new Error('El producto terminado de esta formula ya no existe');
  const plan = planProduction(data, formula, body.quantity, body.substitutions || {});
  const missing = plan.lines.find((line) => !line.enough);
  if (missing) throw new Error(`Falta ${missing.missing} ${missing.unit} de ${missing.name} para producir ${plan.planned}`);

  const actual = body.actual_quantity === undefined || body.actual_quantity === '' ? plan.planned : Number(body.actual_quantity);
  if (!Number.isFinite(actual) || actual <= 0 || actual > plan.planned * 2) throw new Error('La cantidad realmente producida no es valida');

  const timestamp = now();
  let expires = body.expires_at ? String(body.expires_at).slice(0, 10) : null;
  if (expires && (!/^\d{4}-\d{2}-\d{2}$/.test(expires) || Number.isNaN(Date.parse(expires)))) throw new Error('Fecha de caducidad invalida');
  if (!expires && output.perishable) {
    if (!output.shelf_life_days) throw new Error(`${output.name} caduca: indica la fecha de caducidad o define su vida util en dias en el producto`);
    expires = addDays(timestamp, output.shelf_life_days);
  }

  const id = nextId(data, 'production_orders');
  const folio = `OP-${String(id).padStart(5, '0')}`;
  const day = timestamp.slice(0, 10);
  const sameDay = data.production_orders.filter((o) => o.product_id === output.id && o.created_at.slice(0, 10) === day).length + 1;
  const lotNumber = String(body.lot_number || '').trim().slice(0, 40) || `L${day.slice(2).replace(/-/g, '')}-${String(sameDay).padStart(2, '0')}`;

  let totalCost = 0;
  const used = [];
  for (const line of plan.lines) {
    const product = data.products.find((p) => p.id === line.product_id);
    const { totalCost: cost } = consumeFifoLots(data, product, line.required, null, username, timestamp);
    applyStockMovement(data, product, { type: 'consumo', quantity: line.required, reason: `Produccion ${folio}: ${formula.name}`, skip_lot_consumption: true }, username, timestamp);
    totalCost += cost;
    used.push({ line_product_id: line.line_product_id, product_id: product.id, name: product.name, unit: product.unit_measure, quantity: line.required, cost });
  }
  totalCost = Number(totalCost.toFixed(2));
  const unitCost = Number((totalCost / actual).toFixed(4));
  applyStockMovement(data, output, { type: 'entrada', quantity: actual, unit_cost: unitCost, lot_number: lotNumber, expires_at: expires, reason: `Produccion ${folio}: ${formula.name}`, notes: String(body.notes || '').slice(0, 200), allow_missing_expiry: !output.perishable }, username, timestamp);
  output.purchase_price = unitCost;

  const order = {
    id, folio, formula_id: formula.id, formula_name: formula.name, product_id: output.id, product_name: output.name, unit: output.unit_measure,
    planned_quantity: plan.planned, actual_quantity: actual, yield_percent: Number(((actual / plan.planned) * 100).toFixed(1)),
    ingredients: used, total_cost: totalCost, unit_cost: unitCost, lot_number: lotNumber, expires_at: expires,
    notes: String(body.notes || '').trim().slice(0, 300), user: username, status: 'completada', created_at: timestamp
  };
  data.production_orders.push(order);
  logActivity(data, username, 'produccion', `${folio}: ${actual} ${output.unit_measure} de ${output.name} (costo ${totalCost})`, { order_id: id });
  return order;
}

export function productionSummary(data) {
  const month = now().slice(0, 7);
  const orders = data.production_orders.filter((o) => o.created_at.slice(0, 7) === month);
  const byProduct = new Map();
  for (const order of orders) {
    const entry = byProduct.get(order.product_id) || { name: order.product_name, unit: order.unit, quantity: 0, cost: 0 };
    entry.quantity = Number((entry.quantity + order.actual_quantity).toFixed(3));
    entry.cost = Number((entry.cost + order.total_cost).toFixed(2));
    byProduct.set(order.product_id, entry);
  }
  return {
    orders_month: orders.length,
    cost_month: Number(orders.reduce((sum, o) => sum + o.total_cost, 0).toFixed(2)),
    by_product: [...byProduct.values()].sort((a, b) => b.quantity - a.quantity).slice(0, 6),
    last: data.production_orders.slice(-5).reverse().map((o) => ({ folio: o.folio, product_name: o.product_name, actual_quantity: o.actual_quantity, unit: o.unit, unit_cost: o.unit_cost, lot_number: o.lot_number, created_at: o.created_at }))
  };
}
