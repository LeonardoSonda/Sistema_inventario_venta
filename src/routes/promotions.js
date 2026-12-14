import { promotionView } from '../domain.js';
import { nextId, saveData } from '../store.js';
import { requireAuth, requirePermission, requireModule } from '../middleware.js';
import { now } from '../security.js';

export default function register(app) {
  app.get('/api/promotions', requireAuth, requireModule('pos'), requirePermission('inventory'), (req, res) => {
    res.json(req.data.promotions.slice().sort((a, b) => b.id - a.id).map(promotionView));
  });

  app.post('/api/promotions', requireAuth, requireModule('pos'), requirePermission('inventory'), (req, res) => {
    const data = req.data;
    const name = String(req.body.name || '').trim();
    const percent = Number(req.body.percent || 0);
    const minTotal = Number(req.body.min_total || 0);
    if (!name) return res.status(400).json({ error: 'El nombre de la promocion es obligatorio' });
    if (!Number.isFinite(percent) || percent <= 0 || percent > 90) return res.status(400).json({ error: 'El descuento debe estar entre 1% y 90%' });
    if (!Number.isFinite(minTotal) || minTotal < 0) return res.status(400).json({ error: 'El minimo de compra no puede ser negativo' });
    const timestamp = now();
    const promotion = {
      id: nextId(data, 'promotions'),
      name,
      description: String(req.body.description || '').trim(),
      type: 'ticket_percent',
      percent,
      min_total: minTotal,
      active: req.body.active !== false,
      starts_at: req.body.starts_at || null,
      ends_at: req.body.ends_at || null,
      created_at: timestamp,
      updated_at: timestamp
    };
    data.promotions.push(promotion);
    saveData(data);
    res.status(201).json(promotionView(promotion));
  });

  app.patch('/api/promotions/:id', requireAuth, requireModule('pos'), requirePermission('inventory'), (req, res) => {
    const data = req.data;
    const promotion = data.promotions.find((item) => item.id === Number(req.params.id));
    if (!promotion) return res.status(404).json({ error: 'Promocion no encontrada' });
    if (req.body.name !== undefined) promotion.name = String(req.body.name || '').trim();
    if (!promotion.name) return res.status(400).json({ error: 'El nombre de la promocion es obligatorio' });
    if (req.body.percent !== undefined) promotion.percent = Number(req.body.percent || 0);
    if (!Number.isFinite(promotion.percent) || promotion.percent <= 0 || promotion.percent > 90) return res.status(400).json({ error: 'El descuento debe estar entre 1% y 90%' });
    if (req.body.min_total !== undefined) promotion.min_total = Number(req.body.min_total || 0);
    if (!Number.isFinite(promotion.min_total) || promotion.min_total < 0) return res.status(400).json({ error: 'El minimo de compra no puede ser negativo' });
    promotion.description = String(req.body.description ?? promotion.description ?? '').trim();
    promotion.active = req.body.active !== false;
    promotion.starts_at = req.body.starts_at || null;
    promotion.ends_at = req.body.ends_at || null;
    promotion.updated_at = now();
    saveData(data);
    res.json(promotionView(promotion));
  });
}
