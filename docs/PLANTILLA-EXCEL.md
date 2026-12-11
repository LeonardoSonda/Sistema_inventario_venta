# Plantilla Excel para cargar el inventario (DEFINICION - aun no implementada)

Objetivo: que cada tienda llene un Excel con lo que ya tiene, lo subimos, y el sistema lo cargue sin errores y diga claramente que se paso bien y que hay que corregir.

## Reglas generales del archivo
- Formato `.xlsx`, una sola fila de encabezados en la fila 1, sin celdas combinadas, sin formulas, sin colores que signifiquen algo.
- Maximo 5,000 filas por hoja en la primera version.
- Texto exacto: los codigos (`codigo_interno`, `codigo_barras`) deben estar en formato Texto para no perder ceros ni convertirse en notacion cientifica.
- Decimales con punto (12.50). Fechas `AAAA-MM-DD`. Si/No como `si` o `no`.
- Se entrega una plantilla vacia con listas desplegables para tipo, unidad y si/no.

## Hoja `Productos` (obligatoria)
| Columna | Obligatoria | Regla |
|---|---|---|
| `codigo_interno` | No | Unico, hasta 40 caracteres. Vacio = el sistema usa el codigo de barras o genera `P00001` |
| `codigo_barras` | No | Solo digitos, 6 a 14. Unico |
| `nombre` | **Si** | Hasta 120 caracteres |
| `marca` | No | Hasta 60 |
| `tipo` | **Si** | `producto` o `servicio` |
| `categoria` | No | Texto. Si no existe se crea |
| `unidad_base` | **Si** | De la lista del giro (pieza, kilo, hoja, litro...). Es la unidad en la que se cuenta la existencia |
| `precio_compra` | No | Numero >= 0. Vacio = 0 |
| `precio_venta` | **Si** | Numero >= 0 |
| `existencia_actual` | No | Numero >= 0, **en unidad base**. Vacio = 0. Servicios: vacio |
| `stock_minimo`, `stock_maximo`, `punto_reorden` | No | Numeros >= 0 |
| `proveedor` | No | Nombre; debe coincidir con la hoja `Proveedores` o se crea |
| `fraccionado` | No | `si` si se vende por kilo/litro con decimales |
| `caduca` | No | `si`/`no` (solo giros con caducidad) |
| `fecha_caducidad` | Si `caduca=si` y hay existencia | Para un solo lote. Varios lotes: hoja `Lotes` |
| `foto_archivo` | No | Nombre del archivo (ej. `papas45.jpg`) dentro de una carpeta `fotos/` que se sube junto |
| `notas` | No | Texto libre |
| `attr_<campo>` | No | Una columna por campo del giro: abarrotes `attr_contenido`, `attr_conservacion`; papeleria `attr_formato`, `attr_color`; mascotas `attr_especie`, `attr_etapa`, `attr_tamano`. Los valores de lista deben ser exactos |

## Hoja `Equivalencias` (opcional)
`codigo_interno`, `unidad`, `factor`. Ejemplo: `PAP-HOJA-CARTA`, `paquete`, `500` (un paquete son 500 hojas). Una fila por equivalencia.

## Hoja `Materiales` (solo papeleria, opcional)
`servicio_codigo`, `material_codigo`, `cantidad_por_unidad`. Ejemplo: `SERV-COP-BN`, `PAP-HOJA-CARTA`, `1` (cada copia gasta una hoja).

## Hoja `Proveedores` (opcional)
`nombre`, `empresa`, `contacto`, `telefono`, `correo`, `direccion`, `condiciones_pago`, `dias_entrega`.

## Hoja `Categorias` (opcional)
`nombre`, `descripcion`.

## Hoja `Lotes` (opcional, productos que caducan con varios lotes)
`codigo_interno`, `lote`, `cantidad`, `fecha_caducidad`, `costo_unitario`. La suma de lotes debe ser igual a `existencia_actual`.

## Hoja `Control` (la que permite verificar que todo paso bien)
La tienda escribe a mano, antes de subir: **total de productos**, **total de servicios**, **valor del inventario a costo** (suma de existencia x precio de compra) y **numero de productos con existencia 0**. Despues de importar, el sistema calcula lo mismo desde su base y los compara con estos numeros.

## Como seria la importacion (diseno)
1. **Subir** el Excel (y la carpeta de fotos, opcional).
2. **Reporte de validacion** antes de guardar nada, fila por fila:
   - *Errores* (la fila no se importa): nombre vacio, precio vacio o negativo, unidad no valida, codigo repetido dentro del archivo, codigo de barras con letras, caduca sin fecha, valor de lista inexistente, equivalencia o material que apunta a un producto que no existe.
   - *Avisos* (se importa pero se marca): precio de venta menor al costo, existencia mayor al maximo, categoria o proveedor nuevos que se van a crear, producto que ya existe (se actualizara).
3. **Vista previa**: "se crearan N, se actualizaran M, se omitiran K" con una muestra de filas.
4. **Modo**: solo crear / crear y actualizar por `codigo_interno`. Opcion todo-o-nada (si hay un error no se importa nada) o importar solo las filas validas.
5. **Importar** en una sola transaccion. La existencia entra como movimiento "Alta inicial" con su lote, para que el kardex y la caducidad funcionen desde el primer dia.
6. **Reporte final** descargable en Excel, con el resultado de cada fila, y la **comparacion con la hoja `Control`** (diferencia en cantidad de productos, en valor de inventario y en productos en cero). Si no cuadra, se muestra que filas explican la diferencia.
7. Se guarda un respaldo automatico justo antes de importar, por si hay que deshacer.

## Recomendaciones para la tienda al llenarlo
- Contar fisicamente antes de capturar la existencia.
- Los codigos de barras se pueden capturar con un lector USB directamente en la columna.
- Empezar con lo que mas se vende; el resto se puede agregar despues con alta rapida.
- No agregar columnas propias ni cambiar encabezados.

## Pendiente de decidir
Si la plantilla se genera desde el sistema (recomendado, ya con las listas del giro) o se entrega como archivo fijo; y si aceptamos tambien CSV.
