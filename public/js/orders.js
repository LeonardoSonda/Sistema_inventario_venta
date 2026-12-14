import { html, setHtml, $, money } from './util.js';
import { api, state, toast, listRows } from './core.js';
import { loadProducts } from './inventory.js';

const factorOf = (product, unit) => (unit === product.unit_measure ? 1 : Number(product.unit_options?.find((o) => o.unit === unit)?.factor || 1));
const priceOf = (product, unit) => Number((Number(product.sale_price) * factorOf(product, unit)).toFixed(2));
const lineTotal = (line) => Number((line.quantity * priceOf(line.product, line.unit)).toFixed(2));

const customerByName = () => {
  const name = $('#order-customer').value.trim().toLowerCase();
  return (state.customers || []).find((c) => c.name.toLowerCase() === name) || null;
};

function renderLines() {
  const total = state.orderLines.reduce((sum, line) => sum + lineTotal(line), 0);
  $('#order-total').textContent = money(total);
  setHtml($('#order-lines'), state.orderLines.length ? state.orderLines.map((line, index) => html`
    <div class="list-row"><strong>${line.quantity} ${line.unit} · ${line.product.name}</strong>
      <span>${money(lineTotal(line))} <button type="button" class="ghost-button mini" data-remove-order-line="${index}">Quitar</button></span></div>`) : html`<div class="empty-state">Agrega los productos de la venta.</div>`);
}

function renderUnits() {
  const product = state.products.find((p) => p.id === Number($('#order-product').value));
  const units = product ? [product.unit_measure, ...(product.unit_options || []).filter((o) => o.unit !== product.unit_measure).map((o) => o.unit)] : [];
  setHtml($('#order-unit'), units.map((unit) => html`<option value="${unit}">${unit}</option>`));
}

function updateCustomerInfo() {
  const customer = customerByName();
  const name = $('#order-customer').value.trim();
  $('#order-customer-info').textContent = customer
    ? `${customer.name}${customer.balance > 0 ? ` debe ${money(customer.balance)}` : ' sin saldo pendiente'}. Limite de credito: ${money(customer.credit_limit_effective)}.`
    : name ? 'Cliente nuevo: se registra al guardar la venta.' : '';
}

export async function loadOrders() {
  const [customers, orders] = await Promise.all([api('/api/customers'), api('/api/orders')]);
  state.customers = customers;
  setHtml($('#order-customers'), customers.map((c) => html`<option value="${c.name}"></option>`));
  const sellable = state.products.filter((p) => p.active && p.tracks_inventory && p.sale_price > 0);
  setHtml($('#order-product'), sellable.map((p) => html`<option value="${p.id}">${p.name} (${p.stock_current} ${p.unit_measure})</option>`));
  renderUnits();
  renderLines();
  setHtml($('#orders-list'), listRows(orders, (sale) => [
    html`${sale.sale_number} · ${sale.customer_name || 'Mostrador'}${sale.credit_amount > 0 ? ' · a credito' : ''}`,
    html`${money(sale.total)} · ${new Date(sale.created_at).toLocaleDateString('es-MX')}
      <button class="ghost-button mini" type="button" data-print-order="${sale.id}">Imprimir</button>`
  ]));
  state.recentOrders = orders;
}

export function bindOrdersEvents() {
  $('#order-product').addEventListener('change', renderUnits);
  $('#order-customer').addEventListener('input', updateCustomerInfo);
  $('#order-terms').addEventListener('change', () => {
    const credit = $('#order-terms').value === 'credito';
    $('#order-days-row').classList.toggle('hidden', !credit);
    $('#order-advance-row').classList.toggle('hidden', !credit);
  });
  $('#order-add').addEventListener('click', () => {
    const product = state.products.find((p) => p.id === Number($('#order-product').value));
    const quantity = Number($('#order-qty').value);
    if (!product || !(quantity > 0)) return toast('Elige un producto y una cantidad mayor a cero.');
    state.orderLines.push({ product, quantity, unit: $('#order-unit').value || product.unit_measure });
    renderLines();
  });
  $('#order-lines').addEventListener('click', (event) => {
    const button = event.target.closest('[data-remove-order-line]');
    if (!button) return;
    state.orderLines.splice(Number(button.dataset.removeOrderLine), 1);
    renderLines();
  });
  $('#order-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!state.orderLines.length) return toast('Agrega al menos un producto.');
    const credit = $('#order-terms').value === 'credito';
    const customer = customerByName();
    const body = {
      terms: $('#order-terms').value,
      credit_days: credit ? Number($('#order-days').value) : undefined,
      advance: credit ? Number($('#order-advance').value || 0) : undefined,
      items: state.orderLines.map((line) => ({ product_id: line.product.id, quantity: line.quantity, unit: line.unit })),
      ...(customer ? { customer_id: customer.id } : { new_customer: { name: $('#order-customer').value.trim() } }),
      ...($('#order-sup-user').value ? { supervisor_username: $('#order-sup-user').value, supervisor_password: $('#order-sup-pass').value } : {})
    };
    try {
      const result = await api('/api/orders', { method: 'POST', body: JSON.stringify(body) });
      window.printSaleTicket(result, { businessName: state.settings.business_name, subtitle: 'REMISION / NOTA DE VENTA', money });
      state.orderLines = [];
      for (const id of ['#order-customer', '#order-sup-user', '#order-sup-pass']) $(id).value = '';
      $('#order-supervisor').classList.add('hidden');
      await loadProducts();
      await loadOrders();
      toast(`Venta ${result.sale.sale_number} registrada.`);
    } catch (error) {
      if (error.code === 'SUPERVISOR_REQUIRED') $('#order-supervisor').classList.remove('hidden');
      toast(error.message);
    }
  });
  $('#orders-list').addEventListener('click', (event) => {
    const button = event.target.closest('[data-print-order]');
    if (!button) return;
    const sale = state.recentOrders.find((s) => s.id === Number(button.dataset.printOrder));
    if (sale) window.printSaleTicket({ sale, items: sale.items }, { businessName: state.settings.business_name, subtitle: 'REMISION / NOTA DE VENTA', money });
  });
}
