# Tienda Core v16

Inventario + punto de venta para tiendas pequenas. Un mismo codigo, varios giros: **abarrotes**, **papeleria** y **tienda de mascotas**.

## Arrancar
```bash
npm install
npm start          # http://127.0.0.1:5173
npm test           # pruebas con SQLite y con JSON
npm run benchmark  # rendimiento con 20,000 ventas
```
La **primera vez** el servidor crea los usuarios y muestra sus contrasenas **una sola vez** en la consola
(tambien quedan en `data/CREDENCIALES-INICIALES.txt`: guardalas y borra el archivo).
Cada usuario debe cambiar su contrasena al entrar por primera vez.

## Quien puede hacer que
| Rol | Es... | Puede |
|---|---|---|
| `superadmin` | Tu (quien entrega el sistema) | Todo + **cambiar/bloquear el giro** + administrar a todos. Invisible para los demas |
| `dueno` | El negocio | Inventario, compras, dashboard, respaldos, crear/administrar empleados |
| `empleado` | Encargado / cajero | Vender, caja, modo luz. Devolver solo con autorizacion del dueno. No ve costos |

## Estructura
```
server.js            arranque (usuarios iniciales, respaldo automatico)
src/
  config.js          rutas, puertos, roles y permisos
  security.js        contrasenas, sesiones, limite de intentos, validacion de entrada
  middleware.js      cabeceras, anti-CSRF, autenticacion, permisos
  store.js           normalizacion, usuarios iniciales, migraciones
  storage/           motores de datos (sqlite.js, json.js)
  seed.js, giros.js  catalogos y perfiles por giro
  product-fields.js  campos propios, atributos y materiales
  catalog.js, images.js  catalogo en linea y fotos de producto
  importer.js, xlsx.js   importacion desde Excel (lector/escritor .xlsx propio)
  credit.js, authorize.js  fiado y autorizaciones del dueno
  production.js          formulas y ordenes de produccion (giro industrial)
  domain.js          reglas de negocio (ventas, lotes FIFO, promociones, dashboard)
  routes/            una ruta por area (auth, users, system, products, cash, ...)
public/              interfaz (index.html, styles.css, js/)
tests/               pruebas automaticas (node --test)
docs/                documentacion
data/                SE CREA SOLO. Datos reales. Nunca se sube a Git
```
Requiere Node 22.13 o superior para SQLite (con Node anterior funciona con JSON). Mas: `docs/GIRO-INDUSTRIAL.md`, `deploy/INSTALAR.md`, `docs/FIADO-Y-CAJA.md`, `docs/DISENO.md`, `docs/PLANTILLA-EXCEL.md`, `docs/ALTA-RAPIDA.md`, `docs/ALMACENAMIENTO.md`, `docs/SEGURIDAD.md`, `docs/GIROS.md`, `docs/HOJA-DE-RUTA.md`, `docs/CAMBIOS.md`. La documentacion de la v9 esta en `docs/archivo-v9/`.

## Probar desde el celular (misma red Wi-Fi)
Por seguridad el sistema solo escucha en tu computadora. Para abrirlo desde el celular:
```powershell
$env:HOST="0.0.0.0"; npm start
ipconfig        # busca "Direccion IPv4", por ejemplo 192.168.1.20
```
En el celular abre `http://192.168.1.20:5173` (acepta el aviso del Firewall de Windows la primera vez).
**La camara no funciona asi**: los navegadores solo la permiten con HTTPS o en `localhost`. Para probar la camara en el celular hace falta HTTPS (Fase 6).
