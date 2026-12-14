# Giro Industrial (produccion)

Pensado para empresas que **fabrican** y venden por pedido, no por mostrador: quimicos, alimentos procesados, cosmetica.

## Que pantallas tiene y cuales no
| Si | No |
|---|---|
| Inventario con lotes y caducidad | Venta rapida (mostrador) |
| **Produccion** (formulas y ordenes) | Caja y cortes |
| **Ventas** (remision de contado o credito) | Modo luz y modo energia |
| Clientes y credito, Devoluciones, Compras, Conteo, Importar Excel, Dashboard | Promociones |

Lo que no pertenece al giro **no existe**: no aparece en el menu y el servidor rechaza esas rutas con 404. Si bloqueas el giro en Sistema, el cliente no puede cambiarlo.

## Formulas
Se capturan por una **cantidad base** (normalmente 100 litros) y se escalan solas: si produces 50, cada ingrediente se calcula a la mitad.
- Un ingrediente puede tener **alternativas** (las 5 fragancias): se eligen al momento de producir.
- Solo el dueno crea o edita formulas; el encargado las usa.

## Orden de produccion
1. Elige formula y cantidad. La pantalla muestra, ingrediente por ingrediente, cuanto se necesita, cuanto hay y si alcanza.
2. Si falta algo, no deja producir y dice cuanto falta.
3. Al registrar: descuenta la materia prima (primero los lotes que caducan antes), da de alta el producto terminado con su **lote**, su **caducidad** (calculada con la vida util del producto) y su **costo real** de produccion.
4. Si salieron menos litros de los planeados, se captura la cantidad real y el costo unitario se recalcula.

## Ventas (remision)
Sin caja: se elige cliente, contado o credito con dias de plazo, y se imprime la nota. A credito, la deuda queda en Clientes con su fecha. Las devoluciones bajan la deuda.

## Catalogo de ejemplo
14 materias primas (lauril, amida de coco, oxido de amina, sal, acido dodecil benceno, sosa caustica, conservador, nonil fenol, colorante y 5 fragancias) y 5 productos terminados con sus formulas.

**Las cantidades de fragancia y colorante estan marcadas para confirmar con el cliente**, porque la informacion que me diste no las precisaba. Se corrigen en Produccion > Formulas > Editar.

## Que ve cada rol en este giro
| Rol | Ve |
|---|---|
| Administrador (tu) | Todo, incluidas Usuarios y Sistema |
| Dueno | Todo menos Sistema y tu usuario |
| Encargado | Clientes y fiado, Ventas, Produccion, Devoluciones y Perfil |

El encargado no ve inventario, compras, importacion ni dashboard, y el servidor rechaza esas rutas aunque las escriba a mano.

## Marca
El logo de Nodara aparece en el acceso y en la barra lateral; el nombre del negocio se edita en `Sistema > Nombre del negocio` y es el que se imprime en los tickets.
