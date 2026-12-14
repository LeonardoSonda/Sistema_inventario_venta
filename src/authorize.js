import { permissionsByRole } from './config.js';
import { verifyPassword, loginKey, loginLockRemaining, registerLoginFailure, clearLoginFailures } from './security.js';

export const canApprove = (user) => Boolean(permissionsByRole[user?.role]?.includes('inventory'));

// IMPORTANTE: las autorizaciones del dueno (devoluciones, fiado sobre limite, salidas grandes de caja) pasan por aqui; tienen limite de intentos para que un cajero no pueda adivinar la contrasena del dueno.
export function findSupervisor(data, body, ip) {
  const username = String(body.supervisor_username || '').trim().toLowerCase();
  if (!username) return null;
  const key = loginKey(ip, `sup:${username}`);
  if (loginLockRemaining(key) > 0) {
    throw Object.assign(new Error('Demasiados intentos de autorizacion. Espera unos minutos.'), { status: 429 });
  }
  const candidate = data.users.find((user) => user.active && user.username.toLowerCase() === username);
  const valid = candidate && canApprove(candidate) && verifyPassword(String(body.supervisor_password || ''), candidate.password_hash);
  if (!valid) {
    registerLoginFailure(key);
    return null;
  }
  clearLoginFailures(key);
  return candidate;
}

export function approver(data, req) {
  if (canApprove(req.user)) return req.user;
  return findSupervisor(data, req.body, req.ip);
}
