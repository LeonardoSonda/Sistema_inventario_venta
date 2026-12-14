# Hoja de ruta (de demo a producto)

| Fase | Contenido | Estado |
|---|---|---|
| **0** | Limpieza: modulos, docs, `.gitignore`, pruebas automaticas | HECHA (v10) |
| **1** | Seguridad + roles superadmin/dueno/empleado + boton de giro solo para ti | HECHA (v10) |
| **2** | Nucleo multi-giro: campos por giro, caducidad con lotes (FEFO), consumo de materiales (papeleria), granel y bulto (abarrotes/mascotas), catalogos reales | HECHA (v11) |
| **3** | Base de datos real (SQLite): transacciones, guardado incremental, migracion automatica del JSON, copias completas | HECHA (v12) |
| **3b** | Lecturas selectivas: que cada pantalla consulte en SQL solo lo que necesita (dashboard, historial, reportes) en lugar de cargar toda la base en cada peticion | Pendiente |
| **4** | Alta rapida de productos: escaneo con camara, catalogo en linea (Open Food Facts), fotos, autocompletar por marca | HECHA (v13) |
| **5** | Rediseno visual (sistema de diseno, acento por giro, tema oscuro, movil con barra inferior) y `app.js` dividido en modulos | HECHA (v14) |
| **5b** | Importacion desde Excel, fiado y salidas de caja | HECHA (v15) |
| **6** | Despliegue en servidor propio (DigitalOcean + HTTPS + respaldos): archivos y guia en `deploy/INSTALAR.md` | LISTA para usar (falta probarla contigo en el servidor) |
| **7** | Papeleria y Mascotas completas, con su propio catalogo y reportes | Pendiente |
| **8** | **Demo en operacion:** una tienda que ya "lleva 2 o 3 semanas funcionando", con base de datos simulada (ventas diarias, compras, mermas, devoluciones, caducidades) para que las graficas y el dashboard se vean vivos al ensenarla. Ademas: licencia/activacion por tienda, guia de instalacion, respaldos fuera del equipo, HTTPS, auditoria externa | Pendiente |

## Notas para recordar
- Imagenes de internet: guardar solo las que el dueno elija y comprimirlas; ojo con derechos de autor.
- GitHub Pages solo sirve archivos estaticos: para correr sin servidor hay que mover la logica al navegador (Fase 6, opcion PWA).
- Antes de cada fase nueva: `npm test` debe pasar.

## Ideas pendientes
- Dashboard de fiado con antiguedad de saldos y envio masivo de recordatorios.
- Pago a una orden de compra desde la salida de caja (hoy se liga solo por folio).
- Importar fotos desde una carpeta.
- Despliegue con direccion fija (VPS o tunel con dominio): ver Fase 6.

## Siguientes fases
| Fase | Contenido | Estado |
|---|---|---|
| **7** | **Facturacion CFDI 4.0 (SAT)** solo para giros que la necesitan: datos fiscales del negocio, claves de producto y unidad del SAT, impuestos por producto, timbrado via PAC, cancelaciones, complemento de pago y factura global. Requiere PAC contratado, certificado de sello digital y validacion del contador del cliente | Pendiente |
| **8** | Demo en operacion (2 o 3 semanas de ventas y produccion simuladas para que las graficas se vean vivas) + licencia por tienda y auditoria externa | Pendiente |
