import { createSqliteBackend, loadSqliteModule } from './sqlite.js';
import { jsonBackend } from './json.js';

const wanted = String(process.env.STORAGE || 'auto').toLowerCase();
const DatabaseSync = wanted === 'json' ? null : await loadSqliteModule();

if (wanted === 'sqlite' && !DatabaseSync) {
  throw new Error('STORAGE=sqlite necesita Node 22.13 o superior (node:sqlite). Actualiza Node o usa STORAGE=json.');
}

export const backend = DatabaseSync ? createSqliteBackend(DatabaseSync) : jsonBackend;
