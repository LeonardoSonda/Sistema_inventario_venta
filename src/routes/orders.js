import { saveData } from '../store.js';
import { requireAuth, requirePermission, requireModule, sendError } from '../middleware.js';
import { approver } from '../authorize.js';
import { createSale } from '../domain.js';

const addDays = (days) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);

export default function register(app) {
  const guard = [requireAuth, requireModule('orders'), requirePermission('pos')];

  app.post('/api/orders', ...guard, (req, res) => {
    const data = req.data;
    try {
      const credit = req.body.terms === 'credito';
      const days = Number(req.body.credit_days || 0);
      if (credit && (!Number.isInteger(days) || days < 1 || days > 365)) throw new Error('Los dias de credito deben ser de 1 a 365');
      const payload = {
        items: req.body.items,
        customer_id: req.body.customer_id,
        new_customer: req.body.new_customer,
        credit,
        amount_received: credit ? Number(req.body.advance || 0) : 0,
        promised_date: credit ? addDays(days) : undefined
      };
      const canExceedCredit = credit && Boolean(approver(data, req));
      const result = createSale(data, payload, req.user.username, { channel: 'remision', canExceedCredit });
      saveData(data);
      res.status(201).json(result);
    } catch (error) {
      if (error.code === 'CREDIT_LIMIT') return res.status(403).json({ error: error.message, code: 'SUPERVISOR_REQUIRED' });
      sendError(res, error, error.status || 400);
    }
  });

  app.get('/api/orders', ...guard, (req, res) => {
    const rows = req.data.sales.filter((s) => s.channel === 'remision').sort((a, b) => b.id - a.id).slice(0, 50).map((sale) => ({
      ...sale,
      items: req.data.sale_items.filter((item) => item.sale_id === sale.id)
    }));
    res.json(rows);
  });
}
