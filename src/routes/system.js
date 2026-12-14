import { saveData } from '../store.js';
import { verifyPassword } from '../security.js';
import { requireAuth, requirePermission, publicSettings } from '../middleware.js';
import { logActivity } from '../domain.js';
import { GIROS, GIRO_IDS, giroProfile } from '../giros.js';
import { loadGiroCatalog } from '../seed.js';

// IMPORTANTE: todo en este archivo es exclusivo del superadmin (permiso 'system'). Aqui vive el cambio y bloqueo del giro.
export default function register(app) {
  const guard = [requireAuth, requirePermission('system')];

  app.get('/api/system', ...guard, (req, res) => {
    res.json({
      settings: { ...publicSettings(req.data.settings), giro_locked: req.data.settings.giro_locked },
      giros: GIRO_IDS.map((id) => ({ id, label: GIROS[id].label, default_business_name: GIROS[id].default_business_name })),
      has_sales: req.data.sales.length > 0
    });
  });

  app.post('/api/system/giro', ...guard, (req, res) => {
    const data = req.data;
    const mode = String(req.body.business_mode || '');
    if (!GIRO_IDS.includes(mode)) return res.status(400).json({ error: 'Giro no valido' });
    if (!verifyPassword(String(req.body.password || ''), req.user.password_hash)) return res.status(400).json({ error: 'Tu contrasena no coincide' });
    if (data.settings.giro_locked) return res.status(423).json({ error: 'El giro esta bloqueado. Desbloquealo primero.', code: 'GIRO_LOCKED' });
    const previous = data.settings.business_mode;
    data.settings.business_mode = mode;
    const businessName = String(req.body.business_name || '').trim().slice(0, 80);
    data.settings.business_name = businessName || giroProfile(mode).default_business_name;
    let added = { addedCategories: 0, addedProducts: 0 };
    if (req.body.load_starter_catalog === true) {
      added = loadGiroCatalog(data, mode, { withProducts: req.body.with_products !== false, username: req.user.username });
      Object.assign(data.settings, giroProfile(mode).default_settings || {});
    }
    if (req.body.lock === true) data.settings.giro_locked = true;
    logActivity(data, req.user.username, 'giro_cambiado', `Giro ${previous} -> ${mode}`, { previous, mode, ...added });
    saveData(data);
    res.json({ settings: { ...publicSettings(data.settings), giro_locked: data.settings.giro_locked }, ...added });
  });

  app.post('/api/system/business-name', ...guard, (req, res) => {
    const name = String(req.body.business_name || '').trim().slice(0, 80);
    if (name.length < 2) return res.status(400).json({ error: 'El nombre del negocio debe tener al menos 2 caracteres' });
    req.data.settings.business_name = name;
    logActivity(req.data, req.user.username, 'nombre_negocio', `Cambio el nombre del negocio a ${name}`, {});
    saveData(req.data);
    res.json({ settings: { ...publicSettings(req.data.settings), giro_locked: req.data.settings.giro_locked } });
  });

  app.post('/api/system/giro-lock', ...guard, (req, res) => {
    if (!verifyPassword(String(req.body.password || ''), req.user.password_hash)) return res.status(400).json({ error: 'Tu contrasena no coincide' });
    req.data.settings.giro_locked = req.body.locked === true;
    logActivity(req.data, req.user.username, req.data.settings.giro_locked ? 'giro_bloqueado' : 'giro_desbloqueado', 'Cambio el bloqueo del giro', {});
    saveData(req.data);
    res.json({ giro_locked: req.data.settings.giro_locked });
  });
}
