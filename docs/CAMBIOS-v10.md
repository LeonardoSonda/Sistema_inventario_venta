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
