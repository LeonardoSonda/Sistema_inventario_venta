import { expiringLotsPayload, supplierName } from '../domain.js';
import { requireAuth, requirePermission } from '../middleware.js';

export default function register(app) {
  app.get('/api/activity', requireAuth, requirePermission('dashboard'), (req, res) => {
    res.json(req.data.activity_logs.slice().sort((a, b) => b.id - a.id).slice(0, 80));
  });

  app.get('/api/lots', requireAuth, requirePermission('inventory'), (req, res) => {
    const productId = Number(req.query.product_id || 0);
    const rows = req.data.stock_lots
      .filter((lot) => !productId || lot.product_id === productId)
      .slice()
      .sort((a, b) => new Date(a.expires_at || a.entered_at || a.created_at) - new Date(b.expires_at || b.entered_at || b.created_at))
      .map((lot) => {
        const product = req.data.products.find((p) => p.id === lot.product_id) || {};
        return {
          ...lot,
          product_name: product.name || 'Producto',
          internal_code: product.internal_code || '',
          unit_measure: product.unit_measure || 'pieza',
          supplier_name: supplierName(req.data, lot.supplier_id)
        };
      });
    res.json(rows);
  });

  app.get('/api/lots/expiring', requireAuth, requirePermission('dashboard'), (req, res) => {
    res.json(expiringLotsPayload(req.data, Number(req.query.days || 30)));
  });
}
