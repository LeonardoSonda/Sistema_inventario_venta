import { $ } from './util.js';
import { PENDING_KEY, api, state, toast } from './core.js';
import { loadProducts } from './inventory.js';
import { cartTotals, cartUnitPrice } from './pos.js';
import { bootstrap, updateRegisterUi } from './session.js';

export function savePendingOperations() {
  localStorage.setItem(PENDING_KEY, JSON.stringify(state.pendingOperations));
  updateSyncStatus();
}

export function updateSyncStatus() {
  const count = state.pendingOperations.length;
  const label = $('#sync-status');
  if (label) label.textContent = `Pendientes: ${count}`;
  const button = $('#sync-button');
  if (button) button.classList.toggle('has-pending', count > 0);
}

export function queueOperation(kind, payload) {
  const operation = {
    client_id: `${Date.now()}-${crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(16).slice(2)}`,
    kind,
    payload,
    created_at: new Date().toISOString()
  };
  state.pendingOperations.push(operation);
  savePendingOperations();
  return operation;
}

export function buildLocalSaleResponse(operation) {
  const totals = cartTotals();
  return {
    sale: {
      sale_number: `PEND-${operation.client_id.slice(-8)}`,
      user: state.user.username,
      subtotal: totals.subtotal,
      discount: totals.discount,
      promotion_name: totals.promotion?.name || null,
      total: totals.total,
      amount_received: Number($('#cash-input').value || 0),
      change_due: Number((Number($('#cash-input').value || 0) - totals.total).toFixed(2)),
      created_at: operation.created_at
    },
    items: state.cart.map((item) => ({ name: item.product.name, quantity: item.quantity, unit: item.unit, unit_price: cartUnitPrice(item), subtotal: Number((item.quantity * cartUnitPrice(item)).toFixed(2)) }))
  };
}

export async function syncPendingOperations() {
  if (!state.pendingOperations.length) return toast('No hay movimientos pendientes.');
  try {
    const response = await api('/api/sync/offline', {
      method: 'POST',
      body: JSON.stringify({ operations: state.pendingOperations })
    });
    const failed = response.results.filter((result) => !result.ok);
    const failedIds = new Set(failed.map((result) => result.client_id));
    state.pendingOperations = state.pendingOperations.filter((operation) => failedIds.has(operation.client_id));
    savePendingOperations();
    await loadProducts();
    const data = await api('/api/bootstrap');
    state.register = data.register;
    updateRegisterUi();
    toast(failed.length ? `${failed.length} pendientes no se pudieron subir.` : 'Pendientes sincronizados.');
  } catch (error) {
    toast(error.message);
  }
}

export function bindOfflineEvents() {
  $('#sync-button').addEventListener('click', syncPendingOperations);
}
