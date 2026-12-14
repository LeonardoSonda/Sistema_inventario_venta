import { html, setHtml, $, money } from './util.js';
import { renderIcons } from './icons.js';
import { applyPendingPhoto, setPhotoPreview } from './catalog.js';
import { api, can, downloadFile, listRows, state, stockTone, thumb, toast } from './core.js';
import { queueOperation } from './offline.js';
import { renderCart, renderQuickProducts } from './pos.js';
import { renderPurchaseUnitSelect } from './purchases.js';

export async function loadProducts(query = '') {
  state.products = await api(`/api/products?q=${encodeURIComponent(query)}`);
  renderProductsTable();
  renderQuickProducts();
  renderStockProductSelect();
  renderMaterials();
}

export function renderProductsTable() {
  const tbody = $('#products-table');
  if (!tbody) return;
  setHtml(tbody, state.products.map((product) => html`
    <tr>
      <td><strong>${product.internal_code}</strong><span>${product.barcode || 'Sin barras'}</span></td>
      <td>${thumb(product)}<strong>${product.name}</strong><span>${product.brand ? `${product.brand} · ` : ''}${product.category_name || 'Sin categoria'}${Object.values(product.attributes || {}).filter(Boolean).length ? ` · ${Object.values(product.attributes).filter(Boolean).join(' · ')}` : ''}</span><span>${product.perishable ? 'Caduca · ' : ''}${product.allow_decimal ? 'Granel · ' : ''}${(product.materials_detail || []).length ? `Gasta: ${product.materials_detail.map((m) => `${m.quantity} ${m.name}`).join(', ')}` : ''}</span></td>
      <td><span class="badge ${product.item_type === 'servicio' ? 'service' : ''}">${product.item_type}</span></td>
      <td>${money(product.sale_price)}<span>Margen ${product.margin}%</span></td>
      <td>${product.tracks_inventory ? html`<strong class="${stockTone(product)}">${product.stock_current} ${product.unit_measure}</strong>` : 'No aplica'}<span>Min ${product.stock_min} · Max ${product.stock_max}</span></td>
      <td>
        <div class="row-actions">
          <button title="Editar" data-edit="${product.id}"><i data-lucide="pencil"></i></button>
          <button title="Duplicar" data-duplicate="${product.id}"><i data-lucide="copy"></i></button>
          <button title="Desactivar" data-delete="${product.id}"><i data-lucide="trash-2"></i></button>
        </div>
      </td>
    </tr>
  `).join(''));
  renderIcons();
}

export function renderStockProductSelect() {
  const select = $('#stock-product-select');
  if (!select) return;
  const products = state.products.filter((product) => product.tracks_inventory);
  setHtml(select, products.map((product) => html`<option value="${product.id}">${product.internal_code} · ${product.name} (${product.stock_current} ${product.unit_measure})</option>`).join(''));
  ['purchase-product-select', 'count-product-select'].forEach((id) => {
    const el = $(`#${id}`);
    if (el) setHtml(el, products.map((product) => html`<option value="${product.id}">${product.internal_code} · ${product.name} (${product.stock_current} ${product.unit_measure})</option>`).join(''));
  });
  renderPurchaseUnitSelect();
  const power = $('#power-product-select');
  if (power) setHtml(power, state.products.map((product) => html`<option value="${product.id}">${product.internal_code} · ${product.name}</option>`).join(''));
}

export function productFormData() {
  const form = new FormData($('#product-form'));
  const itemType = form.get('item_type');
  const equivalences = String(form.get('equivalences_text') || '')
    .split(/\n|,/)
    .map((row) => row.trim())
    .filter(Boolean)
    .map((row) => {
      const [unit, factor] = row.split('=').map((part) => part.trim());
      return { unit, factor: Number(factor) };
    })
    .filter((row) => row.unit && Number.isFinite(row.factor) && row.factor > 0);
  return {
    internal_code: form.get('internal_code').trim(),
    barcode: form.get('barcode').trim(),
    name: form.get('name').trim(),
    description: form.get('description').trim(),
    item_type: itemType,
    category_id: Number(form.get('category_id')) || null,
    supplier_id: Number(form.get('supplier_id')) || null,
    purchase_price: Number(form.get('purchase_price') || 0),
    sale_price: Number(form.get('sale_price') || 0),
    stock_current: itemType === 'servicio' ? 0 : Number(form.get('stock_current') || 0),
    stock_min: itemType === 'servicio' ? 0 : Number(form.get('stock_min') || 0),
    stock_max: itemType === 'servicio' ? 0 : Number(form.get('stock_max') || 0),
    reorder_point: itemType === 'servicio' ? 0 : Number(form.get('reorder_point') || 0),
    unit_measure: form.get('unit_measure').trim() || (itemType === 'servicio' ? 'servicio' : 'pieza'),
    tracks_inventory: itemType !== 'servicio',
    equivalences,
    brand: form.get('brand').trim(),
    attributes: Object.fromEntries((state.settings.giro_fields || []).map((field) => [field.key, form.get(`attr_${field.key}`) || ''])),
    perishable: form.get('perishable') === 'on',
    shelf_life_days: form.get('shelf_life_days') ? Number(form.get('shelf_life_days')) : null,
    allow_decimal: form.get('allow_decimal') === 'on',
    expires_at: form.get('expires_at') || undefined,
    materials: itemType === 'servicio' ? state.materials : [],
    notes: form.get('notes').trim()
  };
}

export function fillProductForm(product) {
  const form = $('#product-form');
  form.elements.id.value = product.id;
  form.elements.internal_code.value = product.internal_code;
  form.elements.barcode.value = product.barcode || '';
  form.elements.name.value = product.name;
  form.elements.description.value = product.description || '';
  form.elements.item_type.value = product.item_type;
  form.elements.category_id.value = product.category_id || '';
  form.elements.supplier_id.value = product.supplier_id || '';
  form.elements.purchase_price.value = product.purchase_price;
  form.elements.sale_price.value = product.sale_price;
  form.elements.stock_current.value = product.stock_current;
  form.elements.stock_min.value = product.stock_min;
  form.elements.stock_max.value = product.stock_max;
  form.elements.reorder_point.value = product.reorder_point;
  form.elements.unit_measure.value = product.unit_measure;
  form.elements.equivalences_text.value = (product.equivalences || []).map((row) => `${row.unit}=${row.factor}`).join('\n');
  form.elements.notes.value = product.notes || '';
  form.elements.brand.value = product.brand || '';
  for (const field of state.settings.giro_fields || []) form.elements[`attr_${field.key}`].value = product.attributes?.[field.key] || '';
  form.elements.perishable.checked = product.perishable === true;
  form.elements.shelf_life_days.value = product.shelf_life_days ?? '';
  form.elements.allow_decimal.checked = product.allow_decimal === true;
  form.elements.expires_at.value = '';
  state.materials = (product.materials || []).map((row) => ({ ...row }));
  $('#product-form-title').textContent = state.settings.giro_labels?.editProduct || 'Editar producto';
  state.pendingPhoto = null;
  setPhotoPreview(product.image ? `/api/products/${product.id}/image?v=${product.image.version}` : null);
  syncProductFormMode();
}

export function resetProductForm() {
  $('#product-form').reset();
  $('#product-form').elements.id.value = '';
  state.materials = [];
  state.pendingPhoto = null;
  setPhotoPreview(null);
  $('#product-form-title').textContent = state.settings.giro_labels?.newProduct || 'Nuevo producto';
  syncProductFormMode();
}

export function applyGiro() {
  document.documentElement.dataset.giro = state.settings.business_mode || '';
  const labels = state.settings.giro_labels || {};
  const features = state.settings.giro_features || {};
  $('#scan-input').placeholder = labels.scanPlaceholder || 'Escanea o escribe codigo / nombre';
  $('#product-search').placeholder = labels.searchPlaceholder || 'Buscar producto';
  $('#stock-help').textContent = labels.stockHelp || '';
  $('#product-form-title').textContent = $('#product-form').elements.id.value ? labels.editProduct : labels.newProduct;
  setHtml($('#unit-list'), (state.settings.giro_units || []).map((unit) => html`<option value="${unit}"></option>`));
  const saved = Object.fromEntries((state.settings.giro_fields || []).map((field) => [field.key, $('#product-form').elements[`attr_${field.key}`]?.value || '']));
  setHtml($('#giro-fields'), (state.settings.giro_fields || []).map((field) => (field.type === 'select'
    ? html`<label>${field.label}<select name="attr_${field.key}"><option value="">Sin definir</option>${field.options.map((option) => html`<option value="${option}" ${saved[field.key] === option ? 'selected' : ''}>${option}</option>`)}</select></label>`
    : html`<label>${field.label}<input name="attr_${field.key}" maxlength="60" value="${saved[field.key]}" /></label>`)));
  $('#stock-expiry-row').classList.toggle('hidden', !features.expiry);
  $('#materials-panel').classList.toggle('hidden', !features.materials);
  $('#expiring-panel').classList.toggle('hidden', !features.expiry);
  syncProductFormMode();
}

export function syncProductFormMode() {
  const form = $('#product-form');
  const features = state.settings.giro_features || {};
  const isService = form.elements.item_type.value === 'servicio';
  $('#materials-block').classList.toggle('hidden', !(isService && features.materials));
  $('.stock-fields').classList.toggle('hidden', isService);
  $('#perishable-row').classList.toggle('hidden', isService || !features.expiry);
  $('#decimal-row').classList.toggle('hidden', isService);
  $('#shelf-row').classList.toggle('hidden', isService || !features.production);
  $('#initial-expiry-row').classList.toggle('hidden', Boolean(form.elements.id.value));
  renderMaterials();
}

export function renderMaterials() {
  setHtml($('#materials-list'), listRows(state.materials, (row) => {
    const material = state.products.find((p) => p.id === row.product_id);
    return [html`${row.quantity} ${material?.unit_measure || ''} de ${material?.name || 'material'}`, html`<button type="button" class="ghost-button mini" data-remove-material="${row.product_id}">Quitar</button>`];
  }));
  setHtml($('#material-select'), state.products
    .filter((p) => p.tracks_inventory && !state.materials.some((row) => row.product_id === p.id))
    .map((p) => html`<option value="${p.id}">${p.name} (${p.unit_measure})</option>`));
}

export async function loadMovements() {
  if (!can('inventory')) return;
  const rows = await api('/api/movements');
  setHtml($('#movements-list'), listRows(rows, (x) => [
    `${x.product_name || 'Producto'} · ${x.type}`,
    `${x.quantity} · ${x.previous_stock} -> ${x.new_stock} · ${x.user} · ${new Date(x.created_at).toLocaleString('es-MX')}`
  ]));
}

export async function loadPromotions() {
  if (!can('inventory')) return;
  const rows = await api('/api/promotions');
  state.promotions = rows;
  setHtml($('#promotions-list'), listRows(rows, (x) => [
    `${x.name} · ${x.active ? 'activa' : 'pausada'}`,
    `${x.percent}% desde ${money(x.min_total)}`
  ]));
  renderCart();
}

export function bindInventoryEvents() {
  $('#product-search').addEventListener('input', (event) => loadProducts(event.target.value));
  $('#export-inventory-button').addEventListener('click', async () => {
    try {
      await downloadFile('/api/products/export', 'inventario.csv');
    } catch (error) {
      toast(error.message);
    }
  });
  $('#new-product-button').addEventListener('click', resetProductForm);
  $('#reset-product-form').addEventListener('click', resetProductForm);
  $('#product-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    try {
      const id = event.target.elements.id.value;
      const saved = await api(id ? `/api/products/${id}` : '/api/products', {
        method: id ? 'PATCH' : 'POST',
        body: JSON.stringify(productFormData())
      });
      const photoProblem = await applyPendingPhoto(saved.id);
      resetProductForm();
      await loadProducts($('#product-search').value);
      await loadMovements();
      toast(photoProblem ? `Producto guardado, pero la foto no se pudo subir: ${photoProblem}` : 'Producto guardado.');
    } catch (error) {
      toast(error.message);
    }
  });
  $('#product-form').elements.item_type.addEventListener('change', syncProductFormMode);
  $('#add-material').addEventListener('click', () => {
    const productId = Number($('#material-select').value);
    const quantity = Number($('#material-qty').value);
    if (!productId || !(quantity > 0)) return toast('Elige un material y una cantidad mayor a cero.');
    state.materials.push({ product_id: productId, quantity });
    renderMaterials();
  });
  $('#materials-list').addEventListener('click', (event) => {
    const button = event.target.closest('[data-remove-material]');
    if (!button) return;
    state.materials = state.materials.filter((row) => row.product_id !== Number(button.dataset.removeMaterial));
    renderMaterials();
  });
  $('#products-table').addEventListener('click', async (event) => {
    const edit = event.target.closest('[data-edit]');
    const duplicate = event.target.closest('[data-duplicate]');
    const del = event.target.closest('[data-delete]');
    try {
      if (edit) {
        const product = state.products.find((p) => p.id === Number(edit.dataset.edit));
        fillProductForm(product);
      }
      if (duplicate) {
        await api(`/api/products/${duplicate.dataset.duplicate}/duplicate`, { method: 'POST' });
        await loadProducts($('#product-search').value);
        toast('Producto duplicado.');
      }
      if (del) {
        await api(`/api/products/${del.dataset.delete}`, { method: 'DELETE' });
        await loadProducts($('#product-search').value);
        await loadMovements();
        toast('Producto desactivado.');
      }
    } catch (error) {
      toast(error.message);
    }
  });
  $('#stock-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = new FormData(event.target);
    const payload = {
      product_id: Number(form.get('product_id')),
      type: form.get('type'),
      quantity: Number(form.get('quantity')),
      reason: form.get('reason'),
      notes: form.get('notes'),
      expires_at: form.get('expires_at') || undefined
    };
    try {
      await api(`/api/products/${form.get('product_id')}/stock`, {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      event.target.reset();
      await loadProducts($('#product-search').value);
      await loadMovements();
      toast('Movimiento registrado.');
    } catch (error) {
      if (error.offline) {
        queueOperation('stock', payload);
        event.target.reset();
        toast('Movimiento guardado en modo energia. Sincronizalo cuando vuelva el servidor.');
        return;
      }
      toast(error.message);
    }
  });
  $('#promotion-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = new FormData(event.target);
    try {
      const id = form.get('id');
      await api(id ? `/api/promotions/${id}` : '/api/promotions', {
        method: id ? 'PATCH' : 'POST',
        body: JSON.stringify({
          name: form.get('name'),
          description: form.get('description'),
          percent: Number(form.get('percent')),
          min_total: Number(form.get('min_total')),
          active: form.get('active') === 'true'
        })
      });
      event.target.reset();
      await loadPromotions();
      toast('Promocion guardada.');
    } catch (error) {
      toast(error.message);
    }
  });
}
