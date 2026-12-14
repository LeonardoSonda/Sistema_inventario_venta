# Fiado y salidas de caja

## Fiado (venta a credito)
- En **Venta**, marca *Vender a fiado*, escribe el nombre del cliente (si es nuevo se registra al cobrar, con telefono opcional) y, si quieres, la fecha prometida de pago. El campo "Pago ahora" puede ser 0 o una parte: el resto queda como deuda.
- **Limite**: cada cliente tiene un limite (por defecto el general, que fija el dueno en Caja > Reglas). Si la venta lo rebasa, el cajero necesita el usuario y contrasena del dueno; el dueno puede autorizar directo.
- **Abonos**: en *Clientes y fiado*. Se aplican a la deuda **mas vieja primero**. El abono es dinero que entra a la caja, por eso exige caja abierta. Se imprime un recibo.
- **Recordatorio**: boton "Recordar por WhatsApp" con el mensaje ya escrito (saldo y fecha acordada). Los vencidos se marcan en rojo y aparecen en el dashboard.
- **Devoluciones** de una venta a fiado: primero bajan la deuda de esa venta; solo lo que sobre sale en efectivo.
- **Condonar** (solo dueno, con motivo): baja la deuda sin mover la caja; queda en la bitacora.
- Cliente con saldo no se puede desactivar. El fiado necesita conexion: no entra por el modo energia.
- Ticket de fiado: lleva cliente, saldo total y linea de firma.

## Efectivo esperado en caja
`apertura + ventas - lo vendido a fiado + abonos recibidos - devoluciones en efectivo - salidas de caja`
El cierre compara el efectivo contado contra esa cifra.

## Salida de caja (pagar a un proveedor o un gasto)
- En **Caja**: tipo (pago a proveedor / gasto / otra salida), proveedor, monto, concepto y folio de la factura. Genera folio `SC-00001` y vale imprimible con linea de firma.
- Baja el efectivo esperado al instante; no puede ser mayor al efectivo que hay en caja.
- Hasta el limite configurado (500 por defecto) el cajero la hace solo; arriba de eso necesita al dueno. Los intentos de autorizacion se limitan (5 fallos = bloqueo temporal).
- Solo el dueno puede cancelar una salida (con motivo) y solo mientras el turno siga abierto.
- Todo queda en la bitacora y en el corte.
