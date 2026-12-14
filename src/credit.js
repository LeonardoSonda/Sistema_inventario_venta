import { nextId } from './store.js';
import { now } from './security.js';

const round2 = (value) => Number(Number(value).toFixed(2));
export const todayIso = () => new Date().toISOString().slice(0, 10);

export const limitFor = (data, customer) => (customer.credit_limit === null || customer.credit_limit === undefined ? data.settings.default_credit_limit : Number(customer.credit_limit));

export function openDebts(data, customerId) {
  return data.credit_movements
    .filter((m) => m.customer_id === customerId && m.type === 'cargo' && m.amount - m.paid > 0.0049)
    .sort((a, b) => a.id - b.id);
}

export const balanceOf = (data, customerId) => round2(openDebts(data, customerId).reduce((sum, m) => sum + (m.amount - m.paid), 0));

export function customerView(data, customer) {
  const debts = openDebts(data, customer.id);
  const due = debts.map((d) => d.promised_date).filter(Boolean).sort()[0] || null;
  return {
    ...customer,
    balance: round2(debts.reduce((sum, m) => sum + (m.amount - m.paid), 0)),
    oldest_debt_at: debts[0]?.created_at || null,
    next_due: due,
    overdue: Boolean(due && due < todayIso()),
    open_debts: debts.length,
    credit_limit_effective: limitFor(data, customer)
  };
}

export function cleanName(value) {
  const name = String(value || '').replace(/\s+/g, ' ').trim();
  if (name.length < 2 || name.length > 80) throw new Error('El nombre del cliente debe tener de 2 a 80 caracteres');
  return name;
}

export function cleanPhone(value) {
  const digits = String(value || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length < 8 || digits.length > 13) throw new Error('El telefono no es valido');
  return digits;
}

export function cleanDate(value) {
  if (!value) return null;
  const text = String(value).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text) || Number.isNaN(Date.parse(text))) throw new Error('Fecha de pago invalida');
  if (text < todayIso()) throw new Error('La fecha de pago no puede ser anterior a hoy');
  if (Date.parse(text) > Date.now() + 366 * 86400000) throw new Error('La fecha de pago esta demasiado lejos');
  return text;
}

export function createCustomer(data, { name, phone, notes, creditLimit = null }, username) {
  const clean = cleanName(name);
  if (data.customers.some((c) => c.active && c.name.toLowerCase() === clean.toLowerCase() && (!phone || c.phone === cleanPhone(phone)))) {
    throw new Error('Ya existe un cliente con ese nombre. Seleccionalo de la lista');
  }
  const customer = {
    id: nextId(data, 'customers'),
    name: clean,
    phone: cleanPhone(phone),
    notes: String(notes || '').trim().slice(0, 300),
    credit_limit: creditLimit,
    active: true,
    created_by: username,
    created_at: now()
  };
  data.customers.push(customer);
  return customer;
}

export function addCharge(data, customer, { amount, saleId = null, registerId = null, source = 'venta', promisedDate = null, user, note = '' }) {
  const movement = {
    id: nextId(data, 'credit_movements'),
    customer_id: customer.id,
    type: 'cargo',
    source,
    amount: round2(amount),
    paid: 0,
    sale_id: saleId,
    register_session_id: registerId,
    promised_date: promisedDate,
    method: null,
    note: String(note || '').slice(0, 200),
    user,
    created_at: now()
  };
  data.credit_movements.push(movement);
  return movement;
}

// IMPORTANTE: los abonos se aplican a la deuda MAS VIEJA primero; el saldo siempre es la suma de lo que falta por pagar de cada cargo.
export function applyPayment(data, customer, amount, { source = 'pago', registerId = null, user, note = '', method = 'efectivo' }) {
  const total = round2(amount);
  if (!(total > 0)) throw new Error('El abono debe ser mayor a cero');
  if (total > balanceOf(data, customer.id) + 0.0049) throw new Error('El abono es mayor al saldo pendiente');
  let remaining = total;
  for (const debt of openDebts(data, customer.id)) {
    if (remaining <= 0) break;
    const take = Math.min(remaining, round2(debt.amount - debt.paid));
    debt.paid = round2(debt.paid + take);
    remaining = round2(remaining - take);
  }
  const movement = {
    id: nextId(data, 'credit_movements'),
    customer_id: customer.id,
    type: 'abono',
    source,
    amount: total,
    paid: total,
    sale_id: null,
    register_session_id: registerId,
    promised_date: null,
    method,
    note: String(note || '').slice(0, 200),
    user,
    created_at: now()
  };
  data.credit_movements.push(movement);
  return movement;
}

export function receivablesPayload(data) {
  const customers = data.customers.filter((c) => c.active).map((c) => customerView(data, c)).filter((c) => c.balance > 0);
  return {
    total: round2(customers.reduce((sum, c) => sum + c.balance, 0)),
    customers: customers.length,
    overdue: customers.filter((c) => c.overdue).length,
    top: customers.sort((a, b) => b.balance - a.balance).slice(0, 5).map((c) => ({ id: c.id, name: c.name, balance: c.balance, overdue: c.overdue, next_due: c.next_due }))
  };
}
