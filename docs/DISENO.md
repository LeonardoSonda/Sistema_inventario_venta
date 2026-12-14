# Diseno visual (Fase 5)

## Principios
Legible en un mostrador (letra de 15 px, totales grandes), comodo para turnos largos (tema claro suave y tema oscuro real), igual de usable con una mano en celular, y con identidad por giro sin romper la consistencia.

## Sistema
- **Tokens** en `public/styles.css` (`:root`): colores, radios, sombras, tipografia. Todo el CSS usa esas variables; cambiar una cambia toda la interfaz.
- **Acento por giro**: la interfaz toma color segun el giro (`data-giro` en la raiz): abarrotes naranja, papeleria azul, mascotas verde azulado. Se aplica solo al cambiar el giro en Sistema.
- **Tema claro y oscuro** (Perfil). Los dos pasan contraste AA (minimo 4.5:1) en texto, botones y estados; se verifico par por par.
- **Tipografia**: la del sistema (Segoe UI en Windows) con cifras tabulares para dinero. No se descarga ninguna fuente: sigue funcionando sin internet.
- **Estados**: verde = bien, ambar = poco, rojo = agotado/error, azul = informacion. En inventario la existencia se colorea sola.

## Estructura de pantalla
- Escritorio: barra lateral oscura con tres grupos (Operacion, Inventario, Negocio). Los grupos y opciones que tu rol no puede usar desaparecen.
- Celular/tableta (hasta 980 px): la barra lateral pasa a barra inferior con iconos y texto; el carrito tiene un boton flotante con el total para cobrar sin buscarlo.
- La tabla de inventario oculta la columna "Tipo" en pantallas medianas para que quepan las acciones.

## Codigo del frontend (`public/js/`)
| Modulo | Contenido |
|---|---|
| `main.js` | Arranque: enlaza eventos y abre sesion |
| `core.js` | Estado, llamadas al servidor (`api`), avisos, utilidades |
| `session.js` | Login, permisos, navegacion, carga inicial |
| `pos.js` | Venta, carrito, ticket |
| `inventory.js` | Productos, formulario, giro, existencias, promociones |
| `catalog.js` | Alta rapida, camara, fotos |
| `purchases.js` | Proveedores y compras |
| `operations.js` | Devoluciones, conteos, modo luz |
| `cash.js`, `dashboard.js` | Caja, tablero, respaldos |
| `offline.js` | Cola de operaciones sin conexion |
| `admin.js` | Usuarios y sistema (solo superadmin) |
| `customers.js`, `cashflow.js`, `importer.js` | Clientes y fiado, salidas de caja, importar Excel |
| `util.js`, `icons.js`, `photo.js`, `scanner.js`, `barcode.js`, `ticket.js` | Utilidades |
