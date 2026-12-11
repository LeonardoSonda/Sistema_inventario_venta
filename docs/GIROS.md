# Giros

Cada giro se define en `src/giros.js`: etiqueta, funciones activas, unidades, campos propios, textos y catalogo inicial.

| | Abarrotes | Papeleria | Mascotas |
|---|---|---|---|
| Caducidad con lotes | si | no | si |
| Servicios que gastan material | no | si | no |
| Granel / bulto | si | no | si |
| Campos propios | contenido, conservacion | formato, color | especie, etapa, tamano |

## Reglas que aplican a todos
- Existencia siempre en la unidad base del producto; las equivalencias (paquete = 500 hojas, bulto = 20 kilos) convierten al vender, comprar y devolver.
- Producto que caduca: toda entrada exige fecha. Se vende primero el lote que caduca antes.
- Cantidades con decimales solo si el producto esta marcado como fraccionado.
- Servicio con materiales: no se vende si falta cualquiera de ellos; el costo del material suma al costo del servicio.
- Toda salida (merma, uso interno, venta) descuenta lotes y existencia juntos.

## Agregar un giro nuevo
Copiar un bloque de `GIROS`, cambiar `id`, funciones, unidades, campos y catalogo. Aparece solo en la pestana Sistema.
