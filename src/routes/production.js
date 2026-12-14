import { saveData, nextId } from '../store.js';
import { now } from '../security.js';
import { requireAuth, requirePermission, requireModule, sendError } from '../middleware.js';
import { logActivity } from '../domain.js';
import { cleanFormula, formulaView, planProduction, runProduction } from '../production.js';

export default function register(app) {
  const view = [requireAuth, requireModule('production'), requirePermission('production')];
  const edit = [requireAuth, requireModule('production'), requirePermission('inventory')];

  app.get('/api/formulas', ...view, (req, res) => {
    res.json(req.data.formulas.filter((f) => f.active).sort((a, b) => a.name.localeCompare(b.name)).map((f) => formulaView(req.data, f)));
  });

  app.post('/api/formulas', ...edit, (req, res) => {
    try {
      const clean = cleanFormula(req.data, req.body);
      const timestamp = now();
      const formula = { id: nextId(req.data, 'formulas'), ...clean, active: true, created_by: req.user.username, created_at: timestamp, updated_at: timestamp };
      req.data.formulas.push(formula);
      logActivity(req.data, req.user.username, 'formula_creada', `Creo la formula ${formula.name}`, { formula_id: formula.id });
      saveData(req.data);
      res.status(201).json(formulaView(req.data, formula));
    } catch (error) {
      sendError(res, error);
    }
  });

  app.patch('/api/formulas/:id', ...edit, (req, res) => {
    const formula = req.data.formulas.find((f) => f.id === Number(req.params.id) && f.active);
    if (!formula) return res.status(404).json({ error: 'Formula no encontrada' });
    try {
      Object.assign(formula, cleanFormula(req.data, req.body, formula.id), { updated_at: now() });
      logActivity(req.data, req.user.username, 'formula_editada', `Edito la formula ${formula.name}`, { formula_id: formula.id });
      saveData(req.data);
      res.json(formulaView(req.data, formula));
    } catch (error) {
      sendError(res, error);
    }
  });

  app.delete('/api/formulas/:id', ...edit, (req, res) => {
    const formula = req.data.formulas.find((f) => f.id === Number(req.params.id) && f.active);
    if (!formula) return res.status(404).json({ error: 'Formula no encontrada' });
    formula.active = false;
    logActivity(req.data, req.user.username, 'formula_eliminada', `Elimino la formula ${formula.name}`, { formula_id: formula.id });
    saveData(req.data);
    res.status(204).end();
  });

  app.post('/api/production/preview', ...view, (req, res) => {
    const formula = req.data.formulas.find((f) => f.id === Number(req.body.formula_id) && f.active);
    if (!formula) return res.status(404).json({ error: 'Formula no encontrada' });
    try {
      const plan = planProduction(req.data, formula, req.body.quantity, req.body.substitutions || {});
      const output = req.data.products.find((p) => p.id === formula.product_id);
      const suggested = output?.shelf_life_days ? new Date(Date.now() + output.shelf_life_days * 86400000).toISOString().slice(0, 10) : null;
      res.json({ ...plan, unit: output?.unit_measure || '', suggested_expiry: suggested, perishable: output?.perishable === true });
    } catch (error) {
      sendError(res, error);
    }
  });

  app.post('/api/production/orders', ...view, (req, res) => {
    try {
      const order = runProduction(req.data, req.body, req.user.username);
      saveData(req.data);
      res.status(201).json(order);
    } catch (error) {
      sendError(res, error);
    }
  });

  app.get('/api/production/orders', ...view, (req, res) => {
    res.json(req.data.production_orders.slice().sort((a, b) => b.id - a.id).slice(0, 100));
  });
}
