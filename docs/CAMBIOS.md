# Cambios v17 (marca Nodara y nombre del negocio)

## Nuevo
- **Logo de Nodara** en la pantalla de acceso, en la barra lateral y como icono de la pestana del navegador, con la firma discreta "por Nodara" / "Nodara" al pie del menu. El fondo del logo es transparente, asi que se ve bien en tema claro y oscuro.
- **Nombre del negocio editable** en Sistema, sin tocar el giro (`Sistema > Nombre del negocio`). Cambia al instante arriba a la izquierda, en el titulo de la pestana y en los tickets.
- Al **cambiar de giro**, el nombre por defecto se sugiere solo (Industria Demo, Papeleria Demo...), salvo que ya tengas un nombre propio escrito: antes se quedaba con el nombre del giro anterior.

## Verificacion
- 101 pruebas automaticas con SQLite y recorrido en navegador comprobando que el encargado solo ve Clientes, Ventas, Produccion, Devoluciones y Perfil.

---

# Cambios v16 (giro Industrial con produccion)

## Nuevo
- **Giro Industrial**: inventario con lotes, produccion, ventas por remision, clientes a credito, devoluciones, compras, conteo e importacion. Sin caja ni venta de mostrador.
- **Modulos por giro**: cada giro declara que pantallas existen. Las que no, no aparecen en el menu y el servidor las rechaza (404 `MODULE_OFF`).
- **Formulas** con cantidad base que se escala sola, ingredientes alternativos a elegir al producir, y validacion completa.
- **Ordenes de produccion**: descuentan materia prima por caducidad mas cercana, generan lote y caducidad del producto terminado y calculan su costo real; admiten rendimiento distinto al planeado.
- **Ventas por remision** (`R-00001`): contado o credito con dias de plazo, sin caja y sin promociones.
- Producto nuevo: **vida util en dias**, tambien en la plantilla de Excel (`vida_util_dias`).
- Dashboard: produccion del mes por producto y ultimas ordenes.
- Carpeta `deploy/` con todo para publicar en un servidor (guia, servicio, HTTPS y respaldos).

## Verificacion
- 97 pruebas automaticas con SQLite (12 nuevas de produccion y remisiones) y recorrido en navegador del giro completo.

---

# Cambios v15 (Fase 5b: Excel, fiado y salidas de caja)

## Nuevo
- **Importar Excel**: plantilla por giro con listas desplegables, validacion fila por fila antes de guardar, vista previa, verificacion contra la hoja Control, respaldo automatico y reporte descargable. Detalle en `docs/PLANTILLA-EXCEL.md`.
- **Fiado**: ventas a credito con cliente, limite, fecha prometida, abonos (a la deuda mas vieja primero), recordatorio por WhatsApp, devoluciones que bajan la deuda y condonacion. Tu libreta se puede cargar desde la hoja Clientes. Detalle en `docs/FIADO-Y-CAJA.md`.
- **Salida de caja**: pago a proveedores y gastos con folio, vale imprimible, limite y autorizacion del dueno, cancelacion solo por el dueno.
- Dashboard: "Fiado por cobrar". Caja: reglas de limites (solo dueno).
- El lector y escritor de `.xlsx` es propio (sin librerias nuevas) y limita tamano para evitar archivos bomba.

## Seguridad
- Las autorizaciones del dueno (devolver, fiado sobre limite, salidas grandes) comparten un mismo control con limite de intentos; antes la devolucion no lo tenia.
- El importador se valida otra vez contra la base actual al importar y respalda antes.

## Corregido
- Un codigo repetido en el Excel ya no "roba" las equivalencias de la primera fila.

## Verificacion
- 85 pruebas con SQLite y 81 con JSON, incluido un Excel con 12 tipos de error y un recorrido completo en navegador.

---

# Cambios v14 (Fase 5: rediseno visual)

## Nuevo
- Sistema visual completo (`docs/DISENO.md`): paleta nueva, tipografia, tarjetas, botones, formularios y tablas coherentes; tema claro y oscuro con contraste AA verificado.
- Acento de color por giro (abarrotes, papeleria, mascotas).
- Barra lateral agrupada (Operacion / Inventario / Negocio) que oculta lo que tu rol no puede usar; en celular pasa a barra inferior.
- Carrito rediseñado (dos lineas por producto, total grande, boton Cobrar), boton flotante del carrito en celular, existencia coloreada en inventario, aviso breve centrado.
- El frontend se dividio en 11 modulos (antes un solo archivo de 1,500 lineas).

## Corregido
- El panel "Servicios hoy" aparecia en giros sin servicios.
- La etiqueta del usuario repetia el rol cuando coincidia con el nombre.
- La tabla de inventario cortaba los botones de accion.

## Verificacion
- 58 pruebas con SQLite y 54 con JSON, analisis estatico sin nombres sin resolver en los 11 modulos, y recorrido en navegador de las 11 pantallas sin errores de JavaScript.

---

# Cambios v13 (Fase 4: alta rapida de productos)

## Nuevo
- **Alta rapida** (Inventario): escribe una marca o nombre ("Sabritas") y aparecen sugerencias con foto, marca y contenido. Primero salen los productos que ya tienes y luego los del catalogo en linea (Open Food Facts y sus proyectos hermanos: belleza, mascotas y productos generales, segun el giro). Al elegir uno se llena el formulario; solo falta precio y existencia.
- **Escaneo con la camara** del celular o la computadora, en Inventario (alta rapida) y en Venta (agrega al carrito). Si el navegador no trae lector propio, usa uno incluido que lee EAN-13. Los lectores USB siguen funcionando como siempre.
- **Si el codigo ya existe** en tu tienda, abre ese producto en vez de duplicarlo.
- **Fotos de producto:** tomarla con la camara, elegir un archivo, pegar una imagen copiada (Ctrl+V) o usar la del catalogo en linea. Se reducen solas a menos de 140 KB y se muestran como miniatura en inventario y venta.
- Codigo interno opcional: si lo dejas vacio se usa el codigo de barras o se genera uno (`P00012`).
- Sin internet todo sigue funcionando: avisa y puedes capturar a mano.

## Seguridad de esta fase
- El navegador nunca habla con internet: el servidor consulta el catalogo (la politica CSP sigue cerrada) y solo acepta imagenes de los dominios de Open Food Facts por HTTPS.
- Las fotos se validan por su contenido real (JPG, PNG, WebP), nunca por la extension; SVG se rechaza; maximo 200 KB.
- Consultas externas limitadas (60 por minuto) y guardadas en memoria 24 horas.

## Pruebas
- 58 pruebas con SQLite y 54 con JSON: catalogo con internet simulado, fotos, lector de codigos (tamanos, ruido, desenfoque, al reves, sin falsos positivos) y un recorrido completo en navegador con una camara de prueba.

---

# Cambios v12 (Fase 3: SQLite)

## Nuevo
- La base de datos ahora es **SQLite** (`data/tienda.db`) en lugar de un archivo JSON.
- Migracion automatica: al arrancar, si existe `tienda.json` o `papeleria.json`, se importa a SQLite, se verifica fila por fila y el JSON original se conserva archivado (`.migrado-FECHA`). No se pierde nada.
- Cada guardado es una transaccion: o se guarda todo o nada. Antes se reescribia el archivo completo; ahora solo las filas que cambiaron.
- Indices y restriccion unica de usuarios a nivel de base de datos.
- Copia completa diaria de la base (`data/backups/completo-*.db`, se conservan 7) ademas de los respaldos JSON del negocio.
- Si tu Node no incluye SQLite (menor a 22.13), el sistema sigue funcionando con el motor JSON y avisa. `STORAGE=json` o `STORAGE=sqlite` fuerza uno u otro.
- `npm test` corre las pruebas con los dos motores (42 con SQLite, 38 con JSON). `npm run benchmark` mide rendimiento.

## Rendimiento medido (20,000 ventas, 60,000 partidas, 20,000 movimientos)
| | SQLite | JSON |
|---|---|---|
| Guardar un cambio pequeno | 133 ms | 503 ms |
| Leer todo (hoy se hace en cada peticion) | 238 ms | 126 ms |
| Tamano en disco | 18.7 MB | 24.2 MB |

SQLite ya hace el guardado 4 veces mas rapido y seguro, pero **leer todo en cada peticion sigue siendo el cuello de botella**: con decenas de miles de ventas cada operacion tarda unos 0.4 s. Es suficiente para una tienda pequena durante mucho tiempo; la Fase 3b lo elimina haciendo que el dashboard y los reportes consulten solo lo que necesitan.

---

# Cambios v11 (Fase 2)

## Nuevo
- Cada giro define sus propios campos, unidades, textos y catalogo (`src/giros.js`): 16 productos de abarrotes, 13 de papeleria (con 4 servicios) y 13 de mascotas.
- Producto: marca, atributos del giro (formato, especie, contenido...), caduca, se vende fraccionado y materiales.
- Papeleria: un servicio gasta material (una copia descuenta una hoja). El costo del papel entra a la utilidad y el dashboard muestra cuanto se gasto y para cuantos dias alcanza.
- Abarrotes y mascotas: productos que caducan exigen fecha de caducidad en cada entrada y se vende primero el lote que caduca antes.
- Granel: venta por kilo con decimales y por bulto con conversion automatica. Los productos de pieza solo se venden completos.
- Movimiento nuevo "Uso interno" (consumo propio del negocio).
- La busqueda encuentra por marca y por atributos.

## Errores corregidos
- Una merma o salida manual no descontaba los lotes: los lotes quedaban con mas existencia que el producto.
- Devolver 1 caja regresaba 1 pieza al inventario; ahora regresa lo que realmente se vendio.
- Una devolucion enviada a merma volvia a restar existencia.
- Un carrito con el mismo producto en dos lineas podia vender mas de lo que habia.

## Pruebas
- 35 pruebas automaticas (`npm test`).

---

# Cambios v9 -> v10

## Estructura
- `server.js` (1,930 lineas) dividido en `src/` (config, seguridad, middleware, datos, dominio, rutas).
- Frontend: iconos locales (`js/icons.js`), escape de HTML (`js/util.js`), ticket seguro (`js/ticket.js`).
- Archivo de datos ahora `data/tienda.json`; si existe `data/papeleria.json` (v9) se copia sin modificarlo.
- Documentacion reunida en `docs/`; la anterior en `docs/archivo-v9/`.

## Nuevo
- Rol `superadmin`, pestana **Sistema** (giro + bloqueo), pestana **Usuarios**, perfiles de giro (abarrotes, papeleria, mascotas).
- Respaldo automatico diario; los respaldos ya no incluyen usuarios.
- 22 pruebas automaticas (`npm test`), incluida la migracion de datos v9.

## Errores corregidos
- Devolver mas de lo vendido (varias devoluciones del mismo articulo).
- Los formularios mostraban un error falso despues de guardar (`event.currentTarget` tras `await`).
- Descargar respaldos fallaba (el enlace no llevaba la sesion).
- `/api/mobile-owner` siempre respondia 403 (se elimino; el dashboard ya cubre ese uso).
- El ticket decia "Abarrotes Demo" fijo; ahora usa el nombre del negocio.
- Rutas `/api` desconocidas devolvian la pagina HTML.

## Que hacer al actualizar
1. Descomprime v10, `npm install`.
2. Copia tu `data/papeleria.json` a `data/` (opcional) y `npm start`.
3. Anota el usuario `admin` nuevo y cambia las contrasenas.
