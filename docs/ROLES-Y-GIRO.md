# Roles y cambio de giro

**superadmin (tu)** → **dueno** → **empleado**. Cada nivel solo ve lo suyo.

## Como entregas una tienda
1. Instala y arranca. Anota las contrasenas iniciales.
2. Entra como `admin`, cambia tu contrasena, abre **Sistema**.
3. Elige el giro (Abarrotes / Papeleria / Mascotas), nombre del negocio, marca *Cargar categorias y productos de muestra* si quieres y deja marcado **Bloquear el giro**. Pide tu contrasena.
4. En **Usuarios** puedes restablecer la clave del dueno; el dueno crea a sus empleados.
5. Entrega el usuario `dueno`. Ni el dueno ni los empleados ven la pestana **Sistema** ni pueden llamar esa API (el servidor lo rechaza con 403).

## Cambiar de giro despues
Sistema → *Bloqueo del giro* → Desbloquear (con tu contrasena) → cambiar giro → volver a bloquear.
Cambiar el giro **no borra** productos ni ventas: cambia nombre, perfil (por ejemplo se oculta "caducidades" en papeleria) y, si lo pides, agrega categorias/productos de muestra.
Todo cambio queda en la bitacora (`giro_cambiado`, `giro_bloqueado`, ...).
