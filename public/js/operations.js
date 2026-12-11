import { html, setHtml, $, money } from './util.js';
import { api, can, listRows, toast } from './core.js';
import { loadMovements, loadProducts } from './inventory.js';
import { printTicket } from './pos.js';
import { refreshBootstrapParts } from './session.js';

export async function loadReturns() {
  if (!can('pos')) return;
  const sales = await api('/api/sales/recent');
  const options = [];
  setHtml($('#return-sales-list'), listRows(sales, (sale) => [
    `${sale.sale_number} · ${money(sale.total)}`,
    sale.items.map((item) => {
      options.push({ sale_id: sale.id, sale_number: sale.sale_number, item });
      return `${item.name} x ${item.quantity}`;
    }).join(' | ')
  ]));
  setHtml($('#return-item-select'), options.map(({ sale_id, sale_number, item }) => (
    html`<option value="${item.id}" data-sale-id="${sale_id}">${sale_number} · ${item.name} x ${item.quantity}</option>`
  )).join(''));
}

export async function loadCounts() {
  if (!can('inventory')) return;
  const counts = await api('/api/physical-counts');
  setHtml($('#counts-list'), listRows(counts, (count) => [
    `${count.count_number} · ${new Date(count.created_at).toLocaleString('es-MX')}`,
    `${count.items.length} productos contados · ${count.notes || 'Sin notas'}`
  ]));
}

export function bindOperationsEvents() {
  $('#return-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = new FormData(event.target);
    const option = $('#return-item-select').selectedOptions[0];
    try {
      await api('/api/returns', {
        method: 'POST',
        body: JSON.stringify({
          sale_id: Number(option?.dataset.saleId),
          sale_item_id: Number(form.get('sale_item_id')),
          quantity: Number(form.get('quantity')),
          destination: form.get('destination'),
          reason: form.get('reason'),
          supervisor_username: form.get('supervisor_username') || undefined,
          supervisor_password: form.get('supervisor_password') || undefined
        })
      });
      event.target.reset();
      await refreshBootstrapParts();
      await loadProducts($('#product-search').value);
      await loadReturns();
      toast('Devolucion registrada.');
    } catch (error) {
      toast(error.message);
    }
  });
  $('#count-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = new FormData(event.target);
    try {
      await api('/api/physical-counts', {
        method: 'POST',
        body: JSON.stringify({
          notes: form.get('notes'),
          items: [{ product_id: Number(form.get('product_id')), physical_quantity: Number(form.get('physical_quantity')) }]
        })
      });
      event.target.reset();
      await loadProducts($('#product-search').value);
      await loadCounts();
      await loadMovements();
      toast('Conteo aplicado.');
    } catch (error) {
      toast(error.message);
    }
  });
  $('#power-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = new FormData(event.target);
    try {
      const response = await api('/api/power/manual-operation', {
        method: 'POST',
        body: JSON.stringify({
          product_id: Number(form.get('product_id')),
          type: form.get('type'),
          quantity: Number(form.get('quantity')),
          amount_received: Number(form.get('amount_received') || 0),
          occurred_at: form.get('occurred_at') || null,
          reason: form.get('reason'),
          notes: form.get('notes')
        })
      });
      event.target.reset();
      if (response.sale) printTicket(response);
      await refreshBootstrapParts();
      await loadProducts($('#product-search').value);
      toast('Operacion de Modo luz subida.');
    } catch (error) {
      toast(error.message);
    }
  });
}
