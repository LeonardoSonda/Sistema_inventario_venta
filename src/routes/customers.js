import { saveData } from '../store.js';
import { requireAuth, requirePermission, sendError } from '../middleware.js';
import { canApprove } from '../authorize.js';
import { currentRegister, logActivity, registerExpected, MAX_MONEY } from '../domain.js';
import { applyPayment, balanceOf, cleanName, cleanPhone, createCustomer, customerView } from '../credit.js';

const parseLimit = (value) => {
  if (value === null || value === '' || value === undefined) return null;
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0 || number > MAX_MONEY) throw new Error('Limite de credito invalido');
  return Number(number.toFixed(2));
};

export default function register(app) {
  const pos = [requireAuth, requirePermission('pos')];

  app.get('/api/customers', ...pos, (req, res) => {
    const q = String(req.query.q || '').trim().toLowerCase();
    let rows = req.data.customers.filter((c) => c.active).map((c) => customerView(req.data, c));
    if (q) rows = rows.filter((c) => c.name.toLowerCase().includes(q) || c.phone.includes(q));
    if (req.query.debt === '1') rows = rows.filter((c) => c.balance > 0);
    rows.sort((a, b) => b.balance - a.balance || a.name.localeCompare(b.name));
    res.json(rows.slice(0, 300));
  });

  app.post('/api/customers', ...pos, (req, res) => {
    try {
      const limit = canApprove(req.user) ? parseLimit(req.body.credit_limit) : null;
      const customer = createCustomer(req.data, { name: req.body.name, phone: req.body.phone, notes: req.body.notes, creditLimit: limit }, req.user.username);
      logActivity(req.data, req.user.username, 'cliente_creado', `Registro al cliente ${customer.name}`, { customer_id: customer.id });
      saveData(req.data);
      res.status(201).json(customerView(req.data, customer));
    } catch (error) {
      sendError(res, error);
    }
  });

  app.get('/api/customers/:id', ...pos, (req, res) => {
    const customer = req.data.customers.find((c) => c.id === Number(req.params.id));
    if (!customer) return res.status(404).json({ error: 'Cliente no encontrado' });
    const movements = req.data.credit_movements
      .filter((m) => m.customer_id === customer.id)
      .sort((a, b) => b.id - a.id)
      .slice(0, 100)
      .map((m) => ({ ...m, sale_number: m.sale_id ? req.data.sales.find((s) => s.id === m.sale_id)?.sale_number || null : null }));
    res.json({ customer: customerView(req.data, customer), movements });
  });

  app.patch('/api/customers/:id', ...pos, (req, res) => {
    const customer = req.data.customers.find((c) => c.id === Number(req.params.id));
    if (!customer) return res.status(404).json({ error: 'Cliente no encontrado' });
    try {
      if (req.body.name !== undefined) customer.name = cleanName(req.body.name);
      if (req.body.phone !== undefined) customer.phone = cleanPhone(req.body.phone);
      if (req.body.notes !== undefined) customer.notes = String(req.body.notes || '').trim().slice(0, 300);
      if ((req.body.credit_limit !== undefined || req.body.active !== undefined) && !canApprove(req.user)) {
        return res.status(403).json({ error: 'Solo el dueno cambia el limite de credito o desactiva clientes' });
      }
      if (req.body.credit_limit !== undefined) customer.credit_limit = parseLimit(req.body.credit_limit);
      if (req.body.active !== undefined) {
        if (req.body.active === false && balanceOf(req.data, customer.id) > 0) return res.status(400).json({ error: 'El cliente aun tiene saldo pendiente' });
        customer.active = req.body.active === true;
      }
      logActivity(req.data, req.user.username, 'cliente_editado', `Edito al cliente ${customer.name}`, { customer_id: customer.id });
      saveData(req.data);
      res.json(customerView(req.data, customer));
    } catch (error) {
      sendError(res, error);
    }
  });

  app.post('/api/customers/:id/payments', ...pos, (req, res) => {
    const data = req.data;
    const customer = data.customers.find((c) => c.id === Number(req.params.id) && c.active);
    if (!customer) return res.status(404).json({ error: 'Cliente no encontrado' });
    const registerOpen = currentRegister(data);
    if (!registerOpen) return res.status(400).json({ error: 'Abre la caja para recibir abonos: el dinero entra a la caja' });
    try {
      const amount = Number(req.body.amount);
      if (!Number.isFinite(amount) || amount > MAX_MONEY) throw new Error('Monto invalido');
      const movement = applyPayment(data, customer, amount, { registerId: registerOpen.id, user: req.user.username, note: req.body.note });
      registerOpen.credit_payments_total = Number((Number(registerOpen.credit_payments_total || 0) + movement.amount).toFixed(2));
      registerOpen.expected_cash = registerExpected(registerOpen);
      logActivity(data, req.user.username, 'abono_fiado', `Abono de ${movement.amount} de ${customer.name}`, { customer_id: customer.id });
      saveData(data);
      res.status(201).json({ movement, customer: customerView(data, customer) });
    } catch (error) {
      sendError(res, error);
    }
  });

  app.post('/api/customers/:id/forgive', requireAuth, requirePermission('inventory'), (req, res) => {
    const data = req.data;
    const customer = data.customers.find((c) => c.id === Number(req.params.id));
    if (!customer) return res.status(404).json({ error: 'Cliente no encontrado' });
    const reason = String(req.body.reason || '').trim();
    if (reason.length < 3) return res.status(400).json({ error: 'Escribe el motivo de la condonacion' });
    try {
      const movement = applyPayment(data, customer, Number(req.body.amount), { source: 'condonacion', method: null, user: req.user.username, note: reason });
      logActivity(data, req.user.username, 'fiado_condonado', `Condono ${movement.amount} a ${customer.name}: ${reason}`, { customer_id: customer.id });
      saveData(data);
      res.status(201).json({ movement, customer: customerView(data, customer) });
    } catch (error) {
      sendError(res, error);
    }
  });
}
