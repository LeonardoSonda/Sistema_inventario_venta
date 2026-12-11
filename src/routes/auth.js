import { loadData, saveData, nextId } from '../store.js';
import {
  now, verifyPassword, hashPassword, needsRehash, burnPasswordCheck, passwordProblem, createSession, pruneSessions,
  revokeUserSessions, loginKey, loginLockRemaining, registerLoginFailure, clearLoginFailures
} from '../security.js';
import {
  requireAuth, requirePermission, publicUser, publicSettings, sessionCookie, clearSessionCookie, tokenFromRequest
} from '../middleware.js';
import { activePromotions, currentRegister, logActivity, promotionView } from '../domain.js';
import { findSession } from '../security.js';

export default function register(app) {
  app.post('/api/login', (req, res) => {
    const data = loadData();
    const username = String(req.body.username || '').trim().toLowerCase().slice(0, 64);
    const password = String(req.body.password || '').slice(0, 200);
    const key = loginKey(req.ip, username);

    const wait = loginLockRemaining(key);
    if (wait > 0) {
      res.setHeader('Retry-After', String(wait));
      return res.status(429).json({ error: `Demasiados intentos. Intenta de nuevo en ${Math.ceil(wait / 60)} min.`, code: 'LOGIN_LOCKED' });
    }

    const user = data.users.find((item) => item.username.toLowerCase() === username && item.active);
    const valid = user ? verifyPassword(password, user.password_hash) : burnPasswordCheck(password) && false;
    if (!user || !valid) {
      registerLoginFailure(key);
      if (user) {
        logActivity(data, user.username, 'login_fallido', 'Intento de acceso con contrasena incorrecta', { ip: req.ip });
        saveData(data);
      }
      return res.status(401).json({ error: 'Usuario o contrasena incorrectos' });
    }

    clearLoginFailures(key);
    if (needsRehash(user.password_hash)) user.password_hash = hashPassword(password);
    const token = createSession(data, user, nextId, { ip: req.ip });
    pruneSessions(data);
    user.last_access = now();
    logActivity(data, user.username, 'login', 'Inicio de sesion', { ip: req.ip });
    saveData(data);
    res.setHeader('Set-Cookie', sessionCookie(token));
    res.json({ user: publicUser(user) });
  });

  app.post('/api/logout', (req, res) => {
    const data = loadData();
    const auth = findSession(data, tokenFromRequest(req));
    if (auth?.session) {
      auth.session.active = false;
      saveData(data);
    }
    res.setHeader('Set-Cookie', clearSessionCookie());
    res.status(204).end();
  });

  app.get('/api/bootstrap', requireAuth, (req, res) => {
    const data = req.data;
    res.json({
      settings: publicSettings(data.settings),
      user: publicUser(req.user),
      register: currentRegister(data),
      categories: data.categories.filter((category) => category.active).sort((a, b) => a.name.localeCompare(b.name)),
      suppliers: data.suppliers.filter((supplier) => supplier.active).sort((a, b) => a.name.localeCompare(b.name)),
      promotions: activePromotions(data).map(promotionView)
    });
  });

  app.patch('/api/profile', requireAuth, requirePermission('profile'), (req, res) => {
    const name = String(req.body.name || '').trim().slice(0, 80);
    const theme = req.body.theme === 'dark' ? 'dark' : 'light';
    if (!name) return res.status(400).json({ error: 'El nombre es obligatorio' });
    req.user.name = name;
    req.user.theme = theme;
    saveData(req.data);
    res.json(publicUser(req.user));
  });

  app.post('/api/profile/password', requireAuth, requirePermission('profile'), (req, res) => {
    const currentPassword = String(req.body.current_password || '');
    const newPassword = String(req.body.new_password || '');
    if (!verifyPassword(currentPassword, req.user.password_hash)) return res.status(400).json({ error: 'La contrasena actual no coincide' });
    const problem = passwordProblem(newPassword, req.user.username);
    if (problem) return res.status(400).json({ error: problem });
    if (newPassword === currentPassword) return res.status(400).json({ error: 'La nueva contrasena debe ser diferente a la actual' });
    req.user.password_hash = hashPassword(newPassword);
    req.user.must_change_password = false;
    revokeUserSessions(req.data, req.user.id);
    logActivity(req.data, req.user.username, 'cambio_contrasena', 'Cambio su contrasena', {});
    saveData(req.data);
    res.setHeader('Set-Cookie', clearSessionCookie());
    res.status(204).end();
  });
}
