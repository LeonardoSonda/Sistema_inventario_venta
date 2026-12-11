import crypto from 'crypto';
import {
  SESSION_ABSOLUTE_HOURS, SESSION_IDLE_MINUTES, MAX_SESSIONS_PER_USER,
  LOGIN_MAX_FAILS, LOGIN_LOCK_MINUTES
} from './config.js';

export const now = () => new Date().toISOString();

const SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 32, SCRYPT).toString('hex');
  return `scrypt:${salt}:${hash}`;
}

function safeEqualHex(a, b) {
  const x = Buffer.from(a, 'hex');
  const y = Buffer.from(b, 'hex');
  return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y);
}

export function verifyPassword(password, stored) {
  const parts = String(stored || '').split(':');
  try {
    if (parts[0] === 'scrypt' && parts.length === 3) {
      const hash = crypto.scryptSync(String(password), parts[1], 32, SCRYPT).toString('hex');
      return safeEqualHex(hash, parts[2]);
    }
    if (parts[0] === 'pbkdf2' && parts.length === 3) {
      const hash = crypto.pbkdf2Sync(String(password), parts[1], 120000, 32, 'sha256').toString('hex');
      return safeEqualHex(hash, parts[2]);
    }
  } catch (_error) {
    return false;
  }
  return false;
}

export const needsRehash = (stored) => !String(stored || '').startsWith('scrypt:');

// IMPORTANTE: hash falso para que un usuario inexistente tarde igual que una contrasena incorrecta (evita descubrir usuarios por tiempo).
const DUMMY_HASH = hashPassword(crypto.randomBytes(8).toString('hex'));
export const burnPasswordCheck = (password) => verifyPassword(password, DUMMY_HASH);

const COMMON = new Set(['12345678', '123456789', 'password', 'contrasena', 'qwerty123', 'dueno123', 'empleado123', 'admin123', 'abarrotes', 'papeleria', '11111111', 'abcd1234', 'password1']);

export function passwordProblem(password, username = '') {
  const value = String(password || '');
  if (value.length < 8) return 'La contrasena debe tener al menos 8 caracteres';
  if (value.length > 128) return 'La contrasena es demasiado larga';
  if (!/[A-Za-z]/.test(value) || !/\d/.test(value)) return 'La contrasena debe tener letras y numeros';
  if (COMMON.has(value.toLowerCase())) return 'Esa contrasena es muy comun. Elige otra';
  if (username && value.toLowerCase().includes(String(username).toLowerCase()) && String(username).length >= 3) return 'La contrasena no debe contener el usuario';
  return null;
}

const ALPHABET = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function randomPassword(length = 14) {
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i += 1) out += ALPHABET[bytes[i] % ALPHABET.length];
  return `${out}7`;
}

// IMPORTANTE: el token de sesion nunca se guarda en claro; solo su hash. No cambiar esto.
export const sha256 = (value) => crypto.createHash('sha256').update(String(value)).digest('hex');

export function createSession(data, user, nextId, meta = {}) {
  const token = crypto.randomBytes(32).toString('hex');
  const created = Date.now();
  const mine = data.sessions.filter((s) => s.user_id === user.id && s.active).sort((a, b) => a.created_at.localeCompare(b.created_at));
  while (mine.length >= MAX_SESSIONS_PER_USER) mine.shift().active = false;
  data.sessions.push({
    id: nextId(data, 'sessions'),
    token_hash: sha256(token),
    user_id: user.id,
    active: true,
    created_at: new Date(created).toISOString(),
    last_seen_at: new Date(created).toISOString(),
    expires_at: new Date(created + SESSION_ABSOLUTE_HOURS * 3600 * 1000).toISOString(),
    ip: meta.ip || null
  });
  return token;
}

export function findSession(data, token) {
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  const hash = sha256(token);
  const session = data.sessions.find((s) => s.active && s.token_hash && safeEqualHex(s.token_hash, hash));
  if (!session) return null;
  const nowMs = Date.now();
  const idleOk = nowMs - Date.parse(session.last_seen_at || session.created_at) < SESSION_IDLE_MINUTES * 60 * 1000;
  if (!idleOk || nowMs > Date.parse(session.expires_at)) {
    session.active = false;
    return { expired: true, session };
  }
  const user = data.users.find((u) => u.id === session.user_id && u.active);
  return user ? { session, user } : null;
}

export function pruneSessions(data) {
  const cutoff = Date.now() - 7 * 24 * 3600 * 1000;
  data.sessions = data.sessions.filter((s) => s.active || Date.parse(s.created_at) > cutoff);
}

export function revokeUserSessions(data, userId, exceptId = null) {
  for (const session of data.sessions) {
    if (session.user_id === userId && session.id !== exceptId) session.active = false;
  }
}

const attempts = new Map();

export function loginKey(ip, username) {
  return `${ip || '?'}|${String(username || '').toLowerCase().slice(0, 64)}`;
}

export function loginLockRemaining(key) {
  const entry = attempts.get(key);
  if (!entry?.lockedUntil) return 0;
  const left = entry.lockedUntil - Date.now();
  if (left <= 0) { attempts.delete(key); return 0; }
  return Math.ceil(left / 1000);
}

export function registerLoginFailure(key) {
  const entry = attempts.get(key) || { fails: 0, lockedUntil: 0 };
  entry.fails += 1;
  if (entry.fails >= LOGIN_MAX_FAILS) entry.lockedUntil = Date.now() + LOGIN_LOCK_MINUTES * 60 * 1000;
  attempts.set(key, entry);
  if (attempts.size > 5000) attempts.delete(attempts.keys().next().value);
}

export const clearLoginFailures = (key) => attempts.delete(key);
export const _resetLoginAttempts = () => attempts.clear();

export function rateLimit({ windowMs, max }) {
  const hits = new Map();
  const timer = setInterval(() => hits.clear(), windowMs);
  timer.unref?.();
  return (req, res, next) => {
    const key = req.ip || req.socket?.remoteAddress || '?';
    const count = (hits.get(key) || 0) + 1;
    hits.set(key, count);
    if (count > max) {
      res.setHeader('Retry-After', String(Math.ceil(windowMs / 1000)));
      return res.status(429).json({ error: 'Demasiadas solicitudes. Espera un momento.', code: 'RATE_LIMITED' });
    }
    next();
  };
}

export function parseCookies(header = '') {
  const out = {};
  for (const part of String(header).split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    const key = part.slice(0, index).trim();
    if (!key) continue;
    try { out[key] = decodeURIComponent(part.slice(index + 1).trim()); } catch (_e) { out[key] = ''; }
  }
  return out;
}

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function sanitizeValue(value, depth = 0) {
  if (depth > 8) throw new Error('Datos demasiado anidados');
  if (typeof value === 'string') {
    if (value.length > 2000) throw new Error('Un texto es demasiado largo');
    return value.replace(/\u0000/g, '');
  }
  if (Array.isArray(value)) {
    if (value.length > 1000) throw new Error('Demasiados elementos en la solicitud');
    return value.map((item) => sanitizeValue(item, depth + 1));
  }
  if (value && typeof value === 'object') {
    const clean = {};
    for (const [key, item] of Object.entries(value)) {
      if (FORBIDDEN_KEYS.has(key)) throw new Error('Solicitud no valida');
      clean[key] = sanitizeValue(item, depth + 1);
    }
    return clean;
  }
  return value;
}
