import { permissionsByRole, SESSION_COOKIE, COOKIE_SECURE, SESSION_ABSOLUTE_HOURS } from './config.js';
import { loadData, saveData, DataStoreError } from './store.js';
import { findSession, parseCookies, sanitizeValue } from './security.js';
import { giroProfile, profileForClient } from './giros.js';

export function publicUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    name: user.name,
    username: user.username,
    role: user.role,
    theme: user.theme || 'light',
    must_change_password: user.must_change_password === true,
    permissions: permissionsByRole[user.role] || []
  };
}

export function publicSettings(settings) {
  return {
    business_name: settings.business_name,
    business_mode: settings.business_mode,
    default_credit_limit: settings.default_credit_limit,
    cash_withdraw_limit: settings.cash_withdraw_limit,
    ...profileForClient(settings.business_mode)
  };
}

export function sendError(res, error, status = 400) {
  if (error instanceof DataStoreError) return res.status(500).json({ error: 'Error interno del servidor', code: error.code });
  return res.status(status).json({ error: error.message });
}

const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "style-src-attr 'unsafe-inline'",
  "img-src 'self' data:",
  "connect-src 'self'",
  "font-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'"
].join('; ');

export function securityHeaders(req, res, next) {
  res.setHeader('Content-Security-Policy', CSP);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=(), payment=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  if (COOKIE_SECURE) res.setHeader('Strict-Transport-Security', 'max-age=15552000');
  if (req.url.startsWith('/api')) res.setHeader('Cache-Control', 'no-store');
  next();
}

// IMPORTANTE: sin este encabezado y el Origin, otra pagina web podria ejecutar acciones usando la sesion del usuario (CSRF).
export function csrfGuard(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.headers.origin;
  if (origin) {
    let host = '';
    try { host = new URL(origin).host; } catch (_e) { host = ''; }
    if (host !== req.headers.host) return res.status(403).json({ error: 'Origen no permitido', code: 'BAD_ORIGIN' });
  }
  if (req.headers['x-requested-with'] !== 'tienda') return res.status(403).json({ error: 'Solicitud no permitida', code: 'BAD_REQUEST_SOURCE' });
  next();
}

export function sanitizeBody(req, res, next) {
  try {
    if (req.body && typeof req.body === 'object') req.body = sanitizeValue(req.body);
    next();
  } catch (error) {
    res.status(400).json({ error: error.message, code: 'INVALID_BODY' });
  }
}

export function sessionCookie(token) {
  const maxAge = SESSION_ABSOLUTE_HOURS * 3600;
  return `${SESSION_COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${COOKIE_SECURE ? '; Secure' : ''}`;
}

export const clearSessionCookie = () => `${SESSION_COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${COOKIE_SECURE ? '; Secure' : ''}`;

export const tokenFromRequest = (req) => parseCookies(req.headers.cookie)[SESSION_COOKIE] || '';

const ALLOWED_WHILE_PASSWORD_PENDING = new Set(['/api/bootstrap', '/api/logout', '/api/profile/password']);

export function requireAuth(req, res, next) {
  const data = loadData();
  const auth = findSession(data, tokenFromRequest(req));
  if (!auth || auth.expired) {
    if (auth?.expired) saveData(data);
    res.setHeader('Set-Cookie', clearSessionCookie());
    return res.status(401).json({ error: 'Inicia sesion para continuar', code: 'UNAUTHENTICATED' });
  }
  if (Date.now() - Date.parse(auth.session.last_seen_at || 0) > 60 * 1000) {
    auth.session.last_seen_at = new Date().toISOString();
    saveData(data);
  }
  const path = req.originalUrl.split('?')[0];
  if (auth.user.must_change_password && !ALLOWED_WHILE_PASSWORD_PENDING.has(path)) {
    return res.status(403).json({ error: 'Debes cambiar tu contrasena antes de continuar', code: 'PASSWORD_CHANGE_REQUIRED' });
  }
  req.data = data;
  req.user = auth.user;
  req.session = auth.session;
  next();
}

export function requireModule(name) {
  return (req, res, next) => {
    if (!giroProfile(req.data.settings.business_mode).modules[name]) return res.status(404).json({ error: 'Esta funcion no esta disponible en este giro', code: 'MODULE_OFF' });
    next();
  };
}

export function requirePermission(permission) {
  return (req, res, next) => {
    const allowed = permissionsByRole[req.user.role] || [];
    if (!allowed.includes(permission)) return res.status(403).json({ error: 'Tu usuario no tiene permiso para esta accion' });
    next();
  };
}
