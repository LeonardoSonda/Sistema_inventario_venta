import { saveData, nextId } from '../store.js';
import { now, hashPassword, passwordProblem, revokeUserSessions, verifyPassword } from '../security.js';
import { requireAuth, requirePermission } from '../middleware.js';
import { logActivity } from '../domain.js';

const USERNAME_RE = /^[a-z0-9._-]{3,32}$/;

// IMPORTANTE: el dueno solo administra empleados; el superadmin es invisible e intocable para los demas roles.
const canManage = (actor, target) => actor.role === 'superadmin' || (actor.role === 'dueno' && target.role === 'empleado');
const creatableRoles = (actor) => (actor.role === 'superadmin' ? ['superadmin', 'dueno', 'empleado'] : ['empleado']);

const view = (user) => ({
  id: user.id, name: user.name, username: user.username, role: user.role, active: user.active,
  must_change_password: user.must_change_password === true, last_access: user.last_access || null, created_at: user.created_at
});

const visibleTo = (actor, data) => data.users.filter((user) => actor.role === 'superadmin' || user.role !== 'superadmin');

export default function register(app) {
  app.get('/api/users', requireAuth, requirePermission('users'), (req, res) => {
    res.json({
      users: visibleTo(req.user, req.data).map(view),
      creatable_roles: creatableRoles(req.user)
    });
  });

  app.post('/api/users', requireAuth, requirePermission('users'), (req, res) => {
    const data = req.data;
    const name = String(req.body.name || '').trim().slice(0, 80);
    const username = String(req.body.username || '').trim().toLowerCase();
    const role = String(req.body.role || 'empleado');
    const password = String(req.body.password || '');
    if (!name) return res.status(400).json({ error: 'El nombre es obligatorio' });
    if (!USERNAME_RE.test(username)) return res.status(400).json({ error: 'Usuario de 3 a 32 caracteres: letras minusculas, numeros, punto, guion' });
    if (!creatableRoles(req.user).includes(role)) return res.status(403).json({ error: 'No puedes crear usuarios con ese rol' });
    if (data.users.some((user) => user.username.toLowerCase() === username)) return res.status(400).json({ error: 'Ese usuario ya existe' });
    const problem = passwordProblem(password, username);
    if (problem) return res.status(400).json({ error: problem });
    const user = {
      id: nextId(data, 'users'), name, username, role, password_hash: hashPassword(password), theme: 'light',
      active: true, must_change_password: true, last_access: null, created_at: now()
    };
    data.users.push(user);
    logActivity(data, req.user.username, 'usuario_creado', `Creo al usuario ${username} (${role})`, { user_id: user.id });
    saveData(data);
    res.status(201).json(view(user));
  });

  app.patch('/api/users/:id', requireAuth, requirePermission('users'), (req, res) => {
    const data = req.data;
    const target = data.users.find((user) => user.id === Number(req.params.id));
    if (!target || (target.role === 'superadmin' && req.user.role !== 'superadmin')) return res.status(404).json({ error: 'Usuario no encontrado' });
    if (!canManage(req.user, target)) return res.status(403).json({ error: 'No puedes modificar a este usuario' });
    if (target.id === req.user.id && (req.body.active === false || (req.body.role && req.body.role !== target.role))) {
      return res.status(400).json({ error: 'No puedes desactivarte ni cambiar tu propio rol' });
    }
    if (req.body.name !== undefined) {
      const name = String(req.body.name).trim().slice(0, 80);
      if (!name) return res.status(400).json({ error: 'El nombre es obligatorio' });
      target.name = name;
    }
    if (req.body.role !== undefined && req.body.role !== target.role) {
      if (!creatableRoles(req.user).includes(req.body.role)) return res.status(403).json({ error: 'No puedes asignar ese rol' });
      target.role = req.body.role;
      revokeUserSessions(data, target.id);
    }
    if (req.body.active !== undefined) {
      target.active = req.body.active === true;
      if (!target.active) revokeUserSessions(data, target.id);
    }
    if (!data.users.some((user) => user.role === 'superadmin' && user.active)) return res.status(400).json({ error: 'Debe quedar al menos un superadmin activo' });
    logActivity(data, req.user.username, 'usuario_editado', `Edito al usuario ${target.username}`, { user_id: target.id });
    saveData(data);
    res.json(view(target));
  });

  app.post('/api/users/:id/reset-password', requireAuth, requirePermission('users'), (req, res) => {
    const data = req.data;
    const target = data.users.find((user) => user.id === Number(req.params.id));
    if (!target || (target.role === 'superadmin' && req.user.role !== 'superadmin')) return res.status(404).json({ error: 'Usuario no encontrado' });
    if (target.id === req.user.id) return res.status(400).json({ error: 'Usa tu perfil para cambiar tu propia contrasena' });
    if (!canManage(req.user, target)) return res.status(403).json({ error: 'No puedes modificar a este usuario' });
    if (!verifyPassword(String(req.body.admin_password || ''), req.user.password_hash)) return res.status(400).json({ error: 'Tu contrasena no coincide' });
    const password = String(req.body.new_password || '');
    const problem = passwordProblem(password, target.username);
    if (problem) return res.status(400).json({ error: problem });
    target.password_hash = hashPassword(password);
    target.must_change_password = true;
    revokeUserSessions(data, target.id);
    logActivity(data, req.user.username, 'contrasena_restablecida', `Restablecio la contrasena de ${target.username}`, { user_id: target.id });
    saveData(data);
    res.status(204).end();
  });
}
