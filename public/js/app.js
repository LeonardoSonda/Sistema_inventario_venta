import { html, setHtml, $, money } from './util.js';
import { renderIcons } from './icons.js';
import { compressImage, blobToDataUrl } from './photo.js';
import { startScanner, cameraAvailable } from './scanner.js';

const PENDING_KEY = 'tienda_pending_operations';
const state = {
  user: null,
  pendingPhoto: null,
  suggestions: [],
  stopScanner: null,
  materials: [],
  settings: { business_name: 'Tienda', giro_features: {} },
  products: [],
  categories: [],
  suppliers: [],
  register: null,
  cart: [],
  purchaseItems: [],
  promotions: [],
  pendingOperations: JSON.parse(localStorage.getItem(PENDING_KEY) || localStorage.getItem('papeleria_pending_operations') || '[]'),
  eventsBound: false
};

const can = (permission) => state.user?.permissions?.includes(permission);

async function api(path, options = {}) {
  // IMPORTANTE: la sesion va en cookie HttpOnly y el encabezado X-Requested-With es obligatorio para el anti-CSRF del servidor.
  const headers = { 'Content-Type': 'application/json', 'X-Requested-With': 'tienda', ...(options.headers || {}) };
  let response;
  try {
    response = await fetch(path, { ...options, headers, credentials: 'same-origin' });
  } catch (_error) {
    const error = new Error('Servidor no disponible. Se activo modo energia.');
    error.offline = true;
    throw error;
  }
  const text = await response.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch (_error) { data = null; }
  if (!response.ok) {
    if (response.status === 401 && path !== '/api/login') showLogin();
    if (response.status === 403 && data?.code === 'PASSWORD_CHANGE_REQUIRED') showForcePassword();
    const error = new Error(data?.error || 'Error de operacion');
    error.code = data?.code;
    throw error;
  }
  return data;
}

function savePendingOperations() {
  localStorage.setItem(PENDING_KEY, JSON.stringify(state.pendingOperations));
  updateSyncStatus();
}

function updateSyncStatus() {
  const count = state.pendingOperations.length;
  const label = $('#sync-status');
  if (label) label.textContent = `Pendientes: ${count}`;
  const button = $('#sync-button');
  if (button) button.classList.toggle('has-pending', count > 0);
}

function queueOperation(kind, payload) {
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

function toast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.classList.add('show');
  setTimeout(() => el.classList.remove('show'), 2600);
}

function showLogin() {
  state.user = null;
  $('#login-screen').classList.remove('hidden');
  $('#force-password-screen').classList.add('hidden');
  $('#app-shell').classList.add('hidden');
  renderIcons();
}

function showForcePassword() {
  $('#login-screen').classList.add('hidden');
  $('#app-shell').classList.add('hidden');
  $('#force-password-screen').classList.remove('hidden');
  renderIcons();
}

const ROLE_LABELS = { superadmin: 'Administrador del sistema', dueno: 'Dueño', empleado: 'Encargado' };

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme === 'dark' ? 'dark' : 'light';
}

function showApp() {
  $('#login-screen').classList.add('hidden');
  $('#force-password-screen').classList.add('hidden');
  $('#app-shell').classList.remove('hidden');
}

function applyPermissions() {
  $('#user-label').textContent = `${state.user.name} · ${ROLE_LABELS[state.user.role] || state.user.role}`;
  $('#brand-name').textContent = state.settings.business_name;
  document.title = state.settings.business_name;
  $('#expiring-panel').classList.toggle('hidden', state.settings.giro_features?.expiry === false);
  $('#return-supervisor').classList.toggle('hidden', can('inventory'));
  applyTheme(state.user.theme);
  $('#profile-name').value = state.user.name;
  $('#profile-theme').value = state.user.theme || 'light';
  document.querySelectorAll('[data-permission]').forEach((el) => {
    el.classList.toggle('hidden', !can(el.dataset.permission));
  });
}

function setView(view) {
  const button = document.querySelector(`.nav-item[data-view="${view}"]`);
  if (!button || button.classList.contains('hidden')) return;
  document.querySelectorAll('.nav-item').forEach((item) => item.classList.toggle('active', item.dataset.view === view));
  document.querySelectorAll('.view').forEach((section) => section.classList.remove('active'));
  $(`#${view}-view`).classList.add('active');
  const titles = {
    pos: ['Venta rapida', 'Escanea, cobra y el inventario se actualiza solo.'],
    inventory: ['Inventario', 'Productos, servicios, ajustes e historial.'],
    dashboard: ['Dashboard del dueno', 'Ventas, ganancia, inventario urgente y comportamiento del negocio.'],
    cash: ['Caja', 'Apertura, cierre, efectivo esperado y cortes.'],
    purchases: ['Compras y proveedores', 'Ordenes de compra, recepcion y costos reales.'],
    returns: ['Devoluciones', 'Registra devoluciones desde una venta y decide si vuelve a inventario o merma.'],
    counts: ['Conteo fisico', 'Compara sistema contra existencia real y ajusta con historial.'],
    power: ['Modo luz', 'Captura lo anotado en libreta cuando no hubo luz o sistema.'],
    profile: ['Perfil', 'Preferencias de usuario, tema y contrasena.'],
    users: ['Usuarios', 'Crea y administra a tu equipo.'],
    system: ['Sistema', 'Giro del negocio y configuracion reservada al administrador.']
  };
  $('#view-title').textContent = titles[view][0];
  $('#view-subtitle').textContent = titles[view][1];
  if (view === 'dashboard') loadDashboard();
  if (view === 'inventory') loadMovements();
  if (view === 'cash') loadRegisterHistory();
  if (view === 'purchases') loadPurchases();
  if (view === 'returns') loadReturns();
  if (view === 'counts') loadCounts();
  if (view === 'users') loadUsers();
  if (view === 'system') loadSystem();
  if (view === 'pos') $('#scan-input').focus();
}

function updateRegisterUi() {
  const status = $('#register-status');
  const cashState = $('#cash-state');
  if (state.register?.status === 'abierta') {
    const expected = Number(state.register.expected_cash ?? (Number(state.register.opening_cash) + Number(state.register.sales_total || 0)));
    status.textContent = `Caja abierta: ${money(expected)} esperado`;
    status.classList.add('open');
    setHtml(cashState, html`
      <strong>Caja abierta</strong><br>
      Apertura: ${new Date(state.register.opened_at).toLocaleString('es-MX')}<br>
      Cajero: ${state.register.user}<br>
      Efectivo inicial: ${money(state.register.opening_cash)}<br>
      Ventas registradas: ${money(state.register.sales_total)}<br>
      Efectivo esperado: ${money(expected)}
    `);
  } else {
    status.textContent = 'Caja sin abrir';
    status.classList.remove('open');
    cashState.textContent = 'Sin caja abierta.';
  }
}

async function bootstrap() {
  let data;
  try {
    data = await api('/api/bootstrap');
  } catch (error) {
    if (error.code === 'PASSWORD_CHANGE_REQUIRED') return;
    throw error;
  }
  state.user = data.user;
  state.settings = data.settings;
  if (state.user.must_change_password) return showForcePassword();
  state.categories = data.categories;
  state.suppliers = data.suppliers || [];
  state.register = data.register;
  state.promotions = data.promotions || [];
  applyGiro();
  setHtml($('#category-select'), html`<option value="">Sin categoria</option>${state.categories.map((c) => html`<option value="${c.id}">${c.name}</option>`)}`);
  renderSupplierSelects();
  applyPermissions();
  showApp();
  updateRegisterUi();
  updateSyncStatus();
  await loadProducts();
  await loadPromotions();
  if (!state.eventsBound) bindEvents();
  renderIcons();
  setView(can('pos') ? 'pos' : 'dashboard');
}

async function loadProducts(query = '') {
  state.products = await api(`/api/products?q=${encodeURIComponent(query)}`);
  renderProductsTable();
  renderQuickProducts();
  renderStockProductSelect();
  renderMaterials();
}

function renderQuickProducts() {
  const quick = state.products.slice(0, 12);
  setHtml($('#quick-products'), quick.map((product) => html`
    <button data-add-product="${product.id}">
      ${thumb(product)}
      <div><strong>${product.name}</strong>
      <span>${product.brand ? `${product.brand} · ` : ''}${product.internal_code} · ${money(product.sale_price)}</span></div>
    </button>
  `).join(''));
}

function renderProductsTable() {
  const tbody = $('#products-table');
  if (!tbody) return;
  setHtml(tbody, state.products.map((product) => html`
    <tr>
      <td><strong>${product.internal_code}</strong><span>${product.barcode || 'Sin barras'}</span></td>
      <td>${thumb(product)}<strong>${product.name}</strong><span>${product.brand ? `${product.brand} · ` : ''}${product.category_name || 'Sin categoria'}${Object.values(product.attributes || {}).filter(Boolean).length ? ` · ${Object.values(product.attributes).filter(Boolean).join(' · ')}` : ''}</span><span>${product.perishable ? 'Caduca · ' : ''}${product.allow_decimal ? 'Granel · ' : ''}${(product.materials_detail || []).length ? `Gasta: ${product.materials_detail.map((m) => `${m.quantity} ${m.name}`).join(', ')}` : ''}</span></td>
      <td><span class="badge ${product.item_type === 'servicio' ? 'service' : ''}">${product.item_type}</span></td>
      <td>${money(product.sale_price)}<span>Margen ${product.margin}%</span></td>
      <td>${product.tracks_inventory ? `${product.stock_current} ${product.unit_measure}` : 'No aplica'}<span>Min ${product.stock_min} · Max ${product.stock_max}</span></td>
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

function renderStockProductSelect() {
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

function renderPurchaseUnitSelect() {
  const product = state.products.find((row) => row.id === Number($('#purchase-product-select')?.value));
  const select = $('#purchase-unit-select');
  if (!select || !product) return;
  setHtml(select, (product.unit_options || [{ unit: product.unit_measure || 'pieza', factor: 1 }])
    .map((option) => html`<option value="${option.unit}">${option.label || option.unit}</option>`)
    .join(''));
}

function renderPurchaseItems() {
  const list = $('#purchase-items-list');
  if (!list) return;
  setHtml(list, state.purchaseItems.length ? state.purchaseItems.map((item, index) => html`
    <div class="list-row">
      <strong>${item.name}</strong>
      <span>${item.quantity} ${item.unit} · ${money(item.unit_cost)} <button class="ghost-button mini" type="button" data-remove-purchase-item="${index}">Quitar</button></span>
    </div>
  `).join('') : '<div class="empty-state">Agrega productos a la orden.</div>');
}

function renderSupplierSelects() {
  const options = html`<option value="">Sin proveedor</option>${state.suppliers.map((supplier) => html`<option value="${supplier.id}">${supplier.name}</option>`)}`;
  ['supplier-select', 'purchase-supplier-select'].forEach((id) => {
    const el = $(`#${id}`);
    if (el) setHtml(el, options);
  });
}

function addToCart(product, quantity = 1) {
  const existing = state.cart.find((item) => item.product.id === product.id);
  if (existing) existing.quantity += quantity;
  else state.cart.push({ product, quantity, unit: product.unit_measure || 'pieza' });
  renderCart();
}

function cartUnitFactor(item) {
  const option = (item.product.unit_options || []).find((row) => row.unit === item.unit);
  return Number(option?.factor || 1);
}

function cartUnitPrice(item) {
  return Number((Number(item.product.sale_price || 0) * cartUnitFactor(item)).toFixed(2));
}

function currentPromotion(subtotal) {
  return state.promotions
    .filter((promotion) => promotion.active)
    .filter((promotion) => subtotal >= Number(promotion.min_total || 0))
    .sort((a, b) => Number(b.percent || 0) - Number(a.percent || 0))[0] || null;
}

function cartTotals() {
  const subtotal = Number(state.cart.reduce((sum, item) => sum + item.quantity * cartUnitPrice(item), 0).toFixed(2));
  const promotion = currentPromotion(subtotal);
  const discount = promotion ? Number((subtotal * (Number(promotion.percent || 0) / 100)).toFixed(2)) : 0;
  return { subtotal, discount, total: Number(Math.max(0, subtotal - discount).toFixed(2)), promotion };
}

function renderCart() {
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
  $('#promotion-message').textContent = totals.promotion ? `Promocion aplicada: ${totals.promotion.name}` : '';
  const received = Number($('#cash-input').value || 0);
  $('#change').textContent = money(Math.max(0, received - totals.total));
  renderIcons();
}

async function lookupAndAdd() {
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

function productFormData() {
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
    allow_decimal: form.get('allow_decimal') === 'on',
    expires_at: form.get('expires_at') || undefined,
    materials: itemType === 'servicio' ? state.materials : [],
    notes: form.get('notes').trim()
  };
}

function fillProductForm(product) {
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
  form.elements.allow_decimal.checked = product.allow_decimal === true;
  form.elements.expires_at.value = '';
  state.materials = (product.materials || []).map((row) => ({ ...row }));
  $('#product-form-title').textContent = state.settings.giro_labels?.editProduct || 'Editar producto';
  state.pendingPhoto = null;
  setPhotoPreview(product.image ? `/api/products/${product.id}/image?v=${product.image.version}` : null);
  syncProductFormMode();
}

function resetProductForm() {
  $('#product-form').reset();
  $('#product-form').elements.id.value = '';
  state.materials = [];
  state.pendingPhoto = null;
  setPhotoPreview(null);
  $('#product-form-title').textContent = state.settings.giro_labels?.newProduct || 'Nuevo producto';
  syncProductFormMode();
}

function applyGiro() {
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

function syncProductFormMode() {
  const form = $('#product-form');
  const features = state.settings.giro_features || {};
  const isService = form.elements.item_type.value === 'servicio';
  $('#materials-block').classList.toggle('hidden', !(isService && features.materials));
  $('.stock-fields').classList.toggle('hidden', isService);
  $('#perishable-row').classList.toggle('hidden', isService || !features.expiry);
  $('#decimal-row').classList.toggle('hidden', isService);
  $('#initial-expiry-row').classList.toggle('hidden', Boolean(form.elements.id.value));
  renderMaterials();
}

function renderMaterials() {
  setHtml($('#materials-list'), listRows(state.materials, (row) => {
    const material = state.products.find((p) => p.id === row.product_id);
    return [html`${row.quantity} ${material?.unit_measure || ''} de ${material?.name || 'material'}`, html`<button type="button" class="ghost-button mini" data-remove-material="${row.product_id}">Quitar</button>`];
  }));
  setHtml($('#material-select'), state.products
    .filter((p) => p.tracks_inventory && !state.materials.some((row) => row.product_id === p.id))
    .map((p) => html`<option value="${p.id}">${p.name} (${p.unit_measure})</option>`));
}

async function loadMovements() {
  if (!can('inventory')) return;
  const rows = await api('/api/movements');
  setHtml($('#movements-list'), listRows(rows, (x) => [
    `${x.product_name || 'Producto'} · ${x.type}`,
    `${x.quantity} · ${x.previous_stock} -> ${x.new_stock} · ${x.user} · ${new Date(x.created_at).toLocaleString('es-MX')}`
  ]));
}

async function loadRegisterHistory() {
  if (!can('cash')) return;
  const rows = await api('/api/register/history');
  setHtml($('#register-history'), listRows(rows, (x) => [
    `${x.status} · ${new Date(x.opened_at).toLocaleString('es-MX')}`,
    `Ventas ${money(x.sales_total)} · Esperado ${money(x.expected_cash)} · Diferencia ${x.difference === null ? '-' : money(x.difference)}`
  ]));
}

async function loadDashboard() {
  if (!can('dashboard')) return;
  const data = await api('/api/dashboard');
  $('#metric-sales').textContent = money(data.sales.total);
  $('#metric-count').textContent = `${data.sales.count} ventas`;
  $('#metric-profit').textContent = money(data.profit);
  $('#metric-cashflow').textContent = `Costos estimados: ${money(data.cashFlow.estimatedCosts)}`;
  $('#metric-clients').textContent = data.sales.count;
  $('#metric-ticket').textContent = money(data.ticketAverage);
  $('#metric-week').textContent = money(data.week.total);
  $('#metric-week-count').textContent = `${data.week.count} ventas`;
  $('#metric-month').textContent = money(data.month.total);
  $('#metric-month-count').textContent = `${data.month.count} ventas`;
  $('#metric-services').textContent = money(data.serviceBreakdown.services);
  $('#metric-low').textContent = data.lowStock.length;
  renderOwnerActions(data.actionCards || []);
  renderSalesChart(data.dailySales);
  renderHeatmap(data.heatmap);
  renderServiceBreakdown(data.serviceBreakdown);
  setHtml($('#top-products'), listRows(data.topProducts, (x) => [x.name, `${x.quantity} vendidos · ${money(x.total)}`]));
  setHtml($('#low-stock'), listRows(data.lowStock, (x) => [x.name, `${x.stock_current} ${x.unit_measure} · min ${x.stock_min}`]));
  setHtml($('#slow-moving'), listRows(data.slowMoving, (x) => [x.name, `${x.stock_current} ${x.unit_measure} · sin ventas registradas`]));
  setHtml($('#expiring-lots'), listRows(data.expiringLots || [], (x) => [
    `${x.product_name} · ${x.lot_number}`,
    `${x.quantity_available} ${x.unit_measure} · ${x.expired ? 'caducado' : `${x.days_left} dias`} · ${x.expires_at}`
  ]));
  setHtml($('#recent-sales'), listRows(data.recentSales, (x) => [x.sale_number, `${money(x.total)} · ${new Date(x.created_at).toLocaleTimeString('es-MX')}`]));
  setHtml($('#notifications'), listRows(data.notifications, (x) => [x.message, x.priority]));
  const activity = await api('/api/activity');
  setHtml($('#activity-list'), listRows(activity.slice(0, 12), (x) => [
    `${x.user} · ${x.action}`,
    `${x.detail} · ${new Date(x.created_at).toLocaleString('es-MX')}`
  ]));
  setHtml($('#materials-usage'), listRows(data.materialsUsage || [], (x) => [x.name, `${x.used} ${x.unit} en 30 dias · ${x.per_day} por dia · alcanza ${x.days_left ?? '-'} dias`]));
  loadBackups();
}

function renderOwnerActions(cards) {
  setHtml($('#owner-actions'), cards.map((card) => html`
    <article class="action-card tone-${card.tone || 'info'}">
      <span>${card.title}</span>
      <strong>${card.count}</strong>
      <p>${card.text}</p>
      <ul>${(card.items || []).slice(0, 3).map((item) => html`<li>${item}</li>`)}</ul>
    </article>
  `).join(''));
}

async function loadPromotions() {
  if (!can('inventory')) return;
  const rows = await api('/api/promotions');
  state.promotions = rows;
  setHtml($('#promotions-list'), listRows(rows, (x) => [
    `${x.name} · ${x.active ? 'activa' : 'pausada'}`,
    `${x.percent}% desde ${money(x.min_total)}`
  ]));
  renderCart();
}

function renderSalesChart(rows) {
  const max = Math.max(1, ...rows.map((row) => row.total));
  setHtml($('#sales-chart'), rows.map((row) => html`
    <div class="bar-item">
      <div class="bar-value">${money(row.total)}</div>
      <div class="bar-track"><div style="height:${Math.max(6, (row.total / max) * 100)}%"></div></div>
      <strong>${row.label}</strong>
    </div>
  `).join(''));
}

function renderHeatmap(rows) {
  const max = Math.max(1, ...rows.flatMap((row) => row.hours.map((hour) => hour.count)));
  setHtml($('#heatmap-chart'), rows.map((row) => html`
    <div class="heat-row">
      <strong>${row.day}</strong>
      ${row.hours.map((hour) => html`<span title="${row.day} ${hour.hour}:00 · ${hour.count} ventas" style="--level:${hour.count / max}">${hour.hour}</span>`)}
    </div>
  `).join(''));
}

function renderServiceBreakdown(data) {
  const total = Math.max(1, data.services + data.products);
  const servicePct = Math.round((data.services / total) * 100);
  const productPct = 100 - servicePct;
  setHtml($('#service-breakdown'), html`
    <div class="split-row"><span>Servicios</span><strong>${money(data.services)} · ${servicePct}%</strong></div>
    <div class="split-track"><div class="service" style="width:${servicePct}%"></div><div class="product" style="width:${productPct}%"></div></div>
    <div class="split-row"><span>Productos</span><strong>${money(data.products)} · ${productPct}%</strong></div>
  `);
}

function listRows(rows, mapper) {
  if (!rows.length) return '<div class="empty-state">Sin datos por ahora.</div>';
  return rows.map((row) => {
    const [left, right] = mapper(row);
    return html`<div class="list-row"><strong>${left}</strong><span>${right}</span></div>`;
  }).join('');
}

function printTicket(saleResponse) {
  window.printSaleTicket(saleResponse, { businessName: state.settings.business_name, money });
}

async function refreshBootstrapParts() {
  const data = await api('/api/bootstrap');
  state.register = data.register;
  state.settings = data.settings || state.settings;
  applyGiro();
  state.suppliers = data.suppliers || state.suppliers;
  state.promotions = data.promotions || state.promotions;
  renderSupplierSelects();
  updateRegisterUi();
}

async function loadPurchases() {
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

function renderReceivePanel(order) {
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

async function loadReturns() {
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

async function loadCounts() {
  if (!can('inventory')) return;
  const counts = await api('/api/physical-counts');
  setHtml($('#counts-list'), listRows(counts, (count) => [
    `${count.count_number} · ${new Date(count.created_at).toLocaleString('es-MX')}`,
    `${count.items.length} productos contados · ${count.notes || 'Sin notas'}`
  ]));
}

async function loadBackups() {
  if (!can('dashboard')) return;
  const backups = await api('/api/backups');
  setHtml($('#backups-list'), listRows(backups.slice(0, 5), (backup) => [
    backup.filename,
    html`<button class="ghost-button mini" data-download-backup="${backup.filename}">Descargar</button> <button class="ghost-button mini" data-preview-backup="${backup.filename}">Vista previa</button>`
  ]));
}

async function previewBackup(filename) {
  const preview = await api(`/api/backups/${encodeURIComponent(filename)}/preview`);
  setHtml($('#restore-panel'), html`
    <div class="list-row"><strong>${preview.filename}</strong><span>${preview.business_name}</span></div>
    <div class="list-row"><strong>Productos</strong><span>${preview.products}</span></div>
    <div class="list-row"><strong>Ventas</strong><span>${preview.sales}</span></div>
    <div class="list-row"><strong>Proveedores</strong><span>${preview.suppliers}</span></div>
    <label>Tu contraseña para confirmar<input id="restore-password" type="password" autocomplete="current-password" /></label>
    <button class="danger wide" data-restore-backup="${preview.filename}"><i data-lucide="database-backup"></i>Restaurar este respaldo</button>
    <p class="panel-note">Antes de restaurar se crea automaticamente otro respaldo del estado actual.</p>
  `);
  renderIcons();
}

function buildLocalSaleResponse(operation) {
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

async function syncPendingOperations() {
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

function bindEvents() {
  state.eventsBound = true;
  $('#login-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = new FormData(event.target);
    try {
      const response = await api('/api/login', {
        method: 'POST',
        body: JSON.stringify({ username: form.get('username'), password: form.get('password') })
      });
      state.user = response.user;
      event.target.reset();
      if (response.user.must_change_password) return showForcePassword();
      await bootstrap();
    } catch (error) {
      toast(error.message);
    }
  });
  $('#logout-button').addEventListener('click', async () => {
    try { await api('/api/logout', { method: 'POST' }); } catch (_error) {}
    showLogin();
  });
  document.querySelectorAll('.nav-item').forEach((button) => button.addEventListener('click', () => setView(button.dataset.view)));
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
  $('#clear-cart').addEventListener('click', () => {
    state.cart = [];
    renderCart();
  });
  $('#charge-button').addEventListener('click', async () => {
    try {
      const totals = cartTotals();
      if (Number($('#cash-input').value || 0) < totals.total) throw new Error('El efectivo recibido es menor al total');
      const response = await api('/api/sales', {
        method: 'POST',
        body: JSON.stringify({
          amount_received: Number($('#cash-input').value || 0),
          items: state.cart.map((item) => ({ product_id: item.product.id, quantity: item.quantity, unit: item.unit }))
        })
      });
      state.cart = [];
      $('#cash-input').value = '';
      renderCart();
      const data = await api('/api/bootstrap');
      state.register = data.register;
      updateRegisterUi();
      await loadProducts();
      printTicket(response);
      toast('Venta registrada.');
    } catch (error) {
      if (error.offline && state.cart.length && state.register?.status === 'abierta') {
        const operation = queueOperation('sale', {
          amount_received: Number($('#cash-input').value || 0),
          items: state.cart.map((item) => ({ product_id: item.product.id, quantity: item.quantity, unit: item.unit }))
        });
        printTicket(buildLocalSaleResponse(operation));
        state.cart = [];
        $('#cash-input').value = '';
        renderCart();
        toast('Venta guardada en modo energia. Sincronizala cuando vuelva el servidor.');
        return;
      }
      toast(error.message);
    }
  });
  $('#sync-button').addEventListener('click', syncPendingOperations);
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
  $('#backup-button').addEventListener('click', async () => {
    try {
      await api('/api/backups', { method: 'POST', body: '{}' });
      await loadBackups();
      toast('Respaldo creado.');
    } catch (error) {
      toast(error.message);
    }
  });
  $('#backups-list').addEventListener('click', async (event) => {
    const download = event.target.closest('[data-download-backup]');
    if (download) {
      try { await downloadFile(`/api/backups/${encodeURIComponent(download.dataset.downloadBackup)}`, download.dataset.downloadBackup); } catch (error) { toast(error.message); }
      return;
    }
    const button = event.target.closest('[data-preview-backup]');
    if (!button) return;
    try {
      await previewBackup(button.dataset.previewBackup);
    } catch (error) {
      toast(error.message);
    }
  });
  $('#restore-panel').addEventListener('click', async (event) => {
    const button = event.target.closest('[data-restore-backup]');
    if (!button) return;
    const filename = button.dataset.restoreBackup;
    if (!confirm(`Vas a restaurar ${filename}. Se cerraran las sesiones y se reemplazaran los datos actuales. Continuar?`)) return;
    try {
      await api(`/api/backups/${encodeURIComponent(filename)}/restore`, {
        method: 'POST',
        body: JSON.stringify({ confirm: filename, password: $('#restore-password')?.value || '' })
      });
      toast('Respaldo restaurado. Inicia sesion de nuevo.');
      setTimeout(showLogin, 900);
    } catch (error) {
      toast(error.message);
    }
  });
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
  $('#profile-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = new FormData(event.target);
    try {
      state.user = await api('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({ name: form.get('name'), theme: form.get('theme') })
      });
      applyPermissions();
      toast('Perfil actualizado.');
    } catch (error) {
      toast(error.message);
    }
  });
  $('#password-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = new FormData(event.target);
    if (form.get('new_password') !== form.get('confirm_password')) return toast('Las contrasenas nuevas no coinciden.');
    if (String(form.get('new_password')).length < 8) return toast('La contrasena debe tener al menos 8 caracteres.');
    try {
      await api('/api/profile/password', {
        method: 'POST',
        body: JSON.stringify({ current_password: form.get('current_password'), new_password: form.get('new_password') })
      });
      event.target.reset();
      toast('Contrasena actualizada. Inicia sesion de nuevo.');
      setTimeout(showLogin, 900);
    } catch (error) {
      toast(error.message);
    }
  });
  bindAdminEvents();
  bindCatalogEvents();
}

const thumb = (product) => (product.image
  ? html`<img class="thumb" loading="lazy" alt="" src="/api/products/${product.id}/image?v=${product.image.version}" />`
  : '');

function setPhotoPreview(source) {
  const image = $('#product-photo');
  image.classList.toggle('hidden', !source);
  if (source) image.src = source; else image.removeAttribute('src');
  $('#photo-remove').classList.toggle('hidden', !source);
}

async function choosePhoto(file) {
  try {
    const blob = await compressImage(file);
    state.pendingPhoto = { blob };
    setPhotoPreview(await blobToDataUrl(blob));
  } catch (error) {
    toast(error.message);
  }
}

async function applyPendingPhoto(productId) {
  const photo = state.pendingPhoto;
  if (!photo) return null;
  try {
    if (photo.remove) {
      await api(`/api/products/${productId}/image`, { method: 'DELETE' });
    } else if (photo.url) {
      await api(`/api/products/${productId}/image`, { method: 'POST', body: JSON.stringify({ url: photo.url }) });
    } else {
      const response = await fetch(`/api/products/${productId}/image`, {
        method: 'POST',
        headers: { 'Content-Type': photo.blob.type, 'X-Requested-With': 'tienda' },
        credentials: 'same-origin',
        body: photo.blob
      });
      if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error || 'Error al subir la foto');
    }
    return null;
  } catch (error) {
    return error.message;
  }
}

function openScanner(onCode) {
  if (!cameraAvailable()) return toast('Este navegador no permite usar la camara.');
  const modal = $('#scanner-modal');
  const close = () => {
    state.stopScanner?.();
    state.stopScanner = null;
    modal.classList.add('hidden');
  };
  $('#scanner-status').textContent = 'Abriendo camara...';
  modal.classList.remove('hidden');
  startScanner($('#scanner-video'), (code) => { close(); onCode(code); })
    .then((stop) => {
      state.stopScanner = stop;
      $('#scanner-status').textContent = 'Apunta al codigo de barras, a unos 15 cm.';
    })
    .catch((error) => {
      close();
      toast(`No se pudo abrir la camara: ${error.message}`);
    });
}

function renderSuggestions(localRows, onlineRows) {
  state.suggestions = [
    ...localRows.map((product) => ({ kind: 'local', product })),
    ...onlineRows.map((row) => ({ kind: row.local_id ? 'local-online' : 'online', row }))
  ];
  setHtml($('#quick-suggestions'), state.suggestions.map((item, index) => {
    if (item.kind === 'local') {
      return html`<button type="button" class="suggestion" data-suggestion="${index}">${thumb(item.product)}<div><strong>${item.product.name}</strong><span>${item.product.brand || ''} ${item.product.internal_code}</span><span class="badge">Ya en tu tienda</span></div></button>`;
    }
    const row = item.row;
    const image = row.image_url ? html`<img class="thumb" alt="" loading="lazy" src="/api/catalog/image?url=${encodeURIComponent(row.image_url)}" />` : html`<span class="thumb empty"></span>`;
    return html`<button type="button" class="suggestion" data-suggestion="${index}">${image}<div><strong>${row.name}</strong><span>${[row.brand, row.quantity].filter(Boolean).join(' · ')}</span>${row.local_id ? html`<span class="badge">Ya en tu tienda</span>` : ''}</div></button>`;
  }));
}

function useOnlineProduct(row) {
  resetProductForm();
  const form = $('#product-form');
  form.elements.name.value = row.name;
  form.elements.brand.value = row.brand || '';
  form.elements.barcode.value = row.barcode || '';
  const contenido = form.elements.attr_contenido;
  if (contenido && row.quantity) contenido.value = row.quantity;
  if (row.image_url) {
    state.pendingPhoto = { url: row.image_url };
    setPhotoPreview(`/api/catalog/image?url=${encodeURIComponent(row.image_url)}`);
  }
  $('#quick-source').textContent = `Datos de ${row.source} (comunidad abierta). Revisa y agrega precio y existencia.`;
  form.elements.sale_price.focus();
}

async function handleBarcode(code) {
  $('#quick-add-input').value = code;
  try {
    const result = await api(`/api/catalog/barcode/${encodeURIComponent(code)}`);
    if (result.local) {
      fillProductForm(result.local);
      $('#quick-source').textContent = 'Este codigo ya esta registrado: puedes editarlo o sumar existencia.';
      return toast('Ese producto ya existe en tu tienda.');
    }
    if (result.found) return useOnlineProduct(result.product);
    resetProductForm();
    $('#product-form').elements.barcode.value = code;
    $('#quick-source').textContent = result.offline
      ? 'Sin conexion al catalogo en linea. Captura el producto a mano.'
      : 'No esta en el catalogo en linea. Captura el nombre y toma una foto.';
    $('#product-form').elements.name.focus();
  } catch (error) {
    toast(error.message);
  }
}

async function quickSearch(query) {
  const q = query.trim();
  if (q.length < 3) {
    setHtml($('#quick-suggestions'), '');
    return;
  }
  const needle = q.toLowerCase();
  const local = state.products.filter((p) => [p.name, p.brand, p.internal_code, p.barcode].some((v) => String(v || '').toLowerCase().includes(needle))).slice(0, 4);
  renderSuggestions(local, []);
  $('#quick-source').textContent = 'Buscando en el catalogo en linea...';
  try {
    const { results, offline } = await api(`/api/catalog/search?q=${encodeURIComponent(q)}`);
    if ($('#quick-add-input').value.trim() !== q) return;
    renderSuggestions(local, results.filter((row) => !local.some((p) => p.barcode && p.barcode === row.barcode)));
    $('#quick-source').textContent = offline
      ? 'Sin conexion al catalogo en linea. Puedes capturar el producto a mano.'
      : results.length ? 'Datos: Open Food Facts y proyectos hermanos (comunidad abierta).' : 'Sin resultados en linea. Captura el producto a mano.';
  } catch (error) {
    $('#quick-source').textContent = error.message;
  }
}

function bindCatalogEvents() {
  let timer = null;
  const input = $('#quick-add-input');
  input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => (/^\d{6,14}$/.test(input.value.trim()) ? handleBarcode(input.value.trim()) : quickSearch(input.value)), 450);
  });
  input.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    clearTimeout(timer);
    if (/^\d{6,14}$/.test(input.value.trim())) handleBarcode(input.value.trim()); else quickSearch(input.value);
  });
  $('#quick-scan-button').addEventListener('click', () => openScanner(handleBarcode));
  $('#pos-camera-button').addEventListener('click', () => openScanner((code) => {
    $('#scan-input').value = code;
    lookupAndAdd();
  }));
  $('#scanner-close').addEventListener('click', () => {
    state.stopScanner?.();
    state.stopScanner = null;
    $('#scanner-modal').classList.add('hidden');
  });
  $('#quick-suggestions').addEventListener('click', (event) => {
    const button = event.target.closest('[data-suggestion]');
    if (!button) return;
    const item = state.suggestions[Number(button.dataset.suggestion)];
    if (item.kind === 'local') return fillProductForm(item.product);
    if (item.kind === 'local-online') return fillProductForm(state.products.find((p) => p.id === item.row.local_id));
    useOnlineProduct(item.row);
  });
  $('#photo-input').addEventListener('change', (event) => {
    const [file] = event.target.files;
    event.target.value = '';
    if (file) choosePhoto(file);
  });
  $('#photo-remove').addEventListener('click', () => {
    state.pendingPhoto = $('#product-form').elements.id.value ? { remove: true } : null;
    setPhotoPreview(null);
  });
  document.addEventListener('paste', (event) => {
    if ($('#inventory-view').classList.contains('active') === false) return;
    const file = [...(event.clipboardData?.files || [])].find((item) => item.type.startsWith('image/'));
    if (!file) return;
    event.preventDefault();
    choosePhoto(file);
  });
}

async function downloadFile(path, filename) {
  const response = await fetch(path, { credentials: 'same-origin' });
  if (!response.ok) throw new Error('No se pudo descargar el archivo');
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

async function loadUsers() {
  if (!can('users')) return;
  const { users, creatable_roles: roles } = await api('/api/users');
  state.users = users;
  setHtml($('#user-role-select'), roles.map((role) => html`<option value="${role}">${ROLE_LABELS[role] || role}</option>`));
  setHtml($('#users-list'), users.map((user) => html`
    <div class="list-row">
      <strong>${user.name} <small>(${user.username})</small></strong>
      <span>${ROLE_LABELS[user.role] || user.role} · ${user.active ? 'activo' : 'desactivado'}${user.must_change_password ? ' · debe cambiar contraseña' : ''}
        ${user.id === state.user.id ? '' : html`
          <button class="ghost-button mini" data-toggle-user="${user.id}">${user.active ? 'Desactivar' : 'Activar'}</button>
          <button class="ghost-button mini" data-reset-user="${user.id}">Restablecer contraseña</button>`}
      </span>
    </div>`));
}

async function loadSystem() {
  if (!can('system')) return;
  const info = await api('/api/system');
  state.settings = { ...state.settings, ...info.settings };
  setHtml($('#giro-select'), info.giros.map((giro) => html`<option value="${giro.id}" ${giro.id === info.settings.business_mode ? 'selected' : ''}>${giro.label}</option>`));
  $('#giro-form').elements.business_name.value = info.settings.business_name;
  $('#giro-current').textContent = `Giro actual: ${info.settings.giro_label}. ${info.has_sales ? 'Ya hay ventas registradas: cambiar el giro NO borra datos, solo la configuracion.' : ''}`;
  $('#giro-lock-state').textContent = info.settings.giro_locked ? 'Giro BLOQUEADO: nadie puede cambiarlo hasta que lo desbloquees.' : 'Giro desbloqueado.';
  $('#giro-lock-form').elements.locked.value = info.settings.giro_locked ? 'false' : 'true';
  $('#giro-lock-button').textContent = info.settings.giro_locked ? 'Desbloquear giro' : 'Bloquear giro';
  applyPermissions();
}

function bindAdminEvents() {
  $('#force-password-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = new FormData(event.target);
    if (form.get('new_password') !== form.get('confirm_password')) return toast('Las contrasenas nuevas no coinciden.');
    try {
      await api('/api/profile/password', {
        method: 'POST',
        body: JSON.stringify({ current_password: form.get('current_password'), new_password: form.get('new_password') })
      });
      event.target.reset();
      showLogin();
      toast('Contrasena actualizada. Inicia sesion con la nueva.');
    } catch (error) {
      toast(error.message);
    }
  });
  $('#user-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = new FormData(event.target);
    try {
      await api('/api/users', {
        method: 'POST',
        body: JSON.stringify({ name: form.get('name'), username: form.get('username'), role: form.get('role'), password: form.get('password') })
      });
      event.target.reset();
      await loadUsers();
      toast('Usuario creado. Debera cambiar su contrasena al entrar.');
    } catch (error) {
      toast(error.message);
    }
  });
  $('#users-list').addEventListener('click', async (event) => {
    const toggle = event.target.closest('[data-toggle-user]');
    const reset = event.target.closest('[data-reset-user]');
    try {
      if (toggle) {
        const user = state.users.find((row) => row.id === Number(toggle.dataset.toggleUser));
        await api(`/api/users/${user.id}`, { method: 'PATCH', body: JSON.stringify({ active: !user.active }) });
        await loadUsers();
      }
      if (reset) {
        const user = state.users.find((row) => row.id === Number(reset.dataset.resetUser));
        $('#reset-form').elements.user_id.value = user.id;
        $('#reset-target').textContent = `Nueva contraseña temporal para ${user.name} (${user.username})`;
        $('#reset-panel').classList.remove('hidden');
      }
    } catch (error) {
      toast(error.message);
    }
  });
  $('#reset-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = new FormData(event.target);
    try {
      await api(`/api/users/${form.get('user_id')}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({ admin_password: form.get('admin_password'), new_password: form.get('new_password') })
      });
      event.target.reset();
      $('#reset-panel').classList.add('hidden');
      await loadUsers();
      toast('Contrasena restablecida. Debera cambiarla al entrar.');
    } catch (error) {
      toast(error.message);
    }
  });
  $('#giro-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = new FormData(event.target);
    try {
      const result = await api('/api/system/giro', {
        method: 'POST',
        body: JSON.stringify({
          business_mode: form.get('business_mode'),
          business_name: form.get('business_name'),
          load_starter_catalog: form.get('load_starter_catalog') === 'on',
          lock: form.get('lock') === 'on',
          password: form.get('password')
        })
      });
      state.settings = { ...state.settings, ...result.settings };
      event.target.elements.password.value = '';
      applyGiro();
      await loadSystem();
      await loadProducts();
      toast(`Giro aplicado. Categorias nuevas: ${result.addedCategories}, productos nuevos: ${result.addedProducts}.`);
    } catch (error) {
      toast(error.message);
    }
  });
  $('#giro-lock-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = new FormData(event.target);
    try {
      await api('/api/system/giro-lock', { method: 'POST', body: JSON.stringify({ locked: form.get('locked') === 'true', password: form.get('password') }) });
      event.target.elements.password.value = '';
      await loadSystem();
      toast('Bloqueo actualizado.');
    } catch (error) {
      toast(error.message);
    }
  });
}

bindEvents();
bootstrap().catch((error) => {
  showLogin();
  if (error.code !== 'UNAUTHENTICATED') toast(error.message);
});
