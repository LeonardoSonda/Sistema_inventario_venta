import fs from 'fs';
import { createApp } from './src/app.js';
import { HOST, PORT, DATA_DIR, BACKUPS_DIR, CREDENTIALS_FILE } from './src/config.js';
import { provisionUsers, storageName } from './src/store.js';
import { createBackup, createFullBackup } from './src/routes/admin.js';

const created = provisionUsers();
if (created.length) {
  console.log('\n================ CREDENCIALES INICIALES (se muestran UNA sola vez) ================');
  for (const row of created) console.log(`  ${row.role.padEnd(10)} usuario: ${row.username.padEnd(12)} contrasena: ${row.password}`);
  console.log(`  Tambien quedaron en: ${CREDENTIALS_FILE}`);
  console.log('  Cada usuario debe cambiar su contrasena al entrar. Borra ese archivo despues.');
  console.log('====================================================================================\n');
}

function autoBackup() {
  try {
    const files = fs.existsSync(BACKUPS_DIR) ? fs.readdirSync(BACKUPS_DIR).filter((f) => f.startsWith('respaldo-auto-')).sort() : [];
    const last = files.length ? fs.statSync(`${BACKUPS_DIR}/${files[files.length - 1]}`).mtimeMs : 0;
    if (Date.now() - last > 20 * 3600 * 1000) {
      console.log(`Respaldo automatico: ${createBackup('respaldo-auto')}`);
      const full = createFullBackup();
      if (full) console.log(`Copia completa de la base: ${full}`);
    }
  } catch (error) {
    console.error('[AUTO_BACKUP_ERROR]', error.message);
  }
}
autoBackup();
setInterval(autoBackup, 24 * 3600 * 1000).unref();

const app = createApp();
app.listen(PORT, HOST, () => {
  console.log(`Tienda lista en http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`);
  if (HOST === '0.0.0.0') console.log('AVISO: escuchando en toda la red local. Usa HTTPS/COOKIE_SECURE=1 si sales a internet.');
  console.log(`Datos guardados en ${DATA_DIR} (motor: ${storageName()})`);
  if (storageName() === 'json') console.log('AVISO: este Node no incluye SQLite; usando archivo JSON. Actualiza a Node 22.13 o superior para usar SQLite.');
});
