import { applyStockMovement, createSale, safeOperationDate } from '../domain.js';
import { OFFLINE_MAX_AGE_DAYS } from '../config.js';
import { nextId, saveData } from '../store.js';
import { requireAuth, requirePermission, requireModule } from '../middleware.js';
import { permissionsByRole } from '../config.js';
import { now } from '../security.js';

export default function register(app) {
  app.post('/api/sync/offline', requireAuth, requireModule('pos'), requirePermission('pos'), (req, res) => {
    const data = req.data;
    const operations = (Array.isArray(req.body.operations) ? req.body.operations : []).slice(0, 200);
    const results = [];
    for (const operation of operations) {
      const clientId = String(operation.client_id || '').trim().slice(0, 80);
      if (!clientId) {
        results.push({ ok: false, error: 'Operacion sin identificador local' });
        continue;
      }
      if (data.synced_operations.some((row) => row.client_id === clientId)) {
        results.push({ ok: true, client_id: clientId, skipped: true });
        continue;
      }
      try {
        if (operation.kind === 'sale') {
          const result = createSale(data, { ...operation.payload, offline_client_id: clientId }, req.user.username, {
            createdAt: safeOperationDate(operation.created_at, OFFLINE_MAX_AGE_DAYS).iso,
            saleNumber: `V-OFF-${clientId.slice(-8)}`,
            offline: true
          });
          results.push({ ok: true, client_id: clientId, sale_number: result.sale.sale_number });
        } else if (operation.kind === 'stock') {
          if (!permissionsByRole[req.user.role]?.includes('inventory')) throw new Error('Tu usuario no tiene permiso para sincronizar inventario');
          const product = data.products.find((p) => p.id === Number(operation.payload?.product_id) && p.active);
          if (!product) throw new Error('Producto no encontrado');
          applyStockMovement(data, product, { ...operation.payload, offline_client_id: clientId }, req.user.username, safeOperationDate(operation.created_at, OFFLINE_MAX_AGE_DAYS).iso);
          results.push({ ok: true, client_id: clientId });
        } else {
          throw new Error('Tipo de operacion no soportado');
        }
        data.synced_operations.push({ id: nextId(data, 'synced_operations'), client_id: clientId, kind: operation.kind, created_at: now() });
      } catch (error) {
        results.push({ ok: false, client_id: clientId, error: error.message });
      }
    }
    saveData(data);
    res.json({ results });
  });
}
