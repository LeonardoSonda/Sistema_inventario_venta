import { nextId } from './store.js';
import { now } from './security.js';
import { giroProfile } from './giros.js';
import { addCharge, balanceOf, cleanDate, createCustomer, limitFor, receivablesPayload } from './credit.js';

export const MAX_QUANTITY = 100000;
export const MAX_MONEY = 10000000;

export function cleanCode(value) {
  const code = String(value || '').trim().toUpperCase();
  return code || null;
}

export function assertQuantityAllowed(product, quantity) {
  if (Math.abs(quantity * 1000 - Math.round(quantity * 1000)) > 1e-6) throw new Error('Maximo 3 decimales en la cantidad');
  if (!Number.isInteger(quantity) && !product.allow_decimal) throw new Error(`${product.name} solo se vende en cantidades completas`);
}

export function normalizeSaleQuantity(item) {
  if (!Object.prototype.hasOwnProperty.call(item, 'quantity')) return 1;
  if (item.quantity === null || item.quantity === '') throw new Error('La cantidad debe ser mayor a cero');
  const quantity = Number(item.quantity);
  if (!Number.isFinite(quantity) || quantity <= 0) throw new Error('La cantidad debe ser mayor a cero');
  if (quantity > MAX_QUANTITY) throw new Error('La cantidad es demasiado grande');
  return quantity;
}

export function assertUniqueProduct(data, body, ignoreId = null) {
  const internalCode = cleanCode(body.internal_code);
  if (!internalCode) throw new Error('El codigo interno es obligatorio');
  if (!String(body.name || '').trim()) throw new Error('El nombre es obligatorio');
  if (String(body.name).trim().length > 120) throw new Error('El nombre es demasiado largo (maximo 120 caracteres)');
  if (internalCode.length > 40 || String(body.barcode || '').length > 40) throw new Error('Los codigos son demasiado largos (maximo 40 caracteres)');
  if (data.products.some((p) => p.id !== ignoreId && cleanCode(p.internal_code) === internalCode)) {
    throw new Error('Ya existe un producto con ese codigo interno');
  }
  const barcode = cleanCode(body.barcode);
  if (barcode && data.products.some((p) => p.id !== ignoreId && cleanCode(p.barcode) === barcode)) {
    throw new Error('Ya existe un producto con ese codigo de barras');
  }
}

export function categoryName(data, id) {
  return data.categories.find((category) => category.id === Number(id))?.name || null;
}

export function supplierName(data, id) {
  return data.suppliers.find((supplier) => supplier.id === Number(id))?.name || null;
}

export function productViewFor(user, permissions, data, product) {
  const view = productView(data, product);
  if (permissions.includes('inventory')) return view;
  for (const key of ['purchase_price', 'margin', 'supplier_id', 'supplier_name', 'notes', 'reorder_point', 'created_by']) delete view[key];
  return view;
}

export function safeOperationDate(value, maxAgeDays) {
  const fallback = now();
  if (!value) return { iso: fallback, adjusted: false };
  const ms = new Date(value).getTime();
  const nowMs = Date.now();
  if (!Number.isFinite(ms) || ms > nowMs + 5 * 60 * 1000 || ms < nowMs - maxAgeDays * 86400000) return { iso: fallback, adjusted: true };
  return { iso: new Date(ms).toISOString(), adjusted: false };
}

export function productView(data, product) {
  return {
    ...product,
    active: Boolean(product.active),
    tracks_inventory: Boolean(product.tracks_inventory),
    category_name: categoryName(data, product.category_id),
    supplier_name: supplierName(data, product.supplier_id),
    unit_options: unitOptions(product),
    materials_detail: (product.materials || []).map((row) => {
      const material = data.products.find((p) => p.id === row.product_id);
      return { product_id: row.product_id, quantity: row.quantity, name: material?.name || 'Material eliminado', unit: material?.unit_measure || '' };
    }),
    lots_available: data.stock_lots
      .filter((lot) => lot.product_id === product.id && Number(lot.quantity_available || 0) > 0)
      .reduce((sum, lot) => Number((sum + Number(lot.quantity_available || 0)).toFixed(3)), 0),
    margin: product.sale_price > 0 ? Number((((product.sale_price - product.purchase_price) / product.sale_price) * 100).toFixed(2)) : 0
  };
}

export function createNotification(data, type, message, priority = 'media') {
  data.notifications.push({
    id: nextId(data, 'notifications'),
    type,
    message,
    priority,
    read: false,
    created_at: now()
  });
}

export function logActivity(data, user, action, detail, meta = {}) {
  data.activity_logs.push({
    id: nextId(data, 'activity_logs'),
    user,
    action,
    detail,
    meta,
    created_at: now()
  });
}

export function activePromotions(data, date = new Date()) {
  const time = date.getTime();
  return data.promotions
    .filter((promotion) => promotion.active)
    .filter((promotion) => !promotion.starts_at || new Date(promotion.starts_at).getTime() <= time)
    .filter((promotion) => !promotion.ends_at || new Date(promotion.ends_at).getTime() >= time);
}

export function promotionView(promotion) {
  return {
    id: promotion.id,
    name: promotion.name,
    description: promotion.description || '',
    type: promotion.type,
    percent: Number(promotion.percent || 0),
    min_total: Number(promotion.min_total || 0),
    active: promotion.active !== false,
    starts_at: promotion.starts_at || null,
    ends_at: promotion.ends_at || null
  };
}

export function calculateTicketDiscount(data, subtotal, date = new Date()) {
  const promo = activePromotions(data, date)
    .filter((promotion) => promotion.type === 'ticket_percent')
    .filter((promotion) => Number(subtotal) >= Number(promotion.min_total || 0))
    .sort((a, b) => Number(b.percent || 0) - Number(a.percent || 0))[0];
  if (!promo) return { discount: 0, promotion: null };
  return {
    discount: Number((subtotal * (Number(promo.percent || 0) / 100)).toFixed(2)),
    promotion: promotionView(promo)
  };
}

export function unitOptions(product) {
  const base = product.unit_measure || 'pieza';
  const options = [{ unit: base, factor: 1, label: `${base} (base)` }];
  for (const row of product.equivalences || []) {
    const unit = String(row.unit || '').trim();
    const factor = Number(row.factor || 0);
    if (unit && Number.isFinite(factor) && factor > 0 && !options.some((item) => item.unit === unit)) {
      options.push({ unit, factor, label: `${unit} = ${factor} ${base}` });
    }
  }
  return options;
}

export function unitFactor(product, unit) {
  if (!unit || unit === product.unit_measure) return 1;
  const option = unitOptions(product).find((row) => row.unit === unit);
  if (!option) throw new Error(`La unidad ${unit} no esta configurada para ${product.name}`);
  return Number(option.factor || 1);
}

export function createStockLot(data, product, payload, username, createdAt = now()) {
  const quantity = Number(payload.quantity || 0);
  if (!product.tracks_inventory || quantity <= 0) return null;
  const unitCost = Number(payload.unit_cost ?? product.purchase_price ?? 0);
  const lot = {
    id: nextId(data, 'stock_lots'),
    lot_number: String(payload.lot_number || `LOT-${Date.now()}-${product.id}`).trim(),
    product_id: product.id,
    supplier_id: Number(payload.supplier_id || product.supplier_id || 0) || null,
    purchase_order_id: Number(payload.purchase_order_id || 0) || null,
    receipt_id: Number(payload.receipt_id || 0) || null,
    quantity_initial: Number(quantity.toFixed(3)),
    quantity_available: Number(quantity.toFixed(3)),
    unit_cost: Number(unitCost.toFixed(4)),
    entered_at: createdAt,
    expires_at: payload.expires_at || null,
    notes: String(payload.notes || '').trim(),
    active: true,
    created_by: username,
    created_at: createdAt
  };
  data.stock_lots.push(lot);
  return lot;
}

export function fifoLotsFor(data, productId) {
  return data.stock_lots
    .filter((lot) => lot.active !== false && lot.product_id === productId && Number(lot.quantity_available || 0) > 0)
    .sort((a, b) => {
      const expA = a.expires_at ? new Date(a.expires_at).getTime() : Number.MAX_SAFE_INTEGER;
      const expB = b.expires_at ? new Date(b.expires_at).getTime() : Number.MAX_SAFE_INTEGER;
      if (expA !== expB) return expA - expB;
      return new Date(a.entered_at || a.created_at).getTime() - new Date(b.entered_at || b.created_at).getTime();
    });
}

export function estimateFifoCost(data, product, quantity) {
  let remaining = Number(quantity || 0);
  let total = 0;
  for (const lot of fifoLotsFor(data, product.id)) {
    if (remaining <= 0) break;
    const take = Math.min(remaining, Number(lot.quantity_available || 0));
    total += take * Number(lot.unit_cost || product.purchase_price || 0);
    remaining = Number((remaining - take).toFixed(3));
  }
  if (remaining > 0) total += remaining * Number(product.purchase_price || 0);
  return Number(total.toFixed(2));
}

export function consumeFifoLots(data, product, quantity, saleItemId, username, createdAt = now()) {
  let remaining = Number(quantity || 0);
  let totalCost = 0;
  const allocations = [];
  for (const lot of fifoLotsFor(data, product.id)) {
    if (remaining <= 0) break;
    const take = Math.min(remaining, Number(lot.quantity_available || 0));
    lot.quantity_available = Number((Number(lot.quantity_available || 0) - take).toFixed(3));
    totalCost += take * Number(lot.unit_cost || product.purchase_price || 0);
    const allocation = {
      id: nextId(data, 'lot_consumptions'),
      lot_id: lot.id,
      sale_item_id: saleItemId,
      product_id: product.id,
      quantity: Number(take.toFixed(3)),
      unit_cost: Number(lot.unit_cost || product.purchase_price || 0),
      total_cost: Number((take * Number(lot.unit_cost || product.purchase_price || 0)).toFixed(2)),
      user: username,
      created_at: createdAt
    };
    data.lot_consumptions.push(allocation);
    allocations.push(allocation);
    remaining = Number((remaining - take).toFixed(3));
  }
  if (remaining > 0) {
    const fallbackCost = Number(product.purchase_price || 0);
    const allocation = {
      id: nextId(data, 'lot_consumptions'),
      lot_id: null,
      sale_item_id: saleItemId,
      product_id: product.id,
      quantity: Number(remaining.toFixed(3)),
      unit_cost: fallbackCost,
      total_cost: Number((remaining * fallbackCost).toFixed(2)),
      user: username,
      created_at: createdAt,
      notes: 'Sin lote disponible; se uso costo actual como respaldo'
    };
    data.lot_consumptions.push(allocation);
    allocations.push(allocation);
    totalCost += remaining * fallbackCost;
  }
  return { totalCost: Number(totalCost.toFixed(2)), allocations };
}

export function validateProductNumbers(body, itemType) {
  const fields = ['purchase_price', 'sale_price', 'stock_current', 'stock_min', 'stock_max', 'reorder_point'];
  for (const field of fields) {
    const value = Number(body[field] || 0);
    if (!Number.isFinite(value) || value < 0) throw new Error('Los precios y existencias no pueden ser negativos');
    if (value > MAX_MONEY) throw new Error('Un valor es demasiado grande');
  }
  if (Number(body.sale_price || 0) <= 0) throw new Error('El precio de venta debe ser mayor a cero');
  if (itemType !== 'servicio' && Number(body.stock_max || 0) > 0 && Number(body.stock_min || 0) > Number(body.stock_max || 0)) {
    throw new Error('El stock minimo no puede ser mayor al maximo');
  }
}

export function applyStockMovement(data, product, payload, username, createdAt = now()) {
  if (!product.tracks_inventory) throw new Error('Este servicio no maneja inventario');
  const type = payload.type || 'ajuste_manual';
  const quantity = Number(payload.quantity || 0);
  if (!Number.isFinite(quantity) || quantity <= 0 || quantity > MAX_QUANTITY) throw new Error('Cantidad invalida');
  const newStock = ['entrada', 'compra', 'recepcion', 'devolucion'].includes(type)
    ? Number(product.stock_current) + Math.abs(quantity)
    : Number(product.stock_current) - Math.abs(quantity);
  if (newStock < 0) throw new Error('No hay existencia suficiente');
  const entryType = ['entrada', 'compra', 'recepcion', 'devolucion'].includes(type);
  if (product.perishable && ['entrada', 'compra', 'recepcion'].includes(type) && !payload.expires_at && !payload.allow_missing_expiry) {
    throw new Error(`${product.name} caduca: indica la fecha de caducidad del lote`);
  }
  if (payload.expires_at && Number.isNaN(Date.parse(payload.expires_at))) throw new Error('Fecha de caducidad invalida');
  if (!entryType && type !== 'venta' && !payload.skip_lot_consumption) {
    // IMPORTANTE: toda salida distinta de venta debe descontar lotes, si no los lotes quedan con mas existencia que el producto.
    consumeFifoLots(data, product, Math.abs(quantity), null, username, createdAt);
  }

  const movement = {
    id: nextId(data, 'inventory_movements'),
    product_id: product.id,
    type,
    quantity: Math.abs(quantity),
    previous_stock: Number(product.stock_current),
    new_stock: Number(newStock.toFixed(3)),
    user: username,
    reason: payload.reason || 'Ajuste manual',
    notes: payload.notes || '',
    offline_client_id: payload.offline_client_id || null,
    created_at: createdAt
  };
  data.inventory_movements.push(movement);
  product.stock_current = movement.new_stock;
  product.updated_at = createdAt;
  product.updated_by = username;
  if (entryType && Math.abs(quantity) > 0) {
    createStockLot(data, product, {
      quantity: Math.abs(quantity),
      unit_cost: payload.unit_cost,
      lot_number: payload.lot_number,
      supplier_id: payload.supplier_id,
      purchase_order_id: payload.purchase_order_id,
      receipt_id: payload.receipt_id,
      expires_at: payload.expires_at,
      notes: payload.notes || payload.reason || ''
    }, username, createdAt);
  }
  if (product.stock_current <= product.stock_min) createNotification(data, 'stock_bajo', `${product.name} esta en stock bajo (${product.stock_current}).`, product.stock_current === 0 ? 'alta' : 'media');
  if (product.stock_max > 0 && product.stock_current > product.stock_max) createNotification(data, 'sobrestock', `${product.name} supera el maximo recomendado (${product.stock_current}).`, 'media');
  return movement;
}

export function materialsOf(data, product) {
  return (product.materials || []).map((row) => {
    const material = data.products.find((p) => p.id === row.product_id && p.active && p.tracks_inventory);
    if (!material) throw new Error(`Un material de ${product.name} ya no esta disponible`);
    return { product: material, quantity: Number(row.quantity) };
  });
}

export function createSale(data, payload, username, options = {}) {
  const items = Array.isArray(payload.items) ? payload.items : [];
  if (!items.length) throw new Error('El carrito esta vacio');
  const remision = options.channel === 'remision';
  const register = remision ? null : currentRegister(data);
  if (!remision && !register) throw new Error('Primero abre caja');
  if (payload.offline_client_id && data.sales.some((sale) => sale.offline_client_id === payload.offline_client_id)) {
    return { duplicated: true, sale: data.sales.find((sale) => sale.offline_client_id === payload.offline_client_id), items: [] };
  }

  const timestamp = options.createdAt || now();
  const loaded = items.map((item) => {
    const product = data.products.find((p) => p.id === Number(item.product_id) && p.active);
    if (!product) throw new Error('Producto no encontrado');
    const quantity = normalizeSaleQuantity(item);
    assertQuantityAllowed(product, quantity);
    const unit = String(item.unit || product.unit_measure || 'pieza');
    const factor = product.tracks_inventory ? unitFactor(product, unit) : 1;
    const baseQuantity = Number((quantity * factor).toFixed(3));
    if (product.tracks_inventory && Number(product.stock_current) < baseQuantity) {
      throw new Error(`No hay existencia suficiente de ${product.name}`);
    }
    const unitPrice = Number((Number(product.sale_price) * factor).toFixed(2));
    return {
      product,
      materials: materialsOf(data, product),
      quantity,
      unit,
      factor,
      base_quantity: baseQuantity,
      unit_price: unitPrice,
      unit_cost: product.tracks_inventory ? Number((estimateFifoCost(data, product, baseQuantity) / baseQuantity || 0).toFixed(4)) : Number(product.purchase_price || 0),
      subtotal: Number((quantity * unitPrice).toFixed(2))
    };
  });
  // IMPORTANTE: la existencia se valida SUMANDO venta directa y materiales de servicios de todo el carrito; validar linea por linea permite sobreventa.
  const demand = new Map();
  const addDemand = (product, quantity, via) => {
    const entry = demand.get(product.id) || { product, quantity: 0, via };
    entry.quantity += quantity;
    demand.set(product.id, entry);
  };
  for (const item of loaded) {
    if (item.product.tracks_inventory) addDemand(item.product, item.base_quantity);
    for (const material of item.materials) addDemand(material.product, material.quantity * item.quantity, item.product.name);
  }
  for (const { product, quantity, via } of demand.values()) {
    if (Number(product.stock_current) + 1e-9 < quantity) {
      throw new Error(`No hay existencia suficiente de ${product.name}${via ? ` (material de ${via})` : ''}`);
    }
  }
  const subtotal = Number(loaded.reduce((sum, item) => sum + item.subtotal, 0).toFixed(2));
  const { discount, promotion } = remision ? { discount: 0, promotion: null } : calculateTicketDiscount(data, subtotal, new Date(timestamp));
  const total = Number(Math.max(0, subtotal - discount).toFixed(2));
  const wantsCredit = payload.credit === true;
  const amountReceived = remision && !wantsCredit ? total : Number(payload.amount_received || 0);
  let customer = null;
  let creditAmount = 0;
  let promisedDate = null;
  if (wantsCredit) {
    if (options.offline) throw new Error('El fiado necesita conexion al servidor');
    if (!Number.isFinite(amountReceived) || amountReceived < 0 || amountReceived >= total) throw new Error('En fiado el pago inicial debe ser menor al total');
    creditAmount = Number((total - amountReceived).toFixed(2));
    promisedDate = cleanDate(payload.promised_date);
    const existing = payload.customer_id ? data.customers.find((c) => c.id === Number(payload.customer_id) && c.active) : null;
    if (payload.customer_id && !existing) throw new Error('Cliente no encontrado');
    if (!existing && !payload.new_customer) throw new Error(remision ? 'Elige o registra al cliente' : 'Elige o registra al cliente que se lleva el fiado');
    customer = existing || createCustomer(data, { name: payload.new_customer.name, phone: payload.new_customer.phone }, username);
    const limit = limitFor(data, customer);
    const after = balanceOf(data, customer.id) + creditAmount;
    if (after > limit + 0.0049 && !options.canExceedCredit) {
      const error = new Error(`El fiado de ${customer.name} llegaria a $${after.toFixed(2)} y su limite es $${limit.toFixed(2)}. Necesita autorizacion del dueno.`);
      error.code = 'CREDIT_LIMIT';
      throw error;
    }
  } else if (remision) {
    customer = payload.customer_id ? data.customers.find((c) => c.id === Number(payload.customer_id) && c.active) : null;
    if (payload.customer_id && !customer) throw new Error('Cliente no encontrado');
    if (!customer && payload.new_customer) customer = createCustomer(data, { name: payload.new_customer.name, phone: payload.new_customer.phone }, username);
  } else {
    if (!Number.isFinite(amountReceived) || amountReceived < total) throw new Error('El efectivo recibido es menor al total');
    if (amountReceived > MAX_MONEY) throw new Error('El efectivo recibido es demasiado alto');
  }

  const saleId = nextId(data, 'sales');
  const sale = {
    id: saleId,
    channel: remision ? 'remision' : 'mostrador',
    sale_number: options.saleNumber || (remision ? `R-${String(saleId).padStart(5, '0')}` : `V-${Date.now()}`),
    user: username,
    subtotal,
    discount,
    promotion_name: promotion?.name || null,
    total,
    payment_method: wantsCredit ? (amountReceived > 0 ? 'mixto' : 'fiado') : (remision ? 'contado' : 'efectivo'),
    amount_received: amountReceived,
    change_due: wantsCredit ? 0 : Number((amountReceived - total).toFixed(2)),
    credit_amount: creditAmount,
    customer_id: customer?.id || null,
    customer_name: customer?.name || null,
    promised_date: promisedDate,
    register_session_id: register?.id || null,
    status: 'completada',
    offline_client_id: payload.offline_client_id || null,
    created_at: timestamp
  };
  data.sales.push(sale);

  loaded.forEach((item, index) => {
    const discountShare = subtotal > 0
      ? (index === loaded.length - 1
        ? Number((discount - loaded.slice(0, -1).reduce((sum, row) => sum + Number(row.discount_share || 0), 0)).toFixed(2))
        : Number(((item.subtotal / subtotal) * discount).toFixed(2)))
      : 0;
    item.discount_share = Math.max(0, discountShare);
    item.net_subtotal = Number((item.subtotal - item.discount_share).toFixed(2));
    item.cost_total = item.product.tracks_inventory
      ? estimateFifoCost(data, item.product, item.base_quantity)
      : Number((item.unit_cost * item.quantity + item.materials.reduce((sum, material) => sum + estimateFifoCost(data, material.product, material.quantity * item.quantity), 0)).toFixed(2));
    item.profit = Number((item.net_subtotal - item.cost_total).toFixed(2));
  });

  for (const item of loaded) {
    const saleItemId = nextId(data, 'sale_items');
    let finalCost = item.cost_total;
    if (item.product.tracks_inventory) {
      finalCost = consumeFifoLots(data, item.product, item.base_quantity, saleItemId, username, timestamp).totalCost;
      item.unit_cost = Number((finalCost / item.base_quantity || 0).toFixed(4));
      item.cost_total = finalCost;
      item.profit = Number((item.net_subtotal - finalCost).toFixed(2));
    }
    const materialsUsed = [];
    if (item.materials.length) {
      let materialsCost = 0;
      for (const material of item.materials) {
        const needed = Number((material.quantity * item.quantity).toFixed(3));
        const cost = consumeFifoLots(data, material.product, needed, saleItemId, username, timestamp).totalCost;
        applyStockMovement(data, material.product, {
          type: 'consumo',
          quantity: needed,
          reason: `Consumo por ${item.product.name} (${sale.sale_number})`,
          skip_lot_consumption: true
        }, username, timestamp);
        materialsCost += cost;
        materialsUsed.push({ product_id: material.product.id, name: material.product.name, quantity: needed, cost });
      }
      finalCost = Number((Number(item.product.purchase_price || 0) * item.quantity + materialsCost).toFixed(2));
      item.unit_cost = Number((finalCost / item.quantity || 0).toFixed(4));
      item.cost_total = finalCost;
      item.profit = Number((item.net_subtotal - finalCost).toFixed(2));
    }
    data.sale_items.push({
      id: saleItemId,
      sale_id: sale.id,
      product_id: item.product.id,
      name: item.product.name,
      quantity: item.quantity,
      unit: item.unit,
      unit_factor: item.factor,
      base_quantity: item.base_quantity,
      unit_price: item.unit_price,
      unit_cost: item.unit_cost,
      subtotal: item.subtotal,
      discount_share: item.discount_share,
      net_subtotal: item.net_subtotal,
      cost_total: item.cost_total,
      profit: item.profit,
      materials_used: materialsUsed
    });

    if (item.product.tracks_inventory) {
      applyStockMovement(data, item.product, {
        type: 'venta',
        quantity: item.base_quantity,
        reason: `Venta ${sale.sale_number}`,
        skip_lot_consumption: true,
        notes: options.offline ? 'Sincronizada desde modo energia' : ''
      }, username, timestamp);
    }
  }

  if (wantsCredit) {
    addCharge(data, customer, { amount: creditAmount, saleId: sale.id, registerId: register?.id || null, promisedDate, user: username, note: `Venta ${sale.sale_number}` });
    if (register) register.credit_sales_total = Number((Number(register.credit_sales_total || 0) + creditAmount).toFixed(2));
    sale.customer_balance = balanceOf(data, customer.id);
  }
  if (register) {
    register.sales_total = Number((Number(register.sales_total) + total).toFixed(2));
    register.expected_cash = registerExpected(register);
  }
  logActivity(data, username, 'venta', `Registro venta ${sale.sale_number} por ${total}`, { sale_id: sale.id, total });
  return {
    sale,
    items: loaded.map((item) => ({ name: item.product.name, quantity: item.quantity, unit: item.unit, unit_price: item.unit_price, subtotal: item.subtotal, discount_share: item.discount_share, net_subtotal: item.net_subtotal })),
    promotion
  };
}

export function isToday(isoDate) {
  return String(isoDate || '').slice(0, 10) === new Date().toISOString().slice(0, 10);
}

export function startOfLocalDay(offsetDays = 0) {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() + offsetDays);
  return date;
}

export function sameDate(a, b) {
  return a.toISOString().slice(0, 10) === b.toISOString().slice(0, 10);
}

export function saleItemsFor(data, sales) {
  const ids = new Set(sales.map((sale) => sale.id));
  return data.sale_items.filter((item) => ids.has(item.sale_id));
}

export function salesSince(data, days) {
  const start = startOfLocalDay(-(days - 1));
  return data.sales.filter((sale) => sale.status === 'completada' && new Date(sale.created_at) >= start);
}

export function registerExpected(register) {
  const cashSales = Number(register.sales_total || 0) - Number(register.credit_sales_total || 0);
  return Number((Number(register.opening_cash || 0) + cashSales + Number(register.credit_payments_total || 0) - Number(register.returns_total || 0) - Number(register.withdrawals_total || 0)).toFixed(2));
}

export function currentRegister(data) {
  return data.register_sessions.find((session) => session.status === 'abierta') || null;
}

export function dashboardPayload(data) {
  const todaysSales = data.sales.filter((sale) => sale.status === 'completada' && isToday(sale.created_at));
  const todaysItems = saleItemsFor(data, todaysSales);
  const total = Number(todaysSales.reduce((sum, sale) => sum + sale.total, 0).toFixed(2));
  const profit = Number(todaysItems.reduce((sum, item) => {
    if (item.profit !== undefined) return sum + Number(item.profit || 0);
    return sum + (Number(item.net_subtotal ?? item.subtotal ?? 0) - Number(item.cost_total || 0));
  }, 0).toFixed(2));
  const inventoryCost = Number(todaysItems.reduce((sum, item) => {
    if (item.cost_total !== undefined) return sum + Number(item.cost_total || 0);
    const product = data.products.find((p) => p.id === item.product_id);
    return sum + (Number(product?.purchase_price || 0) * Number(item.quantity || 0));
  }, 0).toFixed(2));
  const topMap = new Map();
  for (const item of todaysItems) {
    const current = topMap.get(item.product_id) || { name: item.name, quantity: 0, total: 0 };
    current.quantity += item.quantity;
    current.total += item.subtotal;
    topMap.set(item.product_id, current);
  }
  const register = currentRegister(data);
  const last7Sales = salesSince(data, 7);
  const last30Sales = salesSince(data, 30);
  const allItems = saleItemsFor(data, data.sales.filter((sale) => sale.status === 'completada'));
  const dayLabels = ['Dom', 'Lun', 'Mar', 'Mie', 'Jue', 'Vie', 'Sab'];
  const dailySales = Array.from({ length: 7 }, (_v, index) => {
    const date = startOfLocalDay(index - 6);
    const rows = data.sales.filter((sale) => sale.status === 'completada' && sameDate(new Date(sale.created_at), date));
    return {
      label: dayLabels[date.getDay()],
      date: date.toISOString().slice(0, 10),
      total: Number(rows.reduce((sum, sale) => sum + sale.total, 0).toFixed(2)),
      count: rows.length
    };
  });
  const heatmap = dayLabels.map((day) => ({ day, hours: Array.from({ length: 12 }, (_v, i) => ({ hour: i + 8, count: 0, total: 0 })) }));
  for (const sale of last30Sales) {
    const date = new Date(sale.created_at);
    const hour = date.getHours();
    if (hour < 8 || hour > 19) continue;
    const cell = heatmap[date.getDay()].hours[hour - 8];
    cell.count += 1;
    cell.total = Number((cell.total + sale.total).toFixed(2));
  }
  const servicesTotal = Number(todaysItems.reduce((sum, item) => {
    const product = data.products.find((p) => p.id === item.product_id);
    return sum + (product?.item_type === 'servicio' ? item.subtotal : 0);
  }, 0).toFixed(2));
  const productsTotal = Number((total - servicesTotal).toFixed(2));
  const soldProductIds = new Set(allItems.map((item) => item.product_id));
  const latestSaleByProduct = new Map();
  for (const item of allItems) {
    const sale = data.sales.find((row) => row.id === item.sale_id);
    if (!sale) continue;
    const current = latestSaleByProduct.get(item.product_id);
    if (!current || new Date(sale.created_at) > new Date(current)) latestSaleByProduct.set(item.product_id, sale.created_at);
  }
  const slowMoving = data.products
    .filter((product) => product.active && product.tracks_inventory)
    .map((product) => ({ ...product, last_sale_at: latestSaleByProduct.get(product.id) || null }))
    .filter((product) => !soldProductIds.has(product.id))
    .sort((a, b) => Number(b.stock_current || 0) - Number(a.stock_current || 0))
    .slice(0, 8)
    .map((product) => ({ id: product.id, name: product.name, internal_code: product.internal_code, stock_current: product.stock_current, unit_measure: product.unit_measure, last_sale_at: product.last_sale_at }));
  const weekTotal = Number(last7Sales.reduce((sum, sale) => sum + sale.total, 0).toFixed(2));
  const monthTotal = Number(last30Sales.reduce((sum, sale) => sum + sale.total, 0).toFixed(2));
  const averageByProduct = new Map();
  for (const item of saleItemsFor(data, last30Sales)) {
    const current = averageByProduct.get(item.product_id) || { quantity: 0 };
    current.quantity += Number(item.quantity || 0);
    averageByProduct.set(item.product_id, current);
  }
  const reorder = data.products
    .filter((product) => product.active && product.tracks_inventory && Number(product.stock_current) <= Number(product.reorder_point || product.stock_min || 0))
    .slice(0, 5)
    .map((product) => ({
      name: product.name,
      stock_current: product.stock_current,
      reorder_point: product.reorder_point,
      average_daily: Number(((averageByProduct.get(product.id)?.quantity || 0) / 30).toFixed(2))
    }));
  const pendingOrders = data.purchase_orders
    .filter((order) => ['borrador', 'pendiente', 'parcial'].includes(order.status))
    .slice()
    .sort((a, b) => b.id - a.id)
    .slice(0, 5);
  const latestCountByProduct = new Map();
  for (const item of data.physical_count_items || []) {
    const current = latestCountByProduct.get(item.product_id);
    if (!current || item.id > current.id) latestCountByProduct.set(item.product_id, item);
  }
  const countDifferences = [...latestCountByProduct.values()]
    .filter((item) => Number(item.difference || 0) !== 0)
    .slice(0, 5)
    .map((item) => {
      const product = data.products.find((p) => p.id === item.product_id) || {};
      return { name: product.name || 'Producto', system_quantity: item.system_quantity, physical_quantity: item.physical_quantity, difference: item.difference };
    });
  const actionCards = [
    {
      title: 'Reponer',
      tone: 'danger',
      count: reorder.length,
      text: reorder.length ? `${reorder.length} productos estan en punto de reorden.` : 'Sin productos urgentes por reponer.',
      items: reorder.map((item) => `${item.name}: stock ${item.stock_current}, reorden ${item.reorder_point}, prom. ${item.average_daily}/dia`)
    },
    {
      title: 'Compra pendiente',
      tone: 'info',
      count: pendingOrders.length,
      text: pendingOrders.length ? `${pendingOrders.length} ordenes pendientes o parciales.` : 'Sin compras pendientes de recibir.',
      items: pendingOrders.map((order) => `${order.order_number} - ${supplierName(data, order.supplier_id) || 'Proveedor'} - ${order.status}`)
    },
    {
      title: 'Revisar inventario',
      tone: 'warn',
      count: countDifferences.length,
      text: countDifferences.length ? `${countDifferences.length} productos con diferencia en ultimo conteo.` : 'Sin diferencias recientes de conteo.',
      items: countDifferences.map((item) => `${item.name}: sistema ${item.system_quantity}, fisico ${item.physical_quantity}, dif. ${item.difference}`)
    },
    {
      title: 'Caja',
      tone: register ? 'info' : 'warn',
      count: register ? 1 : 0,
      text: register ? `Caja abierta. Esperado ${registerExpected(register)}` : 'Caja cerrada.',
      items: register ? [`Ventas ${register.sales_total}`, `Apertura ${register.opening_cash}`] : ['Abre caja antes de vender.']
    }
  ];
  return {
    sales: { count: todaysSales.length, total },
    week: { count: last7Sales.length, total: weekTotal },
    month: { count: last30Sales.length, total: monthTotal },
    profit,
    cashFlow: { income: total, estimatedCosts: inventoryCost, balance: profit },
    ticketAverage: todaysSales.length ? Number((total / todaysSales.length).toFixed(2)) : 0,
    openRegister: register,
    receivables: receivablesPayload(data),
    cashExpected: register ? registerExpected(register) : 0,
    dailySales,
    heatmap,
    serviceBreakdown: { services: servicesTotal, products: productsTotal },
    lowStock: data.products
      .filter((product) => product.active && product.tracks_inventory && product.stock_current <= product.stock_min)
      .sort((a, b) => a.stock_current - b.stock_current || a.name.localeCompare(b.name))
      .slice(0, 10)
      .map((product) => ({ id: product.id, name: product.name, internal_code: product.internal_code, stock_current: product.stock_current, stock_min: product.stock_min, unit_measure: product.unit_measure })),
    topProducts: [...topMap.values()].sort((a, b) => b.quantity - a.quantity).slice(0, 6),
    slowMoving,
    actionCards,
    pendingOrders,
    countDifferences,
    recentSales: data.sales.slice().sort((a, b) => b.id - a.id).slice(0, 8),
    materialsUsage: materialsUsagePayload(data, 30),
    expiringLots: expiringLotsPayload(data, 30).slice(0, 8),
    notifications: data.notifications.slice().sort((a, b) => b.id - a.id).slice(0, 8),
    recentMovements: data.inventory_movements.slice().sort((a, b) => b.id - a.id).slice(0, 8).map((movement) => {
      const product = data.products.find((p) => p.id === movement.product_id) || {};
      return { ...movement, product_name: product.name, internal_code: product.internal_code };
    })
  };
}

export function materialsUsagePayload(data, days = 30) {
  const since = Date.now() - days * 86400000;
  const used = new Map();
  for (const movement of data.inventory_movements) {
    if (movement.type !== 'consumo' || Date.parse(movement.created_at) < since) continue;
    used.set(movement.product_id, (used.get(movement.product_id) || 0) + Number(movement.quantity || 0));
  }
  return [...used.entries()]
    .map(([productId, quantity]) => {
      const product = data.products.find((p) => p.id === productId);
      if (!product) return null;
      const perDay = quantity / days;
      return {
        product_id: productId,
        name: product.name,
        unit: product.unit_measure,
        used: Number(quantity.toFixed(3)),
        per_day: Number(perDay.toFixed(2)),
        stock_current: product.stock_current,
        days_left: perDay > 0 ? Math.floor(Number(product.stock_current) / perDay) : null
      };
    })
    .filter(Boolean)
    .sort((a, b) => b.used - a.used)
    .slice(0, 8);
}

export function expiringLotsPayload(data, days = 30) {
  const limit = new Date();
  limit.setDate(limit.getDate() + days);
  const today = startOfLocalDay(0);
  return data.stock_lots
    .filter((lot) => lot.active !== false && lot.expires_at && Number(lot.quantity_available || 0) > 0)
    .filter((lot) => new Date(lot.expires_at) <= limit)
    .sort((a, b) => new Date(a.expires_at) - new Date(b.expires_at))
    .map((lot) => {
      const product = data.products.find((p) => p.id === lot.product_id) || {};
      const expires = new Date(lot.expires_at);
      return {
        ...lot,
        product_name: product.name || 'Producto',
        internal_code: product.internal_code || '',
        unit_measure: product.unit_measure || 'pieza',
        supplier_name: supplierName(data, lot.supplier_id),
        days_left: Math.ceil((expires - today) / 86400000),
        expired: expires < today
      };
    });
}
