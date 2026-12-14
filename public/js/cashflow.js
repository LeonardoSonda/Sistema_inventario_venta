import { html, setHtml, $, money } from './util.js';
import { api, state, toast, can, listRows } from './core.js';
import { refreshBootstrapParts } from './session.js';

const KIND = { proveedor: 'Pago a proveedor', gasto: 'Gasto', otro: 'Otra salida' };

export async function loadWithdrawals() {
  if (state.settings.giro_modules?.pos === false) return;
  if (state.register?.status !== 'abierta') {
    $('#withdraw-summary').textContent = 'Abre la caja para registrar salidas.';
    setHtml($('#withdraw-list'), '');
    return;
  }
  const { rows, summary, limit } = await api('/api/cash/withdrawals');
  $('#withdraw-summary').textContent = `Salidas de este turno: ${money(summary.total)}. Sin autorizacion del dueno hasta ${money(limit)}.`;
  setHtml($('#withdraw-suppliers'), (state.suppliers || []).map((s) => html`<option value="${s.name}"></option>`));
  setHtml($('#withdraw-list'), listRows(rows, (row) => [
    html`${row.folio} · ${KIND[row.kind]}${row.supplier_name ? ` · ${row.supplier_name}` : ''}${row.voided ? ' (CANCELADA)' : ''}`,
    html`${money(row.amount)} · ${row.concept}
      <button class="ghost-button mini" type="button" data-print-voucher="${row.id}">Vale</button>
      ${can('inventory') && !row.voided ? html`<button class="ghost-button mini" type="button" data-void-withdrawal="${row.id}">Cancelar</button>` : ''}`
  ]));
  state.withdrawals = rows;
}

export function bindCashflowEvents() {
  const form = $('#withdraw-form');
  const toggleSupplier = () => $('#withdraw-supplier-row').classList.toggle('hidden', $('#withdraw-kind').value !== 'proveedor');
  $('#withdraw-kind').addEventListener('change', toggleSupplier);
  toggleSupplier();

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const data = new FormData(form);
    const supplier = (state.suppliers || []).find((s) => s.name.toLowerCase() === String(data.get('supplier_name') || '').trim().toLowerCase());
    try {
      const result = await api('/api/cash/withdrawals', {
        method: 'POST',
        body: JSON.stringify({
          kind: data.get('kind'),
          amount: Number(data.get('amount')),
          concept: data.get('concept'),
          reference: data.get('reference'),
          supplier_id: supplier?.id,
          supplier_name: supplier ? undefined : data.get('supplier_name'),
          supervisor_username: data.get('supervisor_username') || undefined,
          supervisor_password: data.get('supervisor_password') || undefined
        })
      });
      window.printCashVoucher(result.movement, { businessName: state.settings.business_name, money });
      form.reset();
      $('#withdraw-supervisor').classList.add('hidden');
      toggleSupplier();
      await refreshBootstrapParts();
      await loadWithdrawals();
      toast(`Salida ${result.movement.folio} registrada.`);
    } catch (error) {
      if (error.code === 'SUPERVISOR_REQUIRED') $('#withdraw-supervisor').classList.remove('hidden');
      toast(error.message);
    }
  });

  $('#withdraw-list').addEventListener('click', async (event) => {
    const print = event.target.closest('[data-print-voucher]');
    const cancel = event.target.closest('[data-void-withdrawal]');
    if (print) {
      const row = state.withdrawals.find((r) => r.id === Number(print.dataset.printVoucher));
      if (row) window.printCashVoucher(row, { businessName: state.settings.business_name, money });
    }
    if (cancel) {
      const reason = window.prompt('Motivo de la cancelacion:');
      if (!reason) return;
      try {
        await api(`/api/cash/withdrawals/${cancel.dataset.voidWithdrawal}/void`, { method: 'POST', body: JSON.stringify({ reason }) });
        await refreshBootstrapParts();
        await loadWithdrawals();
        toast('Salida cancelada.');
      } catch (error) {
        toast(error.message);
      }
    }
  });

  $('#rules-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const data = new FormData(event.target);
    try {
      const rules = await api('/api/settings', { method: 'PATCH', body: JSON.stringify({ cash_withdraw_limit: Number(data.get('cash_withdraw_limit')), default_credit_limit: Number(data.get('default_credit_limit')) }) });
      state.settings = { ...state.settings, ...rules };
      toast('Reglas guardadas.');
    } catch (error) {
      toast(error.message);
    }
  });
}

export function fillRulesForm() {
  const form = $('#rules-form');
  form.elements.cash_withdraw_limit.value = state.settings.cash_withdraw_limit ?? 500;
  form.elements.default_credit_limit.value = state.settings.default_credit_limit ?? 500;
}
