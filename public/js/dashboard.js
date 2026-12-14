import { html, setHtml, $, money } from './util.js';
import { renderIcons } from './icons.js';
import { api, can, downloadFile, listRows, toast } from './core.js';
import { showLogin } from './session.js';

export async function loadDashboard() {
  if (!can('dashboard')) return;
  const data = await api('/api/dashboard');
  $('#metric-sales').textContent = money(data.sales.total);
  $('#metric-count').textContent = `${data.sales.count} ventas`;
  $('#metric-profit').textContent = money(data.profit);
  $('#metric-cashflow').textContent = `Costos estimados: ${money(data.cashFlow.estimatedCosts)}`;
  $('#metric-clients').textContent = data.sales.count;
  $('#metric-receivables').textContent = money(data.receivables?.total || 0);
  $('#metric-receivables-note').textContent = data.receivables?.customers ? `${data.receivables.customers} clientes${data.receivables.overdue ? ` · ${data.receivables.overdue} vencidos` : ''}` : 'Sin saldos';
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
  const production = data.production;
  if (production) {
    setHtml($('#production-summary'), listRows(production.by_product, (row) => [row.name, `${row.quantity} ${row.unit} · costo ${money(row.cost)}`]));
    setHtml($('#production-last'), listRows(production.last, (row) => [`${row.folio} · ${row.product_name}`, `${row.actual_quantity} ${row.unit} · lote ${row.lot_number} · ${money(row.unit_cost)}/${row.unit}`]));
  }
  loadBackups();
}

export function renderOwnerActions(cards) {
  setHtml($('#owner-actions'), cards.map((card) => html`
    <article class="action-card tone-${card.tone || 'info'}">
      <span>${card.title}</span>
      <strong>${card.count}</strong>
      <p>${card.text}</p>
      <ul>${(card.items || []).slice(0, 3).map((item) => html`<li>${item}</li>`)}</ul>
    </article>
  `).join(''));
}

export function renderSalesChart(rows) {
  const max = Math.max(1, ...rows.map((row) => row.total));
  setHtml($('#sales-chart'), rows.map((row) => html`
    <div class="bar-item">
      <div class="bar-value">${money(row.total)}</div>
      <div class="bar-track"><div style="height:${Math.max(6, (row.total / max) * 100)}%"></div></div>
      <strong>${row.label}</strong>
    </div>
  `).join(''));
}

export function renderHeatmap(rows) {
  const max = Math.max(1, ...rows.flatMap((row) => row.hours.map((hour) => hour.count)));
  setHtml($('#heatmap-chart'), rows.map((row) => html`
    <div class="heat-row">
      <strong>${row.day}</strong>
      ${row.hours.map((hour) => html`<span title="${row.day} ${hour.hour}:00 · ${hour.count} ventas" style="--level:${hour.count / max}">${hour.hour}</span>`)}
    </div>
  `).join(''));
}

export function renderServiceBreakdown(data) {
  const total = Math.max(1, data.services + data.products);
  const servicePct = Math.round((data.services / total) * 100);
  const productPct = 100 - servicePct;
  setHtml($('#service-breakdown'), html`
    <div class="split-row"><span>Servicios</span><strong>${money(data.services)} · ${servicePct}%</strong></div>
    <div class="split-track"><div class="service" style="width:${servicePct}%"></div><div class="product" style="width:${productPct}%"></div></div>
    <div class="split-row"><span>Productos</span><strong>${money(data.products)} · ${productPct}%</strong></div>
  `);
}

export async function loadBackups() {
  if (!can('dashboard')) return;
  const backups = await api('/api/backups');
  setHtml($('#backups-list'), listRows(backups.slice(0, 5), (backup) => [
    backup.filename,
    html`<button class="ghost-button mini" data-download-backup="${backup.filename}">Descargar</button> <button class="ghost-button mini" data-preview-backup="${backup.filename}">Vista previa</button>`
  ]));
}

export async function previewBackup(filename) {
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

export function bindDashboardEvents() {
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
}
