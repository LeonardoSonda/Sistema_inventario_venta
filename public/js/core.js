import { html, $ } from './util.js';
import { showForcePassword, showLogin } from './session.js';

export const PENDING_KEY = 'tienda_pending_operations';

export const state = {
  user: null,
  pendingPhoto: null,
  customers: [],
  formulas: [],
  orderLines: [],
  recentOrders: [],
  withdrawals: [],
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

export const can = (permission) => state.user?.permissions?.includes(permission);

export async function api(path, options = {}) {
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

export function toast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.classList.add('show');
  setTimeout(() => el.classList.remove('show'), 2600);
}

export const ROLE_LABELS = { superadmin: 'Administrador del sistema', dueno: 'Dueño', empleado: 'Encargado' };

export function listRows(rows, mapper) {
  if (!rows.length) return '<div class="empty-state">Sin datos por ahora.</div>';
  return rows.map((row) => {
    const [left, right] = mapper(row);
    return html`<div class="list-row"><strong>${left}</strong><span>${right}</span></div>`;
  }).join('');
}

export const stockTone = (product) => (Number(product.stock_current) <= 0 ? 'stock-out' : Number(product.stock_current) <= Number(product.stock_min) ? 'stock-low' : 'stock-ok');

export const thumb = (product) => (product.image
  ? html`<img class="thumb" loading="lazy" alt="" src="/api/products/${product.id}/image?v=${product.image.version}" />`
  : '');

export async function downloadFile(path, filename) {
  const response = await fetch(path, { credentials: 'same-origin' });
  if (!response.ok) throw new Error('No se pudo descargar el archivo');
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
