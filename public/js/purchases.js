import { html, setHtml, $, money } from './util.js';
import { renderIcons } from './icons.js';
import { api, can, listRows, state, toast } from './core.js';
import { loadMovements, loadProducts } from './inventory.js';

export function renderPurchaseUnitSelect() {
  const product = state.products.find((row) => row.id === Number($('#purchase-product-select')?.value));
  const select = $('#purchase-unit-select');
  if (!select || !product) return;
  setHtml(select, (product.unit_options || [{ unit: product.unit_measure || 'pieza', factor: 1 }])
    .map((option) => html`<option value="${option.unit}">${option.label || option.unit}</option>`)
    .join(''));
}

export function renderPurchaseItems() {
  const list = $('#purchase-items-list');
  if (!list) return;
  setHtml(list, state.purchaseItems.length ? state.purchaseItems.map((item, index) => html`
    <div class="list-row">
      <strong>${item.name}</strong>
      <span>${item.quantity} ${item.unit} · ${money(item.unit_cost)} <button class="ghost-button mini" type="button" data-remove-purchase-item="${index}">Quitar</button></span>
    </div>
  `).join('') : '<div class="empty-state">Agrega productos a la orden.</div>');
}

export function renderSupplierSelects() {
  const options = html`<option value="">Sin proveedor</option>${state.suppliers.map((supplier) => html`<option value="${supplier.id}">${supplier.name}</option>`)}`;
  ['supplier-select', 'purchase-supplier-select'].forEach((id) => {
    const el = $(`#${id}`);
    if (el) setHtml(el, options);
  });
}

export async function loadPurchases() {
  if (!can('inventory')) return;
  state.suppliers = await api('/api/suppliers');
  renderSupplierSelects();
  setHtml($('#suppliers-list'), listRows(state.suppliers, (x) => [x.name, `${x.contact || 'Sin contacto'} · ${x.phone || 'Sin telefono'} · ${x.payment_terms || 'Contado'}`]));
  const orders = await api('/api/purchase-orders');
  setHtml($('#purchase-orders-list'), listRows(orders, (order) => [
    `${order.order_number} · ${order.status} · ${order.supplier_name || 'Proveedor'}`,
    html`${order.items.map((item) => `${item.internal_code}: pedido ${item.quantity_ordered} ${item.unit || ''}, recibido ${item.quantity_received}, pendiente ${item.difference}`).join(' | ')}${['pendiente', 'parcial'].includes(order.status) ? html` <button class="ghost-button mini" data-receive-order="${order.id}">Recibir pendiente</button>` : ''}`
  ]));
  const lots = await api('/api/lots');
  setHtml($('#lots-list'), listRows(lots.filter((lot) => Number(lot.quantity_available || 0) > 0).slice(0, 30), (lot) => [
    `${lot.product_name} · ${lot.lot_number}`,
    `${lot.quantity_available} ${lot.unit_measure} · costo ${money(lot.unit_cost)} · caduca ${lot.expires_at || 'sin caducidad'}`
  ]));
}

export function renderReceivePanel(order) {
  const pending = order.items.filter((item) => Number(item.difference || 0) > 0);
  setHtml($('#receive-order-panel'), html`
    <form id="receive-form">
      <input type="hidden" name="order_id" value="${order.id}" />
      <strong>${order.order_number} · ${order.supplier_name || 'Proveedor'}</strong>
      ${pending.map((item) => html`
        <div class="receive-line">
          <div><strong>${item.product_name}</strong><span>Pendiente: ${item.difference} ${item.unit || ''}</span></div>
          <input name="qty_${item.id}" type="number" min="0" max="${item.difference}" step="0.001" value="${item.difference}" />
          <input name="cost_${item.id}" type="number" min="0" step="0.01" value="${item.unit_cost || 0}" />
          <input name="lot_${item.id}" placeholder="Lote" />
          <input name="exp_${item.id}" type="date" />
        </div>
      `)}
      <label>Notas de recepcion<textarea name="notes" rows="2"></textarea></label>
      <button class="primary" type="submit"><i data-lucide="package-check"></i>Registrar recepcion</button>
    </form>
  `);
  $('#receive-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = new FormData(event.target);
    try {
      await api(`/api/purchase-orders/${order.id}/receive`, {
        method: 'POST',
        body: JSON.stringify({
          notes: form.get('notes'),
          items: pending.map((item) => ({
            item_id: item.id,
            quantity_received: Number(form.get(`qty_${item.id}`) || 0),
            unit_cost: Number(form.get(`cost_${item.id}`) || 0),
            lot_number: form.get(`lot_${item.id}`),
            expires_at: form.get(`exp_${item.id}`) || null
          }))
        })
      });
      setHtml($('#receive-order-panel'), '<div class="empty-state">Recepcion registrada.</div>');
      await loadProducts($('#product-search').value);
      await loadPurchases();
      await loadMovements();
      toast('Recepcion registrada.');
    } catch (error) {
      toast(error.message);
    }
  });
  renderIcons();
}

export function bindPurchasesEvents() {
  $('#supplier-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = new FormData(event.target);
    try {
      await api('/api/suppliers', {
        method: 'POST',
        body: JSON.stringify({
          name: form.get('name'),
          contact: form.get('contact'),
          phone: form.get('phone'),
          payment_terms: form.get('payment_terms'),
          notes: form.get('notes')
        })
      });
      event.target.reset();
      await loadPurchases();
      toast('Proveedor guardado.');
    } catch (error) {
      toast(error.message);
    }
  });
  $('#purchase-product-select').addEventListener('change', renderPurchaseUnitSelect);
  $('#add-purchase-item').addEventListener('click', () => {
    const form = new FormData($('#purchase-form'));
    const product = state.products.find((row) => row.id === Number(form.get('product_id')));
    if (!product) return toast('Selecciona un producto');
    const quantity = Number(form.get('quantity') || 0);
    const unitCost = Number(form.get('unit_cost') || 0);
    if (!Number.isFinite(quantity) || quantity <= 0) return toast('Cantidad invalida');
    state.purchaseItems.push({
      product_id: product.id,
      name: product.name,
      quantity,
      unit: form.get('unit') || product.unit_measure,
      unit_cost: unitCost || Number(product.purchase_price || 0)
    });
    $('#purchase-form').elements.quantity.value = '';
    $('#purchase-form').elements.unit_cost.value = '';
    renderPurchaseItems();
  });
  $('#purchase-items-list').addEventListener('click', (event) => {
    const button = event.target.closest('[data-remove-purchase-item]');
    if (!button) return;
    state.purchaseItems.splice(Number(button.dataset.removePurchaseItem), 1);
    renderPurchaseItems();
  });
  $('#purchase-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = new FormData(event.target);
    try {
      if (!state.purchaseItems.length) throw new Error('Agrega al menos una partida a la orden');
      await api('/api/purchase-orders', {
        method: 'POST',
        body: JSON.stringify({
          supplier_id: Number(form.get('supplier_id')),
          expected_at: form.get('expected_at') || null,
          notes: form.get('notes'),
          items: state.purchaseItems
        })
      });
      event.target.reset();
      state.purchaseItems = [];
      renderPurchaseItems();
      await loadPurchases();
      toast('Orden de compra creada.');
    } catch (error) {
      toast(error.message);
    }
  });
  $('#purchase-orders-list').addEventListener('click', async (event) => {
    const button = event.target.closest('[data-receive-order]');
    if (!button) return;
    try {
      const orders = await api('/api/purchase-orders');
      const order = orders.find((row) => row.id === Number(button.dataset.receiveOrder));
      renderReceivePanel(order);
    } catch (error) {
      toast(error.message);
    }
  });
}
