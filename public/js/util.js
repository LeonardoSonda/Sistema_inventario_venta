// IMPORTANTE: todo texto que venga de datos (nombres, notas, proveedores...) debe interpolarse SOLO dentro de html`...`, que lo escapa.

class SafeHtml {
  constructor(text) { this.text = text; }
  toString() { return this.text; }
}

const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' };
export const esc = (value) => String(value ?? '').replace(/[&<>"'`]/g, (char) => ENTITIES[char]);

const render = (value) => {
  if (value instanceof SafeHtml) return value.text;
  if (Array.isArray(value)) return value.map(render).join('');
  if (value === null || value === undefined || value === false) return '';
  return esc(value);
};

export function html(strings, ...values) {
  let out = strings[0];
  values.forEach((value, index) => { out += render(value) + strings[index + 1]; });
  return new SafeHtml(out);
}

export function setHtml(element, content) {
  element.innerHTML = typeof content === 'string' ? content : render(content);
}

export const $ = (selector) => document.querySelector(selector);
export const money = (value) => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(Number(value || 0));
