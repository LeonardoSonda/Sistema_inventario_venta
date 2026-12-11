# Alta rapida de productos

## Flujo
1. Inventario > Alta rapida. Escribe la marca o nombre, o escanea el codigo de barras (boton de camara).
2. Elige una sugerencia. Se llenan nombre, marca, codigo de barras, contenido y foto.
3. Agrega precio de venta, costo y existencia (y caducidad si el producto caduca). Guardar.

## Fuentes en linea por giro
| Giro | Catalogos |
|---|---|
| Abarrotes | Open Food Facts, Open Beauty Facts |
| Papeleria | Open Products Facts |
| Mascotas | Open Pet Food Facts, Open Food Facts |
Son bases abiertas hechas por la comunidad (licencia ODbL; imagenes CC BY-SA): muestran "Datos: Open Food Facts" y la cobertura de productos mexicanos no es total. Papeleria tiene poca cobertura: ahi la foto con la camara es lo mas util.

## Camara
- Funciona en `localhost` o con HTTPS. En `http://192.168.x.x` el navegador la bloquea; para celulares en la red local hace falta HTTPS.
- Chrome en Android usa su lector nativo; en los demas se usa el lector incluido (EAN-13, UPC-A). Si no lee, acerca o aleja el codigo y evita reflejos.
- Un lector USB de codigo de barras funciona como teclado: escanea sobre el campo de codigo.

## Fotos
- Maximo 200 KB, JPG/PNG/WebP. El navegador las reduce solo. Se guardan en `data/images/`.
- **Los respaldos no incluyen las fotos**: copia tambien la carpeta `data/images/`.

## Para el futuro
- Esta capa depende de servicios gratuitos de terceros; si cambian su API hay que ajustar `src/catalog.js`. Los datos de busqueda y codigo se probaron con respuestas simuladas, no contra los servicios reales.
