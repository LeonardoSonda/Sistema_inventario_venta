import { html, setHtml, $, money } from './util.js';
import { api, state, toast, can } from './core.js';
import { refreshBootstrapParts } from './session.js';

const waLink = (customer, business) => {
  const digits = String(customer.phone || '').replace(/\D/g, '');
  if (!digits) return null;
  const number = digits.length === 10 ? `52${digits}` : digits;
  const due = customer.next_due ? ` La fecha acordada es ${customer.next_due}.` : '';
  const message = `Hola ${customer.name}, te recordamos que tienes un saldo pendiente de ${money(customer.balance)} en ${business}.${due} ¡Gracias!`;
  return `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
};

export async function loadCustomers() {
  const params = new URLSearchParams();
  const q = $('#customer-search').value.trim();
  if (q) params.set('q', q);
  if ($('#customer-debt-only').checked) params.set('debt', '1');
  const rows = await api(`/api/customers?${params}`);
  state.customers = rows;
  const debtors = rows.filter((c) => c.balance > 0);
  $('#customers-total').textContent = money(debtors.reduce((sum, c) => sum + c.balance, 0));
  $('#customers-count').textContent = `${debtors.length} ${debtors.length === 1 ? 'cliente' : 'clientes'} con saldo`;
  $('#customers-overdue').textContent = debtors.filter((c) => c.overdue).length;
  setHtml($('#customers-table'), rows.length ? rows.map((c) => html`
    <tr>
      <td><strong>${c.name}</strong><span>${c.phone || 'Sin telefono'}</span></td>
      <td><strong class="${c.overdue ? 'tone-bad' : ''}">${money(c.balance)}</strong>${c.overdue ? html`<span class="tone-bad">Vencido</span>` : ''}</td>
      <td>${c.next_due || '-'}</td>
      <td class="row-actions"><button class="ghost-button mini" data-open-customer="${c.id}">Abrir</button></td>
    </tr>`) : '<tr><td colspan="4"><div class="empty-state">Sin clientes para mostrar.</div></td></tr>');
}

export async function openCustomer(id) {
  const { customer, movements } = await api(`/api/customers/${id}`);
  const link = waLink(customer, state.settings.business_name);
  const owner = can('inventory');
  const detail = $('#customer-detail');
  detail.classList.remove('hidden');
  setHtml(detail, html`
    <div class="panel-head"><h2>${customer.name}</h2><button class="ghost-button mini" data-close-customer type="button">Cerrar</button></div>
    <div class="list">
      <div class="list-row"><strong>Debe</strong><span><strong class="${customer.overdue ? 'tone-bad' : ''}">${money(customer.balance)}</strong></span></div>
      <div class="list-row"><strong>Telefono</strong><span>${customer.phone || 'Sin telefono'}</span></div>
      <div class="list-row"><strong>Limite de fiado</strong><span>${money(customer.credit_limit_effective)}${customer.credit_limit === null ? ' (general)' : ''}</span></div>
      <div class="list-row"><strong>Pago prometido</strong><span>${customer.next_due || '-'}</span></div>
    </div>
    ${customer.balance > 0 && link ? html`<a class="ghost-button wide" href="${link}" target="_blank" rel="noopener noreferrer">Recordar por WhatsApp</a>` : ''}
    ${customer.balance > 0 ? html`
      <form data-payment-form="${customer.id}">
        <h3>Recibir abono</h3>
        <div class="two-cols">
          <label>Monto<input name="amount" type="number" min="0.01" max="${customer.balance}" step="0.01" value="${customer.balance}" required /></label>
          <label>Nota<input name="note" maxlength="200" /></label>
        </div>
        <button class="primary" type="submit"><i data-lucide="badge-dollar-sign"></i>Registrar abono</button>
      </form>` : ''}
    ${owner ? html`
      <form data-limit-form="${customer.id}">
        <label>Limite de fiado de este cliente ($)<input name="credit_limit" type="number" min="0" step="1" value="${customer.credit_limit ?? ''}" placeholder="Usar el general" /></label>
        <button class="ghost-button" type="submit">Guardar limite</button>
      </form>
      ${customer.balance > 0 ? html`
      <form data-forgive-form="${customer.id}">
        <h3>Condonar deuda</h3>
        <div class="two-cols">
          <label>Monto<input name="amount" type="number" min="0.01" max="${customer.balance}" step="0.01" required /></label>
          <label>Motivo<input name="reason" maxlength="200" required /></label>
        </div>
        <button class="danger" type="submit">Condonar</button>
      </form>` : ''}` : ''}
    <h3>Historial</h3>
    <div class="list compact">
      ${movements.length ? movements.map((m) => html`<div class="list-row"><strong>${m.type === 'cargo' ? 'Fiado' : 'Abono'}${m.sale_number ? ` · ${m.sale_number}` : ''}${m.source === 'condonacion' ? ' (condonado)' : ''}${m.source === 'devolucion' ? ' (devolucion)' : ''}${m.source === 'saldo_inicial' ? ' (saldo inicial)' : ''}</strong><span>${m.type === 'cargo' ? '+' : '-'}${money(m.amount)} · ${new Date(m.created_at).toLocaleDateString('es-MX')}</span></div>`) : html`<div class="empty-state">Sin movimientos.</div>`}
    </div>`);
}

export function fillCreditRules() {
  const form = $('#credit-rules-form');
  if (form) form.elements.default_credit_limit.value = state.settings.default_credit_limit ?? 500;
}

export function bindCustomersEvents() {
  $('#credit-rules-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    try {
      const rules = await api('/api/settings', { method: 'PATCH', body: JSON.stringify({ default_credit_limit: Number(new FormData(event.target).get('default_credit_limit')) }) });
      state.settings = { ...state.settings, ...rules };
      toast('Limite general guardado.');
    } catch (error) {
      toast(error.message);
    }
  });
  let timer = null;
  $('#customer-search').addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => loadCustomers().catch((e) => toast(e.message)), 300); });
  $('#customer-debt-only').addEventListener('change', () => loadCustomers().catch((e) => toast(e.message)));
  $('#customers-table').addEventListener('click', (event) => {
    const button = event.target.closest('[data-open-customer]');
    if (button) openCustomer(button.dataset.openCustomer).catch((e) => toast(e.message));
  });
  $('#customer-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.target;
    const data = new FormData(form);
    try {
      const customer = await api('/api/customers', { method: 'POST', body: JSON.stringify({ name: data.get('name'), phone: data.get('phone'), credit_limit: data.get('credit_limit') || null }) });
      form.reset();
      $('#customer-debt-only').checked = false;
      await loadCustomers();
      await openCustomer(customer.id);
      toast('Cliente registrado.');
    } catch (error) {
      toast(error.message);
    }
  });
  $('#customer-detail').addEventListener('click', (event) => {
    if (event.target.closest('[data-close-customer]')) $('#customer-detail').classList.add('hidden');
  });
  $('#customer-detail').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.target;
    const data = new FormData(form);
    try {
      if (form.dataset.paymentForm) {
        const id = form.dataset.paymentForm;
        const result = await api(`/api/customers/${id}/payments`, { method: 'POST', body: JSON.stringify({ amount: Number(data.get('amount')), note: data.get('note') }) });
        window.printPaymentReceipt(result.movement, { businessName: state.settings.business_name, customerName: result.customer.name, balance: result.customer.balance, money });
        await refreshBootstrapParts();
        toast('Abono registrado.');
      } else if (form.dataset.limitForm) {
        await api(`/api/customers/${form.dataset.limitForm}`, { method: 'PATCH', body: JSON.stringify({ credit_limit: data.get('credit_limit') === '' ? null : Number(data.get('credit_limit')) }) });
        toast('Limite actualizado.');
      } else if (form.dataset.forgiveForm) {
        await api(`/api/customers/${form.dataset.forgiveForm}/forgive`, { method: 'POST', body: JSON.stringify({ amount: Number(data.get('amount')), reason: data.get('reason') }) });
        toast('Deuda condonada.');
      }
      await loadCustomers();
      await openCustomer(form.dataset.paymentForm || form.dataset.limitForm || form.dataset.forgiveForm);
    } catch (error) {
      toast(error.message);
    }
  });
}
