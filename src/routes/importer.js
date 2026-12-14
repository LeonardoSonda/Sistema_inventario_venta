import express from 'express';
import { loadData, saveData } from '../store.js';
import { rateLimit } from '../security.js';
import { requireAuth, requirePermission, sendError } from '../middleware.js';
import { XlsxError } from '../xlsx.js';
import { applyPlan, buildPlan, buildReportWorkbook, buildTemplate, newToken, parseUpload, publicReport } from '../importer.js';
import { createBackup } from './admin.js';

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const RAW_XLSX = express.raw({ type: [XLSX_MIME, 'application/octet-stream'], limit: '6mb' });
const SESSION_MINUTES = 30;
const pending = new Map();

function prune() {
  const limit = Date.now() - SESSION_MINUTES * 60 * 1000;
  for (const [token, entry] of pending) if (entry.createdAt < limit) pending.delete(token);
}

export default function register(app) {
  const guard = [requireAuth, requirePermission('inventory')];
  const limiter = rateLimit({ windowMs: 60 * 1000, max: 20 });

  app.get('/api/import/template', ...guard, (req, res) => {
    const buffer = buildTemplate(req.data);
    res.setHeader('Content-Type', XLSX_MIME);
    res.setHeader('Content-Disposition', `attachment; filename="plantilla-${req.data.settings.business_mode}.xlsx"`);
    res.end(buffer);
  });

  app.post('/api/import/validate', limiter, requireAuth, requirePermission('inventory'), RAW_XLSX, (req, res) => {
    if (!Buffer.isBuffer(req.body) || !req.body.length) return res.status(400).json({ error: 'Sube un archivo Excel (.xlsx)' });
    try {
      prune();
      const sheets = parseUpload(req.body);
      const plan = buildPlan(req.data, sheets, 'create');
      const token = newToken();
      const mine = [...pending.entries()].filter(([, entry]) => entry.userId === req.user.id);
      while (mine.length >= 8) pending.delete(mine.shift()[0]);
      pending.set(token, { sheets, userId: req.user.id, createdAt: Date.now(), report: publicReport(plan) });
      res.json({ token, ...publicReport(plan) });
    } catch (error) {
      if (error instanceof XlsxError) return res.status(400).json({ error: error.message });
      sendError(res, error, error.status || 400);
    }
  });

  app.post('/api/import/commit', limiter, ...guard, (req, res) => {
    prune();
    const entry = pending.get(String(req.body.token || ''));
    if (!entry || entry.userId !== req.user.id) return res.status(404).json({ error: 'La validacion expiro. Vuelve a subir el archivo.' });
    const mode = req.body.mode === 'upsert' ? 'upsert' : 'create';
    try {
      // IMPORTANTE: se vuelve a validar contra la base ACTUAL; otra caja pudo crear productos desde que se subio el archivo.
      const data = loadData();
      const plan = buildPlan(data, entry.sheets, mode);
      const backup = createBackup('respaldo-antes-de-importar');
      const result = applyPlan(data, plan, { mode, onlyValid: req.body.only_valid === true, updateStock: req.body.update_stock === true }, req.user.username);
      saveData(data);
      entry.result = result;
      entry.report = publicReport(plan, { result });
      res.json({ result, backup, control: plan.control, summary: plan.summary });
    } catch (error) {
      sendError(res, error, error.status || 400);
    }
  });

  app.get('/api/import/report/:token', ...guard, (req, res) => {
    const entry = pending.get(String(req.params.token));
    if (!entry || entry.userId !== req.user.id) return res.status(404).json({ error: 'Reporte no disponible' });
    res.setHeader('Content-Type', XLSX_MIME);
    res.setHeader('Content-Disposition', 'attachment; filename="reporte-importacion.xlsx"');
    res.end(buildReportWorkbook(entry.report, entry.result || null));
  });
}
