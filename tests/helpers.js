import fs from 'fs';
import os from 'os';
import path from 'path';

export function tempDataDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tienda-test-'));
  process.env.DATA_DIR = dir;
  process.env.LOGIN_RATE_PER_MINUTE = '100000';
  process.env.API_RATE_PER_MINUTE = '100000';
  return dir;
}

export async function startServer() {
  const { createApp } = await import('../src/app.js');
  const app = createApp();
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  return { server, base };
}

export function client(base) {
  let cookie = '';
  async function call(method, url, body, extraHeaders = {}) {
    const headers = { 'Content-Type': 'application/json', 'X-Requested-With': 'tienda', ...extraHeaders };
    if (cookie) headers.Cookie = cookie;
    const response = await fetch(base + url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const set = response.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0].endsWith('=') ? '' : set.split(';')[0];
    const text = await response.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch (_e) { json = null; }
    return { status: response.status, json, text, headers: response.headers };
  }
  return {
    get: (url, h) => call('GET', url, undefined, h),
    post: (url, body, h) => call('POST', url, body ?? {}, h),
    patch: (url, body, h) => call('PATCH', url, body ?? {}, h),
    del: (url, h) => call('DELETE', url, undefined, h),
    raw: call,
    get cookie() { return cookie; }
  };
}

export function sessions(base, creds) {
  const NEW_PASS = 'Tostada-Frita-2026';
  return async function ready(role) {
    const open = async () => {
      const c = client(base);
      const res = await c.post('/api/login', { username: creds[role].username, password: creds[role].password });
      return { c, res };
    };
    const first = await open();
    if (first.res.json?.user?.must_change_password) {
      await first.c.post('/api/profile/password', { current_password: creds[role].password, new_password: NEW_PASS });
      creds[role].password = NEW_PASS;
    }
    return (await open()).c;
  };
}

export async function rawStoreText() {
  const { storageRawFiles } = await import('../src/store.js');
  return storageRawFiles().filter((file) => fs.existsSync(file)).map((file) => fs.readFileSync(file, 'latin1')).join('\n');
}
