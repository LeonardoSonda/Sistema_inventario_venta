import { html, setHtml, $, money } from './util.js';
import { api, state, toast, can, listRows } from './core.js';
import { loadProducts } from './inventory.js';

let substitutions = {};
let previewTimer = null;

const selectedFormula = () => state.formulas.find((f) => f.id === Number($('#production-formula').value));

async function refreshPreview() {
  const formula = selectedFormula();
  const quantity = Number($('#production-qty').value);
  $('#production-submit').disabled = true;
  if (!formula || !(quantity > 0)) { setHtml($('#production-lines'), ''); return; }
  $('#production-unit').textContent = `(${formula.unit})`;
  try {
    const plan = await api('/api/production/preview', { method: 'POST', body: JSON.stringify({ formula_id: formula.id, quantity, substitutions }) });
    setHtml($('#production-lines'), plan.lines.map((line) => {
      const source = formula.ingredients.find((i) => i.product_id === line.line_product_id);
      const options = source.alternatives.length
        ? html`<select data-substitute="${line.line_product_id}"><option value="${line.line_product_id}" ${line.product_id === line.line_product_id ? 'selected' : ''}>${source.name}</option>${source.alternatives_detail.map((alt) => html`<option value="${alt.id}" ${line.product_id === alt.id ? 'selected' : ''}>${alt.name}</option>`)}</select>`
        : html`<strong>${line.name}</strong>`;
      return html`<tr><td>${options}</td><td>${line.required} ${line.unit}</td><td>${line.stock} ${line.unit}</td><td>${line.enough ? html`<span class="tone-ok">Alcanza</span>` : html`<span class="tone-bad">Faltan ${line.missing}</span>`}</td></tr>`;
    }));
    if (plan.suggested_expiry && !$('#production-expiry').dataset.touched) $('#production-expiry').value = plan.suggested_expiry;
    $('#production-status').textContent = plan.can_produce ? `Se produciran ${quantity} ${plan.unit}. Se descuentan los ingredientes con la caducidad mas cercana primero.` : 'Falta materia prima para esta cantidad.';
    $('#production-submit').disabled = !plan.can_produce;
  } catch (error) {
    $('#production-status').textContent = error.message;
    setHtml($('#production-lines'), '');
  }
}

function formulaLine(line = {}) {
  const materials = state.products.filter((p) => p.active && p.tracks_inventory);
  return html`<div class="formula-line" data-formula-line>
    <div class="two-cols">
      <label>Ingrediente<select data-line-product>${materials.map((p) => html`<option value="${p.id}" ${line.product_id === p.id ? 'selected' : ''}>${p.name} (${p.unit_measure})</option>`)}</select></label>
      <label>Cantidad<input data-line-qty type="number" min="0.001" step="0.001" value="${line.quantity ?? ''}" required /></label>
    </div>
    <label>Alternativas a elegir al producir (opcional, Ctrl + clic para varias)<select data-line-alts multiple size="3">${materials.map((p) => html`<option value="${p.id}" ${(line.alternatives || []).includes(p.id) ? 'selected' : ''}>${p.name}</option>`)}</select></label>
    <button type="button" class="ghost-button mini" data-remove-line>Quitar ingrediente</button>
  </div>`;
}

function openFormulaEditor(formula = null) {
  const form = $('#formula-form');
  form.classList.remove('hidden');
  form.elements.id.value = formula?.id || '';
  form.elements.name.value = formula?.name || '';
  form.elements.base_quantity.value = formula?.base_quantity || 100;
  form.elements.notes.value = formula?.notes || '';
  setHtml($('#formula-product'), state.products.filter((p) => p.active && p.tracks_inventory).map((p) => html`<option value="${p.id}" ${formula?.product_id === p.id ? 'selected' : ''}>${p.name} (${p.unit_measure})</option>`));
  setHtml($('#formula-lines'), (formula?.ingredients || [{}]).map((line) => formulaLine(line)));
}

export async function loadProduction() {
  const [formulas, orders] = await Promise.all([api('/api/formulas'), api('/api/production/orders')]);
  state.formulas = formulas;
  const keep = $('#production-formula').value;
  setHtml($('#production-formula'), formulas.map((f) => html`<option value="${f.id}" ${String(f.id) === keep ? 'selected' : ''}>${f.name}</option>`));
  setHtml($('#production-orders'), listRows(orders.slice(0, 30), (o) => [
    html`${o.folio} · ${o.product_name}`,
    html`${o.actual_quantity} ${o.unit} · lote ${o.lot_number} · costo ${money(o.unit_cost)}/${o.unit}${o.expires_at ? ` · caduca ${o.expires_at}` : ''}`
  ]));
  setHtml($('#formulas-list'), listRows(formulas, (f) => [
    html`${f.name}`,
    html`base ${f.base_quantity} ${f.unit} · ${f.ingredients.length} ingredientes
      ${can('inventory') ? html`<button class="ghost-button mini" type="button" data-edit-formula="${f.id}">Editar</button><button class="ghost-button mini" type="button" data-delete-formula="${f.id}">Borrar</button>` : ''}`
  ]));
  substitutions = {};
  delete $('#production-expiry').dataset.touched;
  await refreshPreview();
}

export function bindProductionEvents() {
  const schedule = () => { clearTimeout(previewTimer); previewTimer = setTimeout(refreshPreview, 250); };
  $('#production-formula').addEventListener('change', () => { substitutions = {}; delete $('#production-expiry').dataset.touched; $('#production-expiry').value = ''; schedule(); });
  $('#production-qty').addEventListener('input', schedule);
  $('#production-expiry').addEventListener('input', () => { $('#production-expiry').dataset.touched = '1'; });
  $('#production-lines').addEventListener('change', (event) => {
    const select = event.target.closest('[data-substitute]');
    if (!select) return;
    substitutions[select.dataset.substitute] = Number(select.value);
    schedule();
  });
  $('#production-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const formula = selectedFormula();
    try {
      const order = await api('/api/production/orders', {
        method: 'POST',
        body: JSON.stringify({
          formula_id: formula.id,
          quantity: Number($('#production-qty').value),
          actual_quantity: $('#production-actual').value || undefined,
          substitutions,
          lot_number: $('#production-lot').value || undefined,
          expires_at: $('#production-expiry').value || undefined,
          notes: $('#production-notes').value
        })
      });
      for (const id of ['#production-lot', '#production-actual', '#production-notes']) $(id).value = '';
      await loadProducts();
      await loadProduction();
      toast(`${order.folio} registrada: ${order.actual_quantity} ${order.unit} de ${order.product_name}, lote ${order.lot_number}, costo ${money(order.unit_cost)} por ${order.unit}.`);
    } catch (error) {
      toast(error.message);
    }
  });

  $('#new-formula').addEventListener('click', () => openFormulaEditor());
  $('#cancel-formula').addEventListener('click', () => $('#formula-form').classList.add('hidden'));
  $('#add-formula-line').addEventListener('click', () => $('#formula-lines').insertAdjacentHTML('beforeend', formulaLine({}).toString()));
  $('#formula-lines').addEventListener('click', (event) => {
    const button = event.target.closest('[data-remove-line]');
    if (button) button.closest('[data-formula-line]').remove();
  });
  $('#formulas-list').addEventListener('click', async (event) => {
    const edit = event.target.closest('[data-edit-formula]');
    const del = event.target.closest('[data-delete-formula]');
    if (edit) openFormulaEditor(state.formulas.find((f) => f.id === Number(edit.dataset.editFormula)));
    if (del && window.confirm('¿Borrar esta formula? Las ordenes anteriores se conservan.')) {
      try { await api(`/api/formulas/${del.dataset.deleteFormula}`, { method: 'DELETE' }); await loadProduction(); toast('Formula borrada.'); } catch (error) { toast(error.message); }
    }
  });
  $('#formula-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.target;
    const ingredients = [...document.querySelectorAll('[data-formula-line]')].map((row) => ({
      product_id: Number(row.querySelector('[data-line-product]').value),
      quantity: Number(row.querySelector('[data-line-qty]').value),
      alternatives: [...row.querySelector('[data-line-alts]').selectedOptions].map((o) => Number(o.value))
    }));
    const body = { name: form.elements.name.value, product_id: Number(form.elements.product_id.value), base_quantity: Number(form.elements.base_quantity.value), notes: form.elements.notes.value, ingredients };
    try {
      const id = form.elements.id.value;
      await api(id ? `/api/formulas/${id}` : '/api/formulas', { method: id ? 'PATCH' : 'POST', body: JSON.stringify(body) });
      form.classList.add('hidden');
      await loadProduction();
      toast('Formula guardada.');
    } catch (error) {
      toast(error.message);
    }
  });
}
