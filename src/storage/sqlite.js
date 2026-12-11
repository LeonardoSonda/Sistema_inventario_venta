import fs from 'fs';
import { DATA_DIR, DATA_FILE, LEGACY_DATA_FILE, DB_FILE } from '../config.js';
import { baseData } from '../seed.js';
import { DataStoreError, PRIVATE_DIR, PRIVATE_FILE, TABLES, readJsonFile } from './common.js';

const SNAPSHOT = Symbol('snapshot');
const SCHEMA_VERSION = '3';

const INDEXES = [
  'CREATE UNIQUE INDEX IF NOT EXISTS ux_users_username ON users(json_extract(doc, \'$.username\'))',
  'CREATE INDEX IF NOT EXISTS ix_sessions_token ON sessions(json_extract(doc, \'$.token_hash\'))',
  'CREATE INDEX IF NOT EXISTS ix_products_code ON products(json_extract(doc, \'$.internal_code\'))',
  'CREATE INDEX IF NOT EXISTS ix_sales_created ON sales(json_extract(doc, \'$.created_at\'))',
  'CREATE INDEX IF NOT EXISTS ix_sale_items_sale ON sale_items(json_extract(doc, \'$.sale_id\'))',
  'CREATE INDEX IF NOT EXISTS ix_movements_product ON inventory_movements(json_extract(doc, \'$.product_id\'))',
  'CREATE INDEX IF NOT EXISTS ix_lots_product ON stock_lots(json_extract(doc, \'$.product_id\'))',
  'CREATE INDEX IF NOT EXISTS ix_activity_created ON activity_logs(json_extract(doc, \'$.created_at\'))'
];

export async function loadSqliteModule() {
  const original = process.emitWarning;
  process.emitWarning = (warning, ...args) => (String(warning?.message || warning).includes('SQLite') ? undefined : original.call(process, warning, ...args));
  try {
    return (await import('node:sqlite')).DatabaseSync;
  } catch (_error) {
    return null;
  } finally {
    process.emitWarning = original;
  }
}

export function createSqliteBackend(DatabaseSync) {
  let db = null;
  const statements = new Map();

  const stmt = (sql) => {
    if (!statements.has(sql)) statements.set(sql, db.prepare(sql));
    return statements.get(sql);
  };

  const transaction = (work) => {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = work();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      try { db.exec('ROLLBACK'); } catch (_e) { /* sin accion */ }
      throw error;
    }
  };

  function writeAll(data) {
    const snapshot = { tables: {}, settings: JSON.stringify(data.settings || {}), counters: JSON.stringify(data.counters || {}) };
    for (const table of TABLES) {
      stmt(`DELETE FROM ${table}`).run();
      const known = new Map();
      for (const row of data[table] || []) {
        const doc = JSON.stringify(row);
        stmt(`INSERT INTO ${table}(id, doc) VALUES(?, ?)`).run(row.id, doc);
        known.set(row.id, doc);
      }
      snapshot.tables[table] = known;
    }
    stmt('INSERT INTO meta(key, value) VALUES(\'settings\', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(snapshot.settings);
    stmt('INSERT INTO meta(key, value) VALUES(\'counters\', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(snapshot.counters);
    return snapshot;
  }

  function importJson(raw) {
    for (const table of TABLES) {
      raw[table] ||= [];
      let next = 1;
      for (const row of raw[table]) if (Number.isInteger(row.id)) next = Math.max(next, row.id + 1);
      for (const row of raw[table]) if (!Number.isInteger(row.id)) row.id = next++;
    }
    transaction(() => writeAll(raw));
    const imported = Object.fromEntries(TABLES.map((table) => [table, stmt(`SELECT COUNT(*) AS n FROM ${table}`).get().n]));
    for (const table of TABLES) {
      if (imported[table] !== raw[table].length) throw new DataStoreError(`La migracion a SQLite no coincide en ${table}`, 'MIGRATION_MISMATCH');
    }
    return imported;
  }

  function open() {
    if (db) return;
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: PRIVATE_DIR });
    const isNew = !fs.existsSync(DB_FILE);
    db = new DatabaseSync(DB_FILE);
    try { fs.chmodSync(DB_FILE, PRIVATE_FILE); } catch (_e) { /* sin accion */ }
    db.exec('PRAGMA journal_mode = WAL');
    db.exec('PRAGMA synchronous = NORMAL');
    db.exec('PRAGMA busy_timeout = 5000');
    db.exec('CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY, value TEXT NOT NULL)');
    for (const table of TABLES) db.exec(`CREATE TABLE IF NOT EXISTS ${table}(id INTEGER PRIMARY KEY, doc TEXT NOT NULL)`);
    for (const sql of INDEXES) db.exec(sql);
    stmt('INSERT INTO meta(key, value) VALUES(\'schema_version\', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(SCHEMA_VERSION);
    try { fs.chmodSync(DB_FILE, PRIVATE_FILE); } catch (_e) { /* sin accion */ }

    const check = db.prepare('PRAGMA quick_check').get();
    if (Object.values(check)[0] !== 'ok') throw new DataStoreError('La base de datos esta danada. Restaura un respaldo de data/backups.', 'DB_CORRUPT');

    const empty = stmt('SELECT COUNT(*) AS n FROM meta WHERE key = \'settings\'').get().n === 0;
    if (!isNew || !empty) return;
    const source = [DATA_FILE, LEGACY_DATA_FILE].find((file) => fs.existsSync(file));
    if (source) {
      const counts = importJson(readJsonFile(source));
      const archived = `${source}.migrado-${new Date().toISOString().slice(0, 10)}`;
      fs.renameSync(source, archived);
      try { fs.chmodSync(archived, PRIVATE_FILE); } catch (_e) { /* sin accion */ }
      console.log(`[MIGRACION] ${source} importado a SQLite (${counts.products} productos, ${counts.sales} ventas). Copia conservada en ${archived}`);
    } else {
      transaction(() => writeAll(baseData(process.env.GIRO || 'abarrotes')));
    }
  }

  return {
    name: 'sqlite',
    read() {
      try {
        open();
        const data = { settings: {}, counters: {} };
        const snapshot = { tables: {}, settings: '{}', counters: '{}' };
        for (const row of stmt('SELECT key, value FROM meta').all()) {
          if (row.key === 'settings' || row.key === 'counters') {
            data[row.key] = JSON.parse(row.value);
            snapshot[row.key] = row.value;
          }
        }
        for (const table of TABLES) {
          const known = new Map();
          data[table] = stmt(`SELECT id, doc FROM ${table} ORDER BY id`).all().map((row) => {
            known.set(row.id, row.doc);
            return JSON.parse(row.doc);
          });
          snapshot.tables[table] = known;
        }
        Object.defineProperty(data, SNAPSHOT, { value: snapshot, writable: true, enumerable: false });
        return data;
      } catch (error) {
        if (error instanceof DataStoreError) throw error;
        throw new DataStoreError('No se pudo leer la base de datos', 'DATA_READ_ERROR', error);
      }
    },
    write(data) {
      try {
        open();
        if (!data[SNAPSHOT]) {
          const snapshot = transaction(() => writeAll(data));
          Object.defineProperty(data, SNAPSHOT, { value: snapshot, writable: true, enumerable: false });
          return;
        }
        const previous = data[SNAPSHOT];
        const next = { tables: {}, settings: JSON.stringify(data.settings), counters: JSON.stringify(data.counters) };
        transaction(() => {
          for (const table of TABLES) {
            const known = previous.tables[table];
            const current = new Map();
            for (const row of data[table]) {
              const doc = JSON.stringify(row);
              current.set(row.id, doc);
              if (known.get(row.id) !== doc) {
                stmt(`INSERT INTO ${table}(id, doc) VALUES(?, ?) ON CONFLICT(id) DO UPDATE SET doc = excluded.doc`).run(row.id, doc);
              }
            }
            for (const id of known.keys()) if (!current.has(id)) stmt(`DELETE FROM ${table} WHERE id = ?`).run(id);
            next.tables[table] = current;
          }
          if (next.settings !== previous.settings) stmt('INSERT INTO meta(key, value) VALUES(\'settings\', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(next.settings);
          if (next.counters !== previous.counters) stmt('INSERT INTO meta(key, value) VALUES(\'counters\', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(next.counters);
        });
        data[SNAPSHOT] = next;
      } catch (error) {
        throw new DataStoreError('No se pudieron guardar los datos', 'DATA_WRITE_ERROR', error);
      }
    },
    snapshot(destination) {
      open();
      db.exec(`VACUUM INTO '${destination.replace(/'/g, "''")}'`);
      try { fs.chmodSync(destination, PRIVATE_FILE); } catch (_e) { /* sin accion */ }
      return true;
    },
    rawFiles() {
      return [DB_FILE, `${DB_FILE}-wal`];
    }
  };
}
