import fs from 'fs';
import path from 'path';
import { BACKUPS_DIR, BACKUPS_TO_KEEP, FULL_SNAPSHOTS_TO_KEEP } from '../config.js';
import { loadData, saveData, normalizeData, writeJsonAtomic, createFullSnapshot } from '../store.js';
import { verifyPassword } from '../security.js';
import { requireAuth, requirePermission, sendError } from '../middleware.js';
import { dashboardPayload, logActivity } from '../domain.js';
import { productionSummary } from '../production.js';

const SAFE_NAME = /^[A-Za-z0-9._-]+\.json$/;

// IMPORTANTE: los respaldos nunca llevan usuarios, contrasenas ni sesiones; restaurar conserva los usuarios y el giro actuales.
export function businessDataOnly(data) {
  const copy = JSON.parse(JSON.stringify(data));
  delete copy.users;
  delete copy.sessions;
  return copy;
}

export function createBackup(prefix = 'respaldo') {
  const data = loadData();
  fs.mkdirSync(BACKUPS_DIR, { recursive: true, mode: 0o700 });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const filename = `${prefix}-${stamp}.json`;
  writeJsonAtomic(path.join(BACKUPS_DIR, filename), businessDataOnly(data));
  pruneBackups();
  return filename;
}

export function createFullBackup() {
  fs.mkdirSync(BACKUPS_DIR, { recursive: true, mode: 0o700 });
  const name = `completo-${new Date().toISOString().replace(/[:.]/g, '-')}.db`;
  if (!createFullSnapshot(path.join(BACKUPS_DIR, name))) return null;
  const files = fs.readdirSync(BACKUPS_DIR).filter((f) => /^completo-.*\.db$/.test(f)).sort();
  while (files.length > FULL_SNAPSHOTS_TO_KEEP) fs.unlinkSync(path.join(BACKUPS_DIR, files.shift()));
  return name;
}

function pruneBackups() {
  const files = fs.readdirSync(BACKUPS_DIR).filter((f) => SAFE_NAME.test(f) && f.startsWith('respaldo-')).sort();
  while (files.length > BACKUPS_TO_KEEP) fs.unlinkSync(path.join(BACKUPS_DIR, files.shift()));
}

function backupPath(name) {
  const safe = path.basename(String(name || ''));
  if (!SAFE_NAME.test(safe)) return null;
  const file = path.join(BACKUPS_DIR, safe);
  return fs.existsSync(file) ? { safe, file } : null;
}

export default function register(app) {
  app.post('/api/backups', requireAuth, requirePermission('dashboard'), (req, res) => {
    const filename = createBackup('respaldo');
    logActivity(req.data, req.user.username, 'respaldo_creado', `Creo ${filename}`, {});
    saveData(req.data);
    res.status(201).json({ filename });
  });

  app.get('/api/backups', requireAuth, requirePermission('dashboard'), (_req, res) => {
    fs.mkdirSync(BACKUPS_DIR, { recursive: true, mode: 0o700 });
    const files = fs.readdirSync(BACKUPS_DIR).filter((file) => SAFE_NAME.test(file)).sort().reverse();
    res.json(files.map((filename) => ({ filename })));
  });

  app.get('/api/backups/:file', requireAuth, requirePermission('dashboard'), (req, res) => {
    const found = backupPath(req.params.file);
    if (!found) return res.status(404).json({ error: 'Respaldo no encontrado' });
    res.download(found.file, found.safe);
  });

  app.get('/api/backups/:file/preview', requireAuth, requirePermission('dashboard'), (req, res) => {
    const found = backupPath(req.params.file);
    if (!found) return res.status(404).json({ error: 'Respaldo no encontrado' });
    try {
      const backup = normalizeData(JSON.parse(fs.readFileSync(found.file, 'utf8')));
      res.json({
        filename: found.safe,
        business_name: backup.settings?.business_name || 'Negocio',
        products: backup.products.filter((row) => row.active !== false).length,
        sales: backup.sales.length,
        suppliers: backup.suppliers.filter((row) => row.active !== false).length,
        movements: backup.inventory_movements.length,
        created_at: fs.statSync(found.file).mtime.toISOString()
      });
    } catch (_error) {
      res.status(400).json({ error: 'El respaldo no se puede leer o esta danado' });
    }
  });

  app.post('/api/backups/:file/restore', requireAuth, requirePermission('dashboard'), (req, res) => {
    const found = backupPath(req.params.file);
    if (!found) return res.status(404).json({ error: 'Respaldo no encontrado' });
    if (req.body.confirm !== found.safe) return res.status(400).json({ error: 'Confirma la restauracion con el nombre exacto del respaldo' });
    if (!verifyPassword(String(req.body.password || ''), req.user.password_hash)) return res.status(400).json({ error: 'Tu contrasena no coincide' });
    try {
      const current = loadData();
      const replacement = normalizeData(JSON.parse(fs.readFileSync(found.file, 'utf8')));
      const autoName = createBackup('auto-antes-de-restaurar');
      replacement.users = current.users;
      replacement.sessions = [];
      replacement.settings = { ...replacement.settings, business_mode: current.settings.business_mode, giro_locked: current.settings.giro_locked };
      for (const table of ['users']) {
        replacement.counters[table] = current.counters[table];
      }
      logActivity(replacement, req.user.username, 'restauracion_respaldo', `Restauro respaldo ${found.safe}`, { backup: found.safe, auto_backup: autoName });
      saveData(replacement);
      res.json({ restored: found.safe, auto_backup: autoName });
    } catch (error) {
      sendError(res, error);
    }
  });

  app.get('/api/dashboard', requireAuth, requirePermission('dashboard'), (req, res) => {
    res.json({ ...dashboardPayload(req.data), production: productionSummary(req.data) });
  });
}
