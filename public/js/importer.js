import { html, setHtml, $, money } from './util.js';
import { api, state, toast, downloadFile } from './core.js';
import { loadProducts } from './inventory.js';

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const LABELS = { products: 'Productos', services: 'Servicios', inventory_value: 'Valor del inventario a costo', zero_stock: 'Productos con existencia 0' };

const same = (a, b) => a !== undefined && a !== null && Math.abs(Number(a) - Number(b)) < 0.01;

function controlTable(control, after) {
  const rows = Object.keys(LABELS).map((key) => {
    const expected = control.expected?.[key];
    const computed = control.computed[key];
    const system = after ? after[key] : null;
    const fmt = (value) => (key === 'inventory_value' ? money(value) : value);
    const verdict = expected === undefined ? '-' : same(expected, system ?? computed) ? html`<span class="tone-ok">Cuadra</span>` : html`<span class="tone-bad">Diferencia</span>`;
    return html`<tr><td>${LABELS[key]}</td><td>${expected === undefined ? 'No lo escribiste' : fmt(expected)}</td><td>${fmt(computed)}</td>${after ? html`<td>${fmt(system)}</td>` : ''}<td>${verdict}</td></tr>`;
  });
  return html`<table class="control-table"><thead><tr><th>Control</th><th>Tu Excel (hoja Control)</th><th>Calculado de las filas validas</th>${after ? html`<th>Ya en el sistema</th>` : ''}<th></th></tr></thead><tbody>${rows}</tbody></table>
    <p class="panel-note">Las diferencias normalmente se deben a filas con error (que no se importan) o a un total mal capturado en la hoja Control.</p>`;
}

function renderReport(report, result = null) {
  const s = report.summary;
  const panel = $('#import-report');
  panel.classList.remove('hidden');
  const issues = (report.issues || []);
  const errors = issues.filter((i) => i.level === 'error');
  setHtml(panel, html`
    <h2>3. Revisa el reporte</h2>
    <div class="report-grid">
      <article><span>Productos nuevos</span><strong>${s.products.new}</strong></article>
      <article><span>Ya existen</span><strong>${s.products.existing}</strong></article>
      <article><span>Filas con error</span><strong class="${s.products.errors ? 'tone-bad' : ''}">${s.products.errors}</strong></article>
      <article><span>Clientes nuevos</span><strong>${s.customers.new}</strong><span>Fiado inicial ${money(s.customers.initial_balance)}</span></article>
    </div>
    <p class="panel-note">Tambien: ${s.categories_new} categorias nuevas, ${s.suppliers_new} proveedores nuevos, ${s.equivalences} equivalencias, ${s.materials} materiales, ${s.lots} lotes. ${s.examples_ignored ? `${s.examples_ignored} fila(s) de ejemplo ignoradas.` : ''}</p>
    <h3>Verificacion con tu hoja Control</h3>
    ${controlTable(report.control, result?.control_after)}
    <h3>Detalle por fila ${errors.length ? html`<span class="tone-bad">(${errors.length} errores)</span>` : ''}</h3>
    <div class="issue-list">
      ${issues.length ? issues.map((i) => html`<div class="issue ${i.level}"><strong>${i.sheet}</strong><span>Fila ${i.row}</span><span>${i.level === 'error' ? 'Error: ' : 'Aviso: '}${i.message}</span></div>`) : html`<div class="empty-state">Sin errores ni avisos.</div>`}
    </div>
    ${report.truncated ? html`<p class="panel-note">Se muestran los primeros ${issues.length} mensajes. Descarga el reporte para ver todos.</p>` : ''}
    ${result ? html`
      <h3 class="spaced">Resultado</h3>
      <div class="report-grid">
        <article><span>Creados</span><strong>${result.result.created}</strong></article>
        <article><span>Actualizados</span><strong>${result.result.updated}</strong></article>
        <article><span>Omitidos</span><strong>${result.result.skipped}</strong></article>
        <article><span>Clientes</span><strong>${result.result.customers}</strong></article>
      </div>
      <p class="panel-note">Se guardo un respaldo antes de importar: ${result.backup}</p>
      <button class="ghost-button" type="button" id="import-download-report"><i data-lucide="download"></i>Descargar reporte en Excel</button>`
    : html`
      <div class="option-row">
        <label class="check"><input type="radio" name="import-mode" value="create" checked /> Solo crear lo nuevo (omite lo que ya existe)</label>
        <label class="check"><input type="radio" name="import-mode" value="upsert" /> Crear lo nuevo y actualizar lo que ya existe</label>
        <label class="check"><input type="checkbox" id="import-update-stock" /> Al actualizar, tambien ajustar la existencia al numero del Excel</label>
        <label class="check"><input type="checkbox" id="import-only-valid" ${errors.length ? '' : 'disabled'} /> Importar solo las filas validas (omitir las que tienen error)</label>
      </div>
      <div class="form-actions">
        <button class="ghost-button" type="button" id="import-download-report"><i data-lucide="download"></i>Descargar reporte</button>
        <button class="primary" type="button" id="import-commit"><i data-lucide="upload-cloud"></i>Importar ahora</button>
      </div>
      <p class="panel-note">Antes de importar se guarda un respaldo automatico.</p>`}
  `);
}

export function bindImporterEvents() {
  let token = null;
  $('#template-button').addEventListener('click', () => downloadFile('/api/import/template', `plantilla-${state.settings.business_mode}.xlsx`).catch((e) => toast(e.message)));

  $('#import-validate').addEventListener('click', async () => {
    const [file] = $('#import-file').files;
    if (!file) return toast('Elige primero un archivo .xlsx');
    $('#import-status').textContent = 'Revisando archivo...';
    try {
      const response = await fetch('/api/import/validate', { method: 'POST', headers: { 'Content-Type': XLSX, 'X-Requested-With': 'tienda' }, credentials: 'same-origin', body: file });
      const report = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(report.error || 'No se pudo leer el archivo');
      token = report.token;
      $('#import-status').textContent = `Archivo revisado: ${file.name}`;
      renderReport(report);
    } catch (error) {
      $('#import-status').textContent = '';
      toast(error.message);
    }
  });

  $('#import-report').addEventListener('click', async (event) => {
    if (event.target.closest('#import-download-report')) {
      downloadFile(`/api/import/report/${token}`, 'reporte-importacion.xlsx').catch((e) => toast(e.message));
    }
    if (event.target.closest('#import-commit')) {
      const mode = document.querySelector('input[name="import-mode"]:checked')?.value || 'create';
      if (!window.confirm('¿Importar ahora? Se guardara un respaldo antes de empezar.')) return;
      try {
        const result = await api('/api/import/commit', {
          method: 'POST',
          body: JSON.stringify({ token, mode, only_valid: $('#import-only-valid').checked, update_stock: $('#import-update-stock').checked })
        });
        const report = { summary: result.summary, issues: [], control: result.control };
        renderReport(report, result);
        await loadProducts();
        toast(`Importacion lista: ${result.result.created} nuevos, ${result.result.updated} actualizados.`);
      } catch (error) {
        toast(error.message);
      }
    }
  });
}
