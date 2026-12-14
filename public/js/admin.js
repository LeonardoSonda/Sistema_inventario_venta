import { html, setHtml, $ } from './util.js';
import { ROLE_LABELS, api, can, state, toast } from './core.js';
import { applyGiro, loadProducts } from './inventory.js';
import { applyBrand, applyPermissions, showLogin } from './session.js';

export async function loadUsers() {
  if (!can('users')) return;
  const { users, creatable_roles: roles } = await api('/api/users');
  state.users = users;
  setHtml($('#user-role-select'), roles.map((role) => html`<option value="${role}">${ROLE_LABELS[role] || role}</option>`));
  setHtml($('#users-list'), users.map((user) => html`
    <div class="list-row">
      <strong>${user.name} <small>(${user.username})</small></strong>
      <span>${ROLE_LABELS[user.role] || user.role} · ${user.active ? 'activo' : 'desactivado'}${user.must_change_password ? ' · debe cambiar contraseña' : ''}
        ${user.id === state.user.id ? '' : html`
          <button class="ghost-button mini" data-toggle-user="${user.id}">${user.active ? 'Desactivar' : 'Activar'}</button>
          <button class="ghost-button mini" data-reset-user="${user.id}">Restablecer contraseña</button>`}
      </span>
    </div>`));
}

export async function loadSystem() {
  if (!can('system')) return;
  const info = await api('/api/system');
  state.settings = { ...state.settings, ...info.settings };
  setHtml($('#giro-select'), info.giros.map((giro) => html`<option value="${giro.id}" ${giro.id === info.settings.business_mode ? 'selected' : ''}>${giro.label}</option>`));
  state.giroDefaults = Object.fromEntries(info.giros.map((giro) => [giro.id, giro.default_business_name]));
  $('#giro-form').elements.business_name.value = info.settings.business_name;
  $('#business-name-form').elements.business_name.value = info.settings.business_name;
  $('#giro-current').textContent = `Giro actual: ${info.settings.giro_label}. ${info.has_sales ? 'Ya hay ventas registradas: cambiar el giro NO borra datos, solo la configuracion.' : ''}`;
  $('#giro-lock-state').textContent = info.settings.giro_locked ? 'Giro BLOQUEADO: nadie puede cambiarlo hasta que lo desbloquees.' : 'Giro desbloqueado.';
  $('#giro-lock-form').elements.locked.value = info.settings.giro_locked ? 'false' : 'true';
  $('#giro-lock-button').textContent = info.settings.giro_locked ? 'Desbloquear giro' : 'Bloquear giro';
  applyPermissions();
}

export function bindAdminEvents() {
  $('#force-password-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = new FormData(event.target);
    if (form.get('new_password') !== form.get('confirm_password')) return toast('Las contrasenas nuevas no coinciden.');
    try {
      await api('/api/profile/password', {
        method: 'POST',
        body: JSON.stringify({ current_password: form.get('current_password'), new_password: form.get('new_password') })
      });
      event.target.reset();
      showLogin();
      toast('Contrasena actualizada. Inicia sesion con la nueva.');
    } catch (error) {
      toast(error.message);
    }
  });
  $('#user-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = new FormData(event.target);
    try {
      await api('/api/users', {
        method: 'POST',
        body: JSON.stringify({ name: form.get('name'), username: form.get('username'), role: form.get('role'), password: form.get('password') })
      });
      event.target.reset();
      await loadUsers();
      toast('Usuario creado. Debera cambiar su contrasena al entrar.');
    } catch (error) {
      toast(error.message);
    }
  });
  $('#users-list').addEventListener('click', async (event) => {
    const toggle = event.target.closest('[data-toggle-user]');
    const reset = event.target.closest('[data-reset-user]');
    try {
      if (toggle) {
        const user = state.users.find((row) => row.id === Number(toggle.dataset.toggleUser));
        await api(`/api/users/${user.id}`, { method: 'PATCH', body: JSON.stringify({ active: !user.active }) });
        await loadUsers();
      }
      if (reset) {
        const user = state.users.find((row) => row.id === Number(reset.dataset.resetUser));
        $('#reset-form').elements.user_id.value = user.id;
        $('#reset-target').textContent = `Nueva contraseña temporal para ${user.name} (${user.username})`;
        $('#reset-panel').classList.remove('hidden');
      }
    } catch (error) {
      toast(error.message);
    }
  });
  $('#reset-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = new FormData(event.target);
    try {
      await api(`/api/users/${form.get('user_id')}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({ admin_password: form.get('admin_password'), new_password: form.get('new_password') })
      });
      event.target.reset();
      $('#reset-panel').classList.add('hidden');
      await loadUsers();
      toast('Contrasena restablecida. Debera cambiarla al entrar.');
    } catch (error) {
      toast(error.message);
    }
  });
  $('#giro-select').addEventListener('change', (event) => {
    // IMPORTANTE: al cambiar de giro se sugiere el nombre de ese giro, si no el negocio se queda con el nombre anterior.
    const defaults = Object.values(state.giroDefaults || {});
    const field = $('#giro-form').elements.business_name;
    if (!field.value.trim() || defaults.includes(field.value.trim())) field.value = state.giroDefaults[event.target.value] || '';
  });
  $('#business-name-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    try {
      const result = await api('/api/system/business-name', { method: 'POST', body: JSON.stringify({ business_name: new FormData(event.target).get('business_name') }) });
      state.settings = { ...state.settings, ...result.settings };
      applyBrand();
      await loadSystem();
      toast('Nombre del negocio actualizado.');
    } catch (error) {
      toast(error.message);
    }
  });
  $('#giro-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = new FormData(event.target);
    try {
      const result = await api('/api/system/giro', {
        method: 'POST',
        body: JSON.stringify({
          business_mode: form.get('business_mode'),
          business_name: form.get('business_name'),
          load_starter_catalog: form.get('load_starter_catalog') === 'on',
          lock: form.get('lock') === 'on',
          password: form.get('password')
        })
      });
      state.settings = { ...state.settings, ...result.settings };
      event.target.elements.password.value = '';
      applyGiro();
      applyBrand();
      await loadSystem();
      await loadProducts();
      toast(`Giro aplicado. Categorias nuevas: ${result.addedCategories}, productos nuevos: ${result.addedProducts}.`);
    } catch (error) {
      toast(error.message);
    }
  });
  $('#giro-lock-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = new FormData(event.target);
    try {
      await api('/api/system/giro-lock', { method: 'POST', body: JSON.stringify({ locked: form.get('locked') === 'true', password: form.get('password') }) });
      event.target.elements.password.value = '';
      await loadSystem();
      toast('Bloqueo actualizado.');
    } catch (error) {
      toast(error.message);
    }
  });
}
