import fs from 'fs';
import path from 'path';
import { DATA_DIR, DATA_FILE, LEGACY_DATA_FILE, LAST_GOOD_FILE } from '../config.js';
import { baseData } from '../seed.js';
import { DataStoreError, PRIVATE_DIR, PRIVATE_FILE, readJsonFile, writeJsonAtomic } from './common.js';

function ensure() {
  fs.mkdirSync(DATA_DIR, { recursive: true, mode: PRIVATE_DIR });
  if (fs.existsSync(DATA_FILE)) return;
  if (fs.existsSync(LEGACY_DATA_FILE)) {
    fs.copyFileSync(LEGACY_DATA_FILE, DATA_FILE);
    fs.chmodSync(DATA_FILE, PRIVATE_FILE);
    console.log('[MIGRACION] data/papeleria.json copiado a data/tienda.json (el original no se modifica).');
    return;
  }
  const initial = baseData(process.env.GIRO || 'abarrotes');
  writeJsonAtomic(DATA_FILE, initial);
  writeJsonAtomic(LAST_GOOD_FILE, initial);
}

function recover(error) {
  console.error('[DATA_READ_ERROR] No se pudo leer la base de datos:', error.message);
  if (!fs.existsSync(LAST_GOOD_FILE)) throw new DataStoreError('No se pudo leer la base de datos', 'DATA_READ_ERROR', error);
  try {
    const recovered = readJsonFile(LAST_GOOD_FILE);
    try {
      if (fs.existsSync(DATA_FILE)) fs.copyFileSync(DATA_FILE, path.join(DATA_DIR, `tienda-corrupt-${new Date().toISOString().replace(/[:.]/g, '-')}.json`));
    } catch (copyError) {
      console.error('[DATA_RECOVERY_WARNING] No se pudo conservar copia corrupta:', copyError.message);
    }
    writeJsonAtomic(DATA_FILE, recovered);
    console.error('[DATA_RECOVERED] Se recupero la base desde tienda.last-good.json');
    return recovered;
  } catch (recoveryError) {
    console.error('[DATA_RECOVERY_FAILED]', recoveryError.message);
    throw new DataStoreError('No se pudo leer la base de datos', 'DATA_READ_ERROR', error);
  }
}

export const jsonBackend = {
  name: 'json',
  read() {
    ensure();
    try {
      const data = readJsonFile(DATA_FILE);
      if (!fs.existsSync(LAST_GOOD_FILE)) writeJsonAtomic(LAST_GOOD_FILE, data);
      return data;
    } catch (error) {
      return recover(error);
    }
  },
  write(data) {
    writeJsonAtomic(DATA_FILE, data);
    writeJsonAtomic(LAST_GOOD_FILE, data);
  },
  snapshot() {
    return false;
  },
  rawFiles() {
    return [DATA_FILE];
  }
};
