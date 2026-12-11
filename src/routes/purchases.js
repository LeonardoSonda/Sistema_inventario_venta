import { applyStockMovement, logActivity, supplierName, unitFactor } from '../domain.js';
import { nextId, saveData } from '../store.js';
import { requireAuth, requirePermission } from '../middleware.js';
import { now } from '../security.js';

export default function register(app) {
  app.get('/api/suppliers', requireAuth, requirePermission('inventory'), (req, res) => {
    res.json(req.data.suppliers.filter((supplier) => supplier.active !== false).sort((a, b) => a.name.localeCompare(b.name)));
  });

  app.post('/api/suppliers', requireAuth, requirePermission('inventory'), (req, res) => {
    const data = req.data;
    const name = String(req.body.name || '').trim();
    if (!name) return res.status(400).json({ error: 'El nombre del proveedor es obligatorio' });
    const timestamp = now();
    const supplier = {
      id: nextId(data, 'suppliers'),
      name,
      company: String(req.body.company || name).trim(),
      contact: String(req.body.contact || '').trim(),
      phone: String(req.body.phone || '').trim(),
      email: String(req.body.email || '').trim(),
      address: String(req.body.address || '').trim(),
      payment_terms: String(req.body.payment_terms || 'Contado').trim(),
      lead_time_days: Number(req.body.lead_time_days || 0),
      notes: String(req.body.notes || '').trim(),
      active: true,
      created_at: timestamp,
      updated_at: timestamp
    };
    data.suppliers.push(supplier);
    logActivity(data, req.user.username, 'proveedor', `Creo proveedor ${supplier.name}`, { supplier_id: supplier.id });
    saveData(data);
    res.status(201).json(supplier);
  });

  app.get('/api/purchase-orders', requireAuth, requirePermission('inventory'), (req, res) => {
    const rows = req.data.purchase_orders.slice().sort((a, b) => b.id - a.id).map((order) => ({
      ...order,
      supplier_name: supplierName(req.data, order.supplier_id),
      items: req.data.purchase_order_items.filter((item) => item.order_id === order.id).map((item) => {
        const product = req.data.products.find((p) => p.id === item.product_id) || {};
        return { ...item, product_name: product.name, internal_code: product.internal_code };
      })
    }));
    res.json(rows);
  });

  app.post('/api/purchase-orders', requireAuth, requirePermission('inventory'), (req, res) => {
    const data = req.data;
    const supplierId = Number(req.body.supplier_id || 0);
    if (!data.suppliers.some((supplier) => supplier.id === supplierId && supplier.active !== false)) return res.status(400).json({ error: 'Proveedor invalido' });
    const items = Array.isArray(req.body.items) ? req.body.items : [];
    if (!items.length) return res.status(400).json({ error: 'Agrega al menos un producto a la orden' });
    const seenProducts = new Set();
    const timestamp = now();
    const orderId = nextId(data, 'purchase_orders');
    const order = {
      id: orderId,
      order_number: `OC-${String(orderId).padStart(5, '0')}`,
      supplier_id: supplierId,
      status: 'pendiente',
      expected_at: req.body.expected_at || null,
      notes: String(req.body.notes || '').trim(),
      created_by: req.user.username,
      created_at: timestamp,
      updated_at: timestamp
    };
    data.purchase_orders.push(order);
    for (const row of items) {
      const product = data.products.find((p) => p.id === Number(row.product_id) && p.active && p.tracks_inventory);
      if (!product) return res.status(400).json({ error: 'Producto invalido en orden de compra' });
      if (seenProducts.has(product.id)) return res.status(400).json({ error: `El producto ${product.name} esta duplicado en la orden` });
      seenProducts.add(product.id);
      const quantity = Number(row.quantity || 0);
      const unit = row.unit || product.unit_measure;
      const factor = unitFactor(product, unit);
      const unitCost = Number(row.unit_cost ?? (Number(product.purchase_price ?? 0) * factor));
      if (!Number.isFinite(quantity) || quantity <= 0) return res.status(400).json({ error: 'Cantidad invalida en orden de compra' });
      if (!Number.isFinite(unitCost) || unitCost < 0) return res.status(400).json({ error: 'Costo invalido en orden de compra' });
      data.purchase_order_items.push({
        id: nextId(data, 'purchase_order_items'),
        order_id: order.id,
        product_id: product.id,
        quantity_ordered: quantity,
        unit,
        unit_factor: factor,
        quantity_received: 0,
        unit_cost: unitCost,
        difference: quantity,
        status: 'pendiente'
      });
    }
    logActivity(data, req.user.username, 'compra', `Creo orden ${order.order_number}`, { order_id: order.id });
    saveData(data);
    res.status(201).json(order);
  });

  app.post('/api/purchase-orders/:id/receive', requireAuth, requirePermission('inventory'), (req, res) => {
    const data = req.data;
    const order = data.purchase_orders.find((row) => row.id === Number(req.params.id));
    if (!order) return res.status(404).json({ error: 'Orden no encontrada' });
    if (order.status === 'recibida' || order.status === 'cancelada') return res.status(400).json({ error: 'Esta orden ya no se puede recibir' });
    const received = Array.isArray(req.body.items) ? req.body.items : [];
    const timestamp = now();
    const receipt = {
      id: nextId(data, 'purchase_receipts'),
      receipt_number: `REC-${Date.now()}`,
      order_id: order.id,
      supplier_id: order.supplier_id,
      user: req.user.username,
      notes: String(req.body.notes || '').trim(),
      created_at: timestamp
    };
    data.purchase_receipts.push(receipt);
    for (const row of received) {
      const item = data.purchase_order_items.find((entry) => entry.order_id === order.id && entry.id === Number(row.item_id));
      if (!item) continue;
      const product = data.products.find((p) => p.id === item.product_id && p.active);
      if (!product) continue;
      const qty = Number(row.quantity_received || 0);
      if (!Number.isFinite(qty) || qty < 0) return res.status(400).json({ error: 'Cantidad recibida invalida' });
      const remaining = Number(item.quantity_ordered) - Number(item.quantity_received || 0);
      if (qty > remaining) return res.status(400).json({ error: `No puedes recibir mas de lo pendiente en ${product.name}` });
      if (qty > 0) {
        const unitCost = Number(row.unit_cost ?? item.unit_cost ?? product.purchase_price);
        const baseQty = Number((qty * Number(item.unit_factor || 1)).toFixed(3));
        const baseUnitCost = Number((unitCost / Number(item.unit_factor || 1)).toFixed(4));
        if (!Number.isFinite(unitCost) || unitCost < 0 || !Number.isFinite(baseUnitCost) || baseUnitCost < 0) return res.status(400).json({ error: `Costo invalido en ${product.name}` });
        const lotNumber = String(row.lot_number || `${order.order_number}-${product.internal_code}-${Date.now().toString().slice(-5)}`).trim();
        applyStockMovement(data, product, {
          type: 'recepcion',
          quantity: baseQty,
          unit_cost: baseUnitCost,
          lot_number: lotNumber,
          supplier_id: order.supplier_id,
          purchase_order_id: order.id,
          receipt_id: receipt.id,
          expires_at: row.expires_at || null,
          reason: `Recepcion ${order.order_number}`,
          notes: String(row.notes || '').trim()
        }, req.user.username, timestamp);
        data.purchase_receipt_items.push({
          id: nextId(data, 'purchase_receipt_items'),
          receipt_id: receipt.id,
          order_item_id: item.id,
          product_id: product.id,
          quantity_received: qty,
          base_quantity_received: baseQty,
          unit: item.unit,
          unit_factor: item.unit_factor,
          unit_cost: unitCost,
          base_unit_cost: baseUnitCost,
          lot_number: lotNumber,
          expires_at: row.expires_at || null,
          notes: String(row.notes || '').trim()
        });
        item.unit_cost = unitCost;
        product.purchase_price = baseUnitCost;
        product.supplier_id = order.supplier_id;
      }
      item.quantity_received = Number((Number(item.quantity_received || 0) + qty).toFixed(3));
      item.difference = Number((Number(item.quantity_ordered) - Number(item.quantity_received)).toFixed(3));
      item.status = item.difference === 0 ? 'recibida' : 'parcial';
    }
    const orderItems = data.purchase_order_items.filter((item) => item.order_id === order.id);
    order.status = orderItems.every((item) => item.difference === 0) ? 'recibida' : 'parcial';
    order.updated_at = timestamp;
    logActivity(data, req.user.username, 'recepcion_compra', `Recibio mercancia de ${order.order_number}`, { order_id: order.id, receipt_id: receipt.id, status: order.status });
    saveData(data);
    res.json({ order, receipt });
  });
}
