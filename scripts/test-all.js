import { spawnSync } from 'child_process';

const engines = ['sqlite', 'json'];
let failed = false;
for (const engine of engines) {
  console.log(`\n=== Pruebas con motor ${engine} ===`);
  const result = spawnSync(process.execPath, ['--test'], { stdio: 'inherit', env: { ...process.env, STORAGE: engine } });
  if (result.status !== 0) failed = true;
}
process.exit(failed ? 1 : 0);
