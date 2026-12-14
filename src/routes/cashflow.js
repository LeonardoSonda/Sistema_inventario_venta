import { saveData, nextId } from '../store.js';
import { now } from '../security.js';
import { requireAuth, requirePermission, sendError, requireModule } from '../middleware.js';
import { approver, canApprove } from '../authorize.js';
import { currentRegister, logActivity, registerExpected, MAX_MONEY } from '../domain.js';

const KINDS = { proveedor: 'Pago a proveedor', gasto: 'Gasto del negocio', otro: 'Otra salida' };

const summarize = (rows) => ({
  total: Number(rows.filter((r) => !r.voided).reduce((sum, r) => sum + r.amount, 0).toFixed(2)),
  by_kind: Object.keys(KINDS).map((kind) => ({
    kind,
    label: KINDS[kind],
    total: Number(rows.filter((r) => !r.voided && r.kind === kind).reduce((sum, r) => sum + r.amount, 0).toFixed(2))
  }))
});

export default function register(app) {
  app.get('/api/cash/withdrawals', requireAuth, requireModule('pos'), requirePermission('cash'), (req, res) => {
    const current = currentRegister(req.data);
    const sessionId = req.query.session === 'current' || !req.query.session ? current?.id : Number(req.query.session);
    const rows = req.data.cash_movements.filter((m) => m.register_session_id === sessionId).sort((a, b) => b.id - a.id);
    res.json({ rows, summary: summarize(rows), limit: req.data.settings.cash_withdraw_limit, expected_cash: current ? registerExpected(current) : 0 });
  });

  app.post('/api/cash/withdrawals', requireAuth, requireModule('pos'), requirePermission('cash'), (req, res) => {
    const data = req.data;
    const open = currentRegister(data);
    if (!open) return res.status(400).json({ error: 'Abre la caja antes de registrar una salida' });
    try {
      const kind = String(req.body.kind || 'proveedor');
      if (!KINDS[kind]) throw new Error('Tipo de salida no valido');
      const amount = Number(Number(req.body.amount).toFixed(2));
      if (!Number.isFinite(amount) || amount <= 0) throw new Error('El monto debe ser mayor a cero');
      if (amount > MAX_MONEY) throw new Error('El monto es demasiado alto');
      const expected = registerExpected(open);
      if (amount > expected + 0.0049) throw new Error(`No hay tanto efectivo en caja (esperado $${expected.toFixed(2)})`);

      let supplier = null;
      if (req.body.supplier_id) {
        supplier = data.suppliers.find((s) => s.id === Number(req.body.supplier_id) && s.active);
        if (!supplier) throw new Error('Proveedor no encontrado');
      }
      const supplierName = supplier?.name || String(req.body.supplier_name || '').trim().slice(0, 80);
      if (kind === 'proveedor' && !supplierName) throw new Error('Indica a que proveedor se le paga');
      const concept = String(req.body.concept || '').trim().slice(0, 200) || (kind === 'proveedor' ? 'Pago a proveedor' : '');
      if (concept.length < 3) throw new Error('Escribe el concepto de la salida');

      let authorizedBy = null;
      if (amount > data.settings.cash_withdraw_limit && !canApprove(req.user)) {
        const boss = approver(data, req);
        if (!boss) return res.status(403).json({ error: `Las salidas mayores a $${data.settings.cash_withdraw_limit} necesitan la autorizacion del dueno (usuario y contrasena)`, code: 'SUPERVISOR_REQUIRED' });
        authorizedBy = boss.username;
      }

      const movementId = nextId(data, 'cash_movements');
      const movement = {
        id: movementId,
        folio: `SC-${String(movementId).padStart(5, '0')}`,
        register_session_id: open.id,
        kind,
        amount,
        concept,
        supplier_id: supplier?.id || null,
        supplier_name: supplierName || null,
        reference: String(req.body.reference || '').trim().slice(0, 60),
        user: req.user.username,
        authorized_by: authorizedBy,
        voided: false,
        created_at: now()
      };
      data.cash_movements.push(movement);
      open.withdrawals_total = Number((Number(open.withdrawals_total || 0) + amount).toFixed(2));
      open.expected_cash = registerExpected(open);
      logActivity(data, req.user.username, 'salida_caja', `${KINDS[kind]} ${movement.folio} por ${amount}: ${concept}`, { movement_id: movement.id });
      saveData(data);
      res.status(201).json({ movement, expected_cash: open.expected_cash, business_name: data.settings.business_name });
    } catch (error) {
      sendError(res, error, error.status || 400);
    }
  });

  app.post('/api/cash/withdrawals/:id/void', requireAuth, requireModule('pos'), requirePermission('inventory'), (req, res) => {
    const data = req.data;
    const movement = data.cash_movements.find((m) => m.id === Number(req.params.id));
    if (!movement) return res.status(404).json({ error: 'Salida no encontrada' });
    if (movement.voided) return res.status(400).json({ error: 'Esa salida ya estaba cancelada' });
    const reason = String(req.body.reason || '').trim();
    if (reason.length < 3) return res.status(400).json({ error: 'Escribe el motivo de la cancelacion' });
    const session = data.register_sessions.find((r) => r.id === movement.register_session_id);
    if (!session || session.status !== 'abierta') return res.status(400).json({ error: 'Ese turno de caja ya se cerro; no se puede cancelar' });
    movement.voided = true;
    movement.void_reason = reason;
    movement.voided_by = req.user.username;
    session.withdrawals_total = Number((Number(session.withdrawals_total || 0) - movement.amount).toFixed(2));
    session.expected_cash = registerExpected(session);
    logActivity(data, req.user.username, 'salida_caja_cancelada', `Cancelo ${movement.folio}: ${reason}`, { movement_id: movement.id });
    saveData(data);
    res.json({ movement, expected_cash: session.expected_cash });
  });

  app.patch('/api/settings', requireAuth, requirePermission('inventory'), (req, res) => {
    try {
      for (const key of ['default_credit_limit', 'cash_withdraw_limit']) {
        if (req.body[key] === undefined) continue;
        const value = Number(req.body[key]);
        if (!Number.isFinite(value) || value < 0 || value > MAX_MONEY) throw new Error('Valor invalido');
        req.data.settings[key] = Number(value.toFixed(2));
      }
      logActivity(req.data, req.user.username, 'reglas_actualizadas', 'Cambio los limites de fiado o de salidas de caja', {});
      saveData(req.data);
      res.json({ default_credit_limit: req.data.settings.default_credit_limit, cash_withdraw_limit: req.data.settings.cash_withdraw_limit });
    } catch (error) {
      sendError(res, error);
    }
  });
}
