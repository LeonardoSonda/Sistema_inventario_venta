import { setHtml, $, money } from './util.js';
import { api, can, listRows, state, toast } from './core.js';
import { updateRegisterUi } from './session.js';

export async function loadRegisterHistory() {
  if (!can('cash')) return;
  const rows = await api('/api/register/history');
  setHtml($('#register-history'), listRows(rows, (x) => [
    `${x.status} · ${new Date(x.opened_at).toLocaleString('es-MX')}`,
    `Ventas ${money(x.sales_total)} · Esperado ${money(x.expected_cash)} · Diferencia ${x.difference === null ? '-' : money(x.difference)}`
  ]));
}

export function bindCashEvents() {
  $('#open-register').addEventListener('click', async () => {
    try {
      state.register = await api('/api/register/open', {
        method: 'POST',
        body: JSON.stringify({ opening_cash: Number($('#opening-cash').value || 0) })
      });
      updateRegisterUi();
      await loadRegisterHistory();
      toast('Caja abierta.');
    } catch (error) {
      toast(error.message);
    }
  });
  $('#close-register').addEventListener('click', async () => {
    try {
      const closed = await api('/api/register/close', {
        method: 'POST',
        body: JSON.stringify({ closing_cash: Number($('#closing-cash').value || 0) })
      });
      state.register = null;
      updateRegisterUi();
      await loadRegisterHistory();
      toast(`Caja cerrada. Diferencia: ${money(closed.difference)}`);
    } catch (error) {
      toast(error.message);
    }
  });
}
