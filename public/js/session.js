import { html, setHtml, $, money } from './util.js';
import { renderIcons } from './icons.js';
import { loadSystem, loadUsers } from './admin.js';
import { loadRegisterHistory } from './cash.js';
import { fillCreditRules, loadCustomers } from './customers.js';
import { loadOrders } from './orders.js';
import { loadProduction } from './production.js';
import { fillRulesForm, loadWithdrawals } from './cashflow.js';
import { ROLE_LABELS, api, can, state, toast } from './core.js';
import { loadDashboard } from './dashboard.js';
import { applyGiro, loadMovements, loadProducts, loadPromotions } from './inventory.js';
import { updateSyncStatus } from './offline.js';
import { loadCounts, loadReturns } from './operations.js';
import { loadPurchases, renderSupplierSelects } from './purchases.js';

export function showLogin() {
  state.user = null;
  $('#login-screen').classList.remove('hidden');
  $('#force-password-screen').classList.add('hidden');
  $('#app-shell').classList.add('hidden');
  renderIcons();
}

export function showForcePassword() {
  $('#login-screen').classList.add('hidden');
  $('#app-shell').classList.add('hidden');
  $('#force-password-screen').classList.remove('hidden');
  renderIcons();
}

export function applyTheme(theme) {
  document.documentElement.dataset.theme = theme === 'dark' ? 'dark' : 'light';
}

export function showApp() {
  $('#login-screen').classList.add('hidden');
  $('#force-password-screen').classList.add('hidden');
  $('#app-shell').classList.remove('hidden');
}

export function applyBrand() {
  const name = state.settings.business_name || 'Tienda';
  $('#brand-name').textContent = name;
  $('#login-title').textContent = name;
  document.title = name;
}

export function applyPermissions() {
  const roleLabel = ROLE_LABELS[state.user.role] || state.user.role;
  $('#user-label').textContent = state.user.name === roleLabel ? roleLabel : `${state.user.name} · ${roleLabel}`;
  applyBrand();
  $('#user-label').title = state.settings.giro_label || '';
  $('#expiring-panel').classList.toggle('hidden', state.settings.giro_features?.expiry === false);
  $('#metric-services-card').classList.toggle('hidden', state.settings.giro_features?.services === false);
  $('#return-supervisor').classList.toggle('hidden', can('inventory'));
  applyTheme(state.user.theme);
  $('#profile-name').value = state.user.name;
  $('#profile-theme').value = state.user.theme || 'light';
  const modules = state.settings.giro_modules || {};
  document.querySelectorAll('[data-module]').forEach((el) => {
    el.classList.toggle('hidden', modules[el.dataset.module] === false);
  });
  document.querySelectorAll('[data-permission]').forEach((el) => {
    const moduleOff = el.dataset.module && modules[el.dataset.module] === false;
    el.classList.toggle('hidden', moduleOff || !can(el.dataset.permission));
  });
  document.querySelectorAll('.nav-group').forEach((group) => {
    group.classList.toggle('hidden', ![...group.querySelectorAll('.nav-item')].some((item) => !item.classList.contains('hidden')));
  });
  document.documentElement.dataset.giro = state.settings.business_mode || '';
}

export function setView(view) {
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
    customers: ['Clientes y fiado', 'Quien debe, cuanto y para cuando prometio pagar.'],
    orders: ['Ventas', 'Notas de venta de contado o a credito, sin caja.'],
    production: ['Produccion', 'Convierte materia prima en producto terminado con su lote y costo real.'],
    import: ['Importar inventario', 'Carga tus productos y clientes desde un Excel.'],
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
  if (view === 'customers') { fillCreditRules(); loadCustomers().catch((error) => toast(error.message)); }
  if (view === 'orders') loadOrders().catch((error) => toast(error.message));
  if (view === 'production') loadProduction().catch((error) => toast(error.message));
  if (view === 'cash') { fillRulesForm(); loadWithdrawals().catch((error) => toast(error.message)); }
  if (view === 'users') loadUsers();
  if (view === 'system') loadSystem();
  if (view === 'pos') $('#scan-input').focus();
}

export function updateRegisterUi() {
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
      ${Number(state.register.credit_sales_total) ? html`Vendido a fiado: ${money(state.register.credit_sales_total)}<br>` : ''}
      ${Number(state.register.credit_payments_total) ? html`Abonos recibidos: ${money(state.register.credit_payments_total)}<br>` : ''}
      ${Number(state.register.withdrawals_total) ? html`Salidas de caja: ${money(state.register.withdrawals_total)}<br>` : ''}
      Efectivo esperado: ${money(expected)}
    `);
  } else {
    status.textContent = 'Caja sin abrir';
    status.classList.remove('open');
    cashState.textContent = 'Sin caja abierta.';
  }
}

export async function bootstrap() {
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
  renderIcons();
  const first = [...document.querySelectorAll('.nav-item:not(.hidden)')][0]?.dataset.view;
  setView(first || 'profile');
}

export async function refreshBootstrapParts() {
  const data = await api('/api/bootstrap');
  state.register = data.register;
  state.settings = data.settings || state.settings;
  applyGiro();
  state.suppliers = data.suppliers || state.suppliers;
  state.promotions = data.promotions || state.promotions;
  renderSupplierSelects();
  updateRegisterUi();
}

export function bindSessionEvents() {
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
}
