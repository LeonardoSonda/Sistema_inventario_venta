# Importar inventario desde Excel

Pantalla: **Importar Excel** (dueno o superadmin). Flujo: descargar plantilla -> llenarla -> subirla -> revisar el reporte -> importar.

## Reglas del archivo
- `.xlsx`, encabezados en la fila 1 (no los cambies), sin celdas combinadas ni formulas. Maximo 10,000 filas por hoja y 6 MB.
- La plantilla ya trae las listas desplegables de tu giro y filas de ejemplo (codigo que empieza con `EJEMPLO`): se ignoran.
- Codigos en formato Texto (la plantilla ya lo trae). Decimales con punto. Fechas `AAAA-MM-DD` o fecha normal de Excel. Si/No como `si` o `no`.
- La existencia va en la **unidad base** (hojas, piezas, kilos). Paquetes y cajas van en `Equivalencias`.
- **Las fotos no se importan**: se agregan despues con la Alta rapida.

## Hojas
| Hoja | Obligatoria | Columnas |
|---|---|---|
| `Productos` | Si | `codigo_interno`, `codigo_barras`, **`nombre`**, `marca`, `tipo` (producto/servicio), `categoria`, `unidad_base`, `precio_compra`, **`precio_venta`**, `existencia_actual`, `stock_minimo`, `stock_maximo`, `punto_reorden`, `proveedor`, `fraccionado`, `caduca`, `fecha_caducidad`, `attr_<campo del giro>`, `notas`, `descripcion` |
| `Equivalencias` | No | `codigo_interno`, `unidad`, `factor` (paquete = 500) |
| `Materiales` | No (papeleria) | `servicio_codigo`, `material_codigo`, `cantidad_por_unidad` |
| `Proveedores` | No | `nombre`, `empresa`, `contacto`, `telefono`, `correo`, `direccion`, `condiciones_pago`, `dias_entrega` |
| `Categorias` | No | `nombre`, `descripcion` |
| `Lotes` | No (giros con caducidad) | `codigo_interno`, `lote`, `cantidad`, `fecha_caducidad`, `costo_unitario` |
| `Clientes` | No | `nombre`, `telefono`, `limite_credito`, `saldo_inicial`, `fecha_promesa` — para pasar la libreta de fiados |
| `Control` | No (recomendada) | `concepto`, `valor`: total de productos, total de servicios, valor del inventario a costo, productos con existencia 0 |

## Que revisa el sistema (antes de guardar nada)
**Error** (la fila no se importa): nombre vacio o de mas de 120 caracteres; precio de venta vacio o invalido; numeros negativos; unidad fuera de la lista del giro; tipo distinto de producto/servicio; codigo interno o de barras repetido en el archivo; codigo de barras con letras o de largo incorrecto; codigo de barras que ya pertenece a otro producto; valor de lista (atributos) inexistente; producto que caduca, con existencia y sin fecha; lotes que no suman la existencia; equivalencias o materiales que apuntan a algo que no existe; clientes repetidos o con telefono invalido.
**Aviso** (se importa): precio de venta menor al costo; existencia mayor al maximo; categoria o proveedor nuevos que se crearan; producto que ya existe; fecha de caducidad ya vencida; columnas que no son de la plantilla; codigo de barras que llego como numero y pudo perder ceros.

## Verificacion con la hoja Control
El reporte compara tres cosas: lo que **tu escribiste** en Control, lo que el sistema **calcula de tus filas validas**, y (despues de importar) lo que **ya quedo en el sistema**. Si no cuadra, normalmente es porque hay filas con error o un total mal capturado.

## Opciones al importar
- *Solo crear lo nuevo* (lo que ya existe se omite) o *crear y actualizar* por `codigo_interno` (o codigo de barras).
- *Al actualizar, ajustar la existencia*: apagado por defecto; al activarlo se registra un movimiento de ajuste.
- *Importar solo filas validas*: sin esta opcion, un solo error cancela toda la importacion.
- Siempre se guarda un respaldo antes (`respaldo-antes-de-importar-...json`). Se puede descargar un reporte en Excel con el detalle.

## Como queda lo importado
Producto nuevo con existencia -> movimiento "Alta inicial (importacion Excel)" + lote (con su caducidad). Clientes con `saldo_inicial` -> deuda inicial de fiado con su fecha prometida. Todo queda en la bitacora.

## Limites conocidos
Una importacion se valida contra la base **al momento de importar** (si otra caja creo algo mientras tanto, se detecta). Los datos del reporte expiran a los 30 minutos: hay que volver a subir el archivo.
