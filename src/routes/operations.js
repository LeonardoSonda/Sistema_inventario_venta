import { applyStockMovement, createSale, currentRegister, logActivity, registerExpected, safeOperationDate } from '../domain.js';
import { approver } from '../authorize.js';
import { OFFLINE_MAX_AGE_DAYS } from '../config.js';
import { nextId, saveData } from '../store.js';
import { requireAuth, requirePermission, sendError, requireModule } from '../middleware.js';
import { permissionsByRole } from '../config.js';
import { now } from '../security.js';

export default function register(app) {
  app.get('/api/sales/recent', requireAuth, requirePermission('pos'), (req, res) => {
    const rows = req.data.sales.slice().sort((a, b) => b.id - a.id).slice(0, 30).map((sale) => ({
      ...sale,
      items: req.data.sale_items.filter((item) => item.sale_id === sale.id)
    }));
    res.json(rows);
  });

  app.post('/api/returns', requireAuth, requirePermission('pos'), (req, res) => {
    const data = req.data;
    const sale = data.sales.find((row) => row.id === Number(req.body.sale_id) && row.status === 'completada');
    if (!sale) return res.status(404).json({ error: 'Venta no encontrada' });
    const saleItem = data.sale_items.find((item) => item.id === Number(req.body.sale_item_id) && item.sale_id === sale.id);
    if (!saleItem) return res.status(404).json({ error: 'Producto de venta no encontrado' });
    const quantity = Number(req.body.quantity || 0);
    const alreadyReturned = data.return_items
      .filter((row) => row.sale_item_id === saleItem.id)
      .reduce((sum, row) => sum + Number(row.quantity || 0), 0);
    const available = Number((Number(saleItem.quantity) - alreadyReturned).toFixed(3));
    if (!Number.isFinite(quantity) || quantity <= 0 || quantity > available) {
      return res.status(400).json({ error: available <= 0 ? 'Este producto ya fue devuelto completo' : `Cantidad de devolucion invalida (maximo ${available})` });
    }
    // IMPORTANTE: el cajero solo devuelve con usuario y contrasena de quien administra inventario (control anti fraude).
    let supervisor = null;
    try {
      supervisor = approver(data, req);
    } catch (error) {
      return res.status(error.status || 400).json({ error: error.message });
    }
    if (!supervisor) return res.status(403).json({ error: 'La devolucion necesita la autorizacion del dueno (usuario y contrasena)', code: 'SUPERVISOR_REQUIRED' });
    if (supervisor.id === req.user.id) supervisor = null;
    const destination = req.body.destination === 'merma' ? 'merma' : 'inventario';
    const refund = Number((Number(saleItem.net_subtotal ?? saleItem.subtotal) / Number(saleItem.quantity) * quantity).toFixed(2));
    const timestamp = now();
    const row = {
      id: nextId(data, 'returns'),
      return_number: `DEV-${Date.now()}`,
      sale_id: sale.id,
      sale_number: sale.sale_number,
      user: req.user.username,
      reason: String(req.body.reason || 'Devolucion').trim().slice(0, 200),
    authorized_by: supervisor?.username || null,
      destination,
      refund_amount: refund,
      created_at: timestamp
    };
    data.returns.push(row);
    data.return_items.push({
      id: nextId(data, 'return_items'),
      return_id: row.id,
      sale_item_id: saleItem.id,
      product_id: saleItem.product_id,
      name: saleItem.name,
      quantity,
      refund_amount: refund
    });
    const product = data.products.find((p) => p.id === saleItem.product_id);
    if (product?.tracks_inventory && destination === 'inventario') {
      applyStockMovement(data, product, {
        type: 'devolucion',
        quantity: Number((quantity * Number(saleItem.unit_factor || 1)).toFixed(3)),
        unit_cost: Number(saleItem.unit_cost || 0) || undefined,
        reason: `${row.return_number}: ${row.reason}`,
        notes: 'Regresa a inventario'
      }, req.user.username, timestamp);
    }
    const register = currentRegister(data);
    let cashRefund = refund;
    const debt = data.credit_movements.find((m) => m.type === 'cargo' && m.sale_id === sale.id);
    if (debt && debt.amount - debt.paid > 0.0049) {
      const relief = Math.min(refund, Number((debt.amount - debt.paid).toFixed(2)));
      const customer = data.customers.find((c) => c.id === debt.customer_id);
      debt.paid = Number((debt.paid + relief).toFixed(2));
      data.credit_movements.push({
        id: nextId(data, 'credit_movements'), customer_id: debt.customer_id, type: 'abono', source: 'devolucion', amount: relief, paid: relief,
        sale_id: sale.id, register_session_id: register?.id || null, promised_date: null, method: null, note: `Devolucion ${row.return_number}`, user: req.user.username, created_at: timestamp
      });
      cashRefund = Number((refund - relief).toFixed(2));
      row.credit_relief = relief;
      if (customer) logActivity(data, req.user.username, 'fiado_ajustado', `Devolucion reduce el fiado de ${customer.name} en ${relief}`, { customer_id: customer.id });
    }
    if (register) {
      register.returns_total = Number((Number(register.returns_total || 0) + cashRefund).toFixed(2));
      register.expected_cash = registerExpected(register);
    }
    logActivity(data, req.user.username, 'devolucion', `Registro ${row.return_number} por ${refund}`, { return_id: row.id, sale_id: sale.id });
    saveData(data);
    res.status(201).json(row);
  });

  app.post('/api/physical-counts', requireAuth, requirePermission('inventory'), (req, res) => {
    const data = req.data;
    const items = Array.isArray(req.body.items) ? req.body.items : [];
    if (!items.length) return res.status(400).json({ error: 'Agrega productos al conteo' });
    const timestamp = now();
    const count = {
      id: nextId(data, 'physical_counts'),
      count_number: `CF-${Date.now()}`,
      status: 'aplicado',
      notes: String(req.body.notes || '').trim(),
      user: req.user.username,
      created_at: timestamp
    };
    data.physical_counts.push(count);
    for (const row of items) {
      const product = data.products.find((p) => p.id === Number(row.product_id) && p.active && p.tracks_inventory);
      if (!product) return res.status(400).json({ error: 'Producto invalido en conteo' });
      const physical = Number(row.physical_quantity);
      if (!Number.isFinite(physical) || physical < 0) return res.status(400).json({ error: 'Cantidad fisica invalida' });
      const previous = Number(product.stock_current || 0);
      const difference = Number((physical - previous).toFixed(3));
      data.physical_count_items.push({
        id: nextId(data, 'physical_count_items'),
        count_id: count.id,
        product_id: product.id,
        system_quantity: previous,
        physical_quantity: physical,
        difference
      });
      if (difference !== 0) {
        applyStockMovement(data, product, {
          type: difference > 0 ? 'entrada' : 'salida',
          allow_missing_expiry: true,
          quantity: Math.abs(difference),
          reason: 'Diferencia de conteo fisico',
          notes: count.notes
        }, req.user.username, timestamp);
      }
    }
    logActivity(data, req.user.username, 'conteo_fisico', `Aplico conteo ${count.count_number}`, { count_id: count.id });
    saveData(data);
    res.status(201).json(count);
  });

  app.get('/api/physical-counts', requireAuth, requirePermission('inventory'), (req, res) => {
    res.json(req.data.physical_counts.slice().sort((a, b) => b.id - a.id).slice(0, 20).map((count) => ({
      ...count,
      items: req.data.physical_count_items.filter((item) => item.count_id === count.id)
    })));
  });

  app.post('/api/power/manual-operation', requireAuth, requireModule('pos'), requirePermission('power'), (req, res) => {
    const data = req.data;
    const product = data.products.find((p) => p.id === Number(req.body.product_id) && p.active);
    if (!product) return res.status(404).json({ error: 'Producto no encontrado' });
    const type = String(req.body.type || '');
    const quantity = Number(req.body.quantity || 0);
    if (!Number.isFinite(quantity) || quantity <= 0) return res.status(400).json({ error: 'Cantidad invalida' });
    const { iso: timestamp, adjusted } = safeOperationDate(req.body.occurred_at, OFFLINE_MAX_AGE_DAYS);
    if (adjusted) return res.status(400).json({ error: `La fecha no puede ser futura ni mayor a ${OFFLINE_MAX_AGE_DAYS} dias` });
    try {
      if (type === 'venta') {
        const amountReceived = Number(req.body.amount_received || (Number(product.sale_price) * quantity));
        const result = createSale(data, {
          amount_received: amountReceived,
          items: [{ product_id: product.id, quantity }]
        }, req.user.username, {
          createdAt: timestamp,
          saleNumber: `V-LUZ-${Date.now()}`
        });
        logActivity(data, req.user.username, 'modo_luz_venta', `Capturo venta de libreta ${result.sale.sale_number}`, { sale_id: result.sale.id });
        saveData(data);
        return res.status(201).json(result);
      }
      if (!permissionsByRole[req.user.role]?.includes('inventory')) return res.status(403).json({ error: 'Solo dueno/admin puede capturar entradas, salidas o mermas en Modo luz' });
      const movement = applyStockMovement(data, product, {
        type: ['entrada', 'salida', 'merma', 'consumo'].includes(type) ? type : 'salida',
        quantity,
        reason: `Modo luz: ${String(req.body.reason || 'Operacion capturada despues').trim()}`,
        notes: String(req.body.notes || '').trim()
      }, req.user.username, timestamp);
      logActivity(data, req.user.username, 'modo_luz_movimiento', `Capturo movimiento de libreta: ${movement.type} ${product.name}`, { movement_id: movement.id });
      saveData(data);
      res.status(201).json(movement);
    } catch (error) {
      sendError(res, error);
    }
  });
}
