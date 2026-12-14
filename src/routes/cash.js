import { createSale, currentRegister, logActivity, registerExpected } from '../domain.js';
import { approver } from '../authorize.js';
import { nextId, saveData } from '../store.js';
import { requireAuth, requirePermission, sendError, requireModule } from '../middleware.js';
import { now } from '../security.js';

export default function register(app) {
  app.post('/api/register/open', requireAuth, requireModule('pos'), requirePermission('cash'), (req, res) => {
    const data = req.data;
    const open = currentRegister(data);
    if (open) return res.status(400).json({ error: 'Ya hay una caja abierta' });
    const openingCash = Number(req.body.opening_cash || 0);
    if (!Number.isFinite(openingCash) || openingCash < 0) return res.status(400).json({ error: 'El efectivo inicial no puede ser negativo' });
    const session = {
      id: nextId(data, 'register_sessions'),
      user: req.user.username,
      opened_at: now(),
      closed_at: null,
      opening_cash: openingCash,
      closing_cash: null,
      sales_total: 0,
      returns_total: 0,
      credit_sales_total: 0,
      credit_payments_total: 0,
      withdrawals_total: 0,
      expected_cash: openingCash,
      difference: null,
      status: 'abierta'
    };
    data.register_sessions.push(session);
    saveData(data);
    res.status(201).json(session);
  });

  app.post('/api/register/close', requireAuth, requireModule('pos'), requirePermission('cash'), (req, res) => {
    const data = req.data;
    const open = currentRegister(data);
    if (!open) return res.status(400).json({ error: 'No hay caja abierta' });
    const closingCash = Number(req.body.closing_cash || 0);
    if (!Number.isFinite(closingCash) || closingCash < 0) return res.status(400).json({ error: 'El efectivo final no puede ser negativo' });
    const expected = registerExpected(open);
    open.closed_at = now();
    open.closing_cash = closingCash;
    open.expected_cash = Number(expected.toFixed(2));
    open.difference = Number((closingCash - expected).toFixed(2));
    open.status = 'cerrada';
    saveData(data);
    res.json(open);
  });

  app.get('/api/register/history', requireAuth, requireModule('pos'), requirePermission('cash'), (req, res) => {
    res.json(req.data.register_sessions.slice().sort((a, b) => b.id - a.id).slice(0, 20));
  });

  app.post('/api/sales', requireAuth, requireModule('pos'), requirePermission('pos'), (req, res) => {
    const data = req.data;
    try {
      const canExceedCredit = req.body.credit === true && Boolean(approver(data, req));
      const result = createSale(data, req.body, req.user.username, { canExceedCredit });
      saveData(data);
      res.status(201).json(result);
    } catch (error) {
      if (error.code === 'CREDIT_LIMIT') return res.status(403).json({ error: error.message, code: 'SUPERVISOR_REQUIRED' });
      sendError(res, error, error.status || 400);
    }
  });
}
