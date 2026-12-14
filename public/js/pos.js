import { html, setHtml, $, money } from './util.js';
import { renderIcons } from './icons.js';
import { api, state, thumb, toast } from './core.js';
import { loadProducts } from './inventory.js';
import { buildLocalSaleResponse, queueOperation } from './offline.js';
import { bootstrap, updateRegisterUi } from './session.js';

export function addToCart(product, quantity = 1) {
  const existing = state.cart.find((item) => item.product.id === product.id);
  if (existing) existing.quantity += quantity;
  else state.cart.push({ product, quantity, unit: product.unit_measure || 'pieza' });
  renderCart();
}

export function cartUnitFactor(item) {
  const option = (item.product.unit_options || []).find((row) => row.unit === item.unit);
  return Number(option?.factor || 1);
}

export function cartUnitPrice(item) {
  return Number((Number(item.product.sale_price || 0) * cartUnitFactor(item)).toFixed(2));
}

export function currentPromotion(subtotal) {
  return state.promotions
    .filter((promotion) => promotion.active)
    .filter((promotion) => subtotal >= Number(promotion.min_total || 0))
    .sort((a, b) => Number(b.percent || 0) - Number(a.percent || 0))[0] || null;
}

export function cartTotals() {
  const subtotal = Number(state.cart.reduce((sum, item) => sum + item.quantity * cartUnitPrice(item), 0).toFixed(2));
  const promotion = currentPromotion(subtotal);
  const discount = promotion ? Number((subtotal * (Number(promotion.percent || 0) / 100)).toFixed(2)) : 0;
  return { subtotal, discount, total: Number(Math.max(0, subtotal - discount).toFixed(2)), promotion };
}

export function renderCart() {
  const container = $('#cart-items');
  if (!state.cart.length) {
    container.className = 'cart-items empty-state';
    container.textContent = 'No hay productos en el carrito.';
  } else {
    container.className = 'cart-items';
    setHtml(container, state.cart.map((item, index) => html`
      <div class="cart-line">
        <div><strong>${item.product.name}</strong><span>${item.product.internal_code} · ${money(cartUnitPrice(item))} por ${item.unit}</span></div>
        <input type="number" min="${item.product.allow_decimal ? '0.001' : '1'}" step="${item.product.allow_decimal ? '0.001' : '1'}" value="${item.quantity}" data-cart-qty="${index}" />
        <select data-cart-unit="${index}">
          ${(item.product.unit_options || [{ unit: item.product.unit_measure || 'pieza', factor: 1 }]).map((option) => html`<option value="${option.unit}" ${item.unit === option.unit ? 'selected' : ''}>${option.unit}</option>`)}
        </select>
        <strong>${money(item.quantity * cartUnitPrice(item))}</strong>
        <button title="Quitar" data-cart-remove="${index}"><i data-lucide="x"></i></button>
      </div>
    `).join(''));
  }
  const totals = cartTotals();
  $('#subtotal').textContent = money(totals.subtotal);
  $('#discount').textContent = `-${money(totals.discount)}`;
  $('#total').textContent = money(totals.total);
  const pieces = state.cart.length;
  $('#cart-fab').classList.toggle('hidden', pieces === 0);
  $('#cart-fab-count').textContent = `${pieces} ${pieces === 1 ? 'articulo' : 'articulos'}`;
  $('#cart-fab-total').textContent = money(totals.total);
  $('#promotion-message').textContent = totals.promotion ? `Promocion aplicada: ${totals.promotion.name}` : '';
  const received = Number($('#cash-input').value || 0);
  if (creditOn()) {
    $('#change-label').textContent = 'Quedara a fiado';
    $('#cash-label').textContent = 'Pago ahora (puede ser 0)';
    $('#change').textContent = money(Math.max(0, totals.total - received));
  } else {
    $('#change-label').textContent = 'Cambio';
    $('#cash-label').textContent = 'Efectivo recibido';
    $('#change').textContent = money(Math.max(0, received - totals.total));
  }
  renderIcons();
}

export async function lookupAndAdd() {
  const code = $('#scan-input').value.trim();
  if (!code) return;
  try {
    const product = await api(`/api/products/lookup/${encodeURIComponent(code)}`);
    addToCart(product);
    $('#lookup-message').textContent = '';
    $('#scan-input').value = '';
  } catch (error) {
    $('#lookup-message').textContent = error.message;
  }
  $('#scan-input').focus();
}

export function printTicket(saleResponse) {
  window.printSaleTicket(saleResponse, { businessName: state.settings.business_name, money });
}

export function renderQuickProducts() {
  const quick = state.products.slice(0, 12);
  setHtml($('#quick-products'), quick.map((product) => html`
    <button data-add-product="${product.id}">
      ${thumb(product)}
      <div><strong>${product.name}</strong>
      <span>${product.brand ? `${product.brand} · ` : ''}${product.internal_code} · ${money(product.sale_price)}</span></div>
    </button>
  `).join(''));
}

export function bindPosEvents() {
  $('#scan-button').addEventListener('click', lookupAndAdd);
  $('#scan-input').addEventListener('keydown', (event) => {
    if (event.key === 'Enter') lookupAndAdd();
  });
  $('#quick-products').addEventListener('click', (event) => {
    const button = event.target.closest('[data-add-product]');
    if (!button) return;
    const product = state.products.find((p) => p.id === Number(button.dataset.addProduct));
    addToCart(product);
  });
  $('#cart-items').addEventListener('input', (event) => {
    if (!event.target.matches('[data-cart-qty]')) return;
    const line = state.cart[Number(event.target.dataset.cartQty)];
    const typed = Number(event.target.value || 1);
    line.quantity = line.product.allow_decimal ? typed : Math.max(1, Math.round(typed));
    renderCart();
  });
  $('#cart-items').addEventListener('change', (event) => {
    if (!event.target.matches('[data-cart-unit]')) return;
    state.cart[Number(event.target.dataset.cartUnit)].unit = event.target.value;
    renderCart();
  });
  $('#cart-items').addEventListener('click', (event) => {
    const button = event.target.closest('[data-cart-remove]');
    if (!button) return;
    state.cart.splice(Number(button.dataset.cartRemove), 1);
    renderCart();
  });
  $('#cash-input').addEventListener('input', renderCart);
  $('#cart-fab').addEventListener('click', () => $('.cart-panel').scrollIntoView({ behavior: 'smooth', block: 'start' }));
  $('#clear-cart').addEventListener('click', () => {
    state.cart = [];
    renderCart();
  });
  $('#charge-button').addEventListener('click', async () => {
    try {
      const totals = cartTotals();
      const credit = creditOn();
      const paid = Number($('#cash-input').value || 0);
      if (credit) {
        if (!$('#credit-customer').value.trim()) throw new Error('Escribe el nombre del cliente que se lleva el fiado');
        if (paid >= totals.total) throw new Error('Si paga completo no es fiado: desmarca "Vender a fiado"');
      } else if (paid < totals.total) {
        throw new Error('El efectivo recibido es menor al total');
      }
      const response = await api('/api/sales', { method: 'POST', body: JSON.stringify(salePayload()) });
      state.cart = [];
      $('#cash-input').value = '';
      resetCreditBox();
      renderCart();
      const data = await api('/api/bootstrap');
      state.register = data.register;
      updateRegisterUi();
      await loadProducts();
      printTicket(response);
      toast(credit ? `Venta a fiado registrada. ${response.sale.customer_name} debe ${money(response.sale.customer_balance)}.` : 'Venta registrada.');
    } catch (error) {
      if (error.code === 'SUPERVISOR_REQUIRED') $('#credit-supervisor').classList.remove('hidden');
      if (error.offline && !creditOn() && state.cart.length && state.register?.status === 'abierta') {
        const operation = queueOperation('sale', salePayload());
        printTicket(buildLocalSaleResponse(operation));
        state.cart = [];
        $('#cash-input').value = '';
        renderCart();
        toast('Venta guardada en modo energia. Sincronizala cuando vuelva el servidor.');
        return;
      }
      toast(error.offline && creditOn() ? 'El fiado necesita conexion al servidor.' : error.message);
    }
  });
}

export const creditOn = () => $('#credit-toggle').checked;

export function matchedCustomer() {
  const name = $('#credit-customer').value.trim().toLowerCase();
  return (state.customers || []).find((c) => c.name.toLowerCase() === name) || null;
}

export function updateCreditInfo() {
  const customer = matchedCustomer();
  const name = $('#credit-customer').value.trim();
  $('#credit-phone').disabled = Boolean(customer);
  $('#credit-customer-info').textContent = customer
    ? `${customer.name} debe ${money(customer.balance)}. Limite de fiado: ${money(customer.credit_limit_effective)}.${customer.overdue ? ' Tiene un pago vencido.' : ''}`
    : name ? 'Cliente nuevo: se registrara al cobrar.' : 'Si es un cliente nuevo, solo escribe su nombre.';
}

export async function loadCreditCustomers() {
  state.customers = await api('/api/customers');
  setHtml($('#credit-customers'), state.customers.map((c) => html`<option value="${c.name}"></option>`));
}

export function resetCreditBox() {
  for (const id of ['#credit-customer', '#credit-phone', '#credit-due', '#credit-sup-user', '#credit-sup-pass']) $(id).value = '';
  $('#credit-supervisor').classList.add('hidden');
  $('#credit-phone').disabled = false;
  loadCreditCustomers().catch(() => {});
  updateCreditInfo();
}

export function salePayload() {
  const payload = {
    amount_received: Number($('#cash-input').value || 0),
    items: state.cart.map((item) => ({ product_id: item.product.id, quantity: item.quantity, unit: item.unit }))
  };
  if (!creditOn()) return payload;
  payload.credit = true;
  const customer = matchedCustomer();
  if (customer) payload.customer_id = customer.id;
  else payload.new_customer = { name: $('#credit-customer').value.trim(), phone: $('#credit-phone').value.trim() };
  if ($('#credit-due').value) payload.promised_date = $('#credit-due').value;
  if ($('#credit-sup-user').value) {
    payload.supervisor_username = $('#credit-sup-user').value;
    payload.supervisor_password = $('#credit-sup-pass').value;
  }
  return payload;
}

export function bindCreditEvents() {
  $('#credit-toggle').addEventListener('change', async () => {
    $('#credit-box').classList.toggle('hidden', !creditOn());
    if (creditOn()) await loadCreditCustomers().catch((error) => toast(error.message));
    updateCreditInfo();
    renderCart();
  });
  $('#credit-customer').addEventListener('input', updateCreditInfo);
}
