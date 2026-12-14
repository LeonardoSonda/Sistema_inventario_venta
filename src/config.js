import path from 'path';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));

export const ROOT = path.resolve(here, '..');
export const PUBLIC_DIR = path.join(ROOT, 'public');
export const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(ROOT, 'data');
export const DATA_FILE = path.join(DATA_DIR, 'tienda.json');
export const LEGACY_DATA_FILE = path.join(DATA_DIR, 'papeleria.json');
export const DB_FILE = path.join(DATA_DIR, 'tienda.db');
export const LAST_GOOD_FILE = path.join(DATA_DIR, 'tienda.last-good.json');
export const IMAGES_DIR = path.join(DATA_DIR, 'images');
export const BACKUPS_DIR = path.join(DATA_DIR, 'backups');
export const CREDENTIALS_FILE = path.join(DATA_DIR, 'CREDENCIALES-INICIALES.txt');

// IMPORTANTE: por defecto solo escucha en esta computadora. Para la red local usar HOST=0.0.0.0 (y HTTPS si sale a internet).
export const HOST = process.env.HOST || '127.0.0.1';
export const PORT = Number(process.env.PORT || 5173);
export const TRUST_PROXY = process.env.TRUST_PROXY === '1';
export const IS_PROD = process.env.NODE_ENV === 'production';
export const COOKIE_SECURE = process.env.COOKIE_SECURE === '1';

export const BODY_LIMIT = '256kb';
export const SESSION_COOKIE = 'tienda_sid';
export const SESSION_ABSOLUTE_HOURS = Number(process.env.SESSION_HOURS || 12);
export const SESSION_IDLE_MINUTES = Number(process.env.SESSION_IDLE_MINUTES || 240);
export const MAX_SESSIONS_PER_USER = 5;

export const LOGIN_MAX_FAILS = 5;
export const LOGIN_LOCK_MINUTES = 15;
export const LOGIN_RATE_PER_MINUTE = Number(process.env.LOGIN_RATE_PER_MINUTE || 30);
export const API_RATE_PER_MINUTE = Number(process.env.API_RATE_PER_MINUTE || 600);

export const BACKUPS_TO_KEEP = 30;
export const FULL_SNAPSHOTS_TO_KEEP = 7;
export const OFFLINE_MAX_AGE_DAYS = 7;
export const MAX_IMAGE_BYTES = 200 * 1024;
export const CATALOG_TIMEOUT_MS = 6000;
export const CATALOG_CACHE_HOURS = 24;

export const ROLES = ['superadmin', 'dueno', 'empleado'];

export const permissionsByRole = {
  superadmin: ['pos', 'inventory', 'cash', 'dashboard', 'users', 'profile', 'power', 'system', 'production'],
  dueno: ['pos', 'inventory', 'cash', 'dashboard', 'users', 'profile', 'power', 'production'],
  empleado: ['pos', 'cash', 'profile', 'power', 'production']
};
