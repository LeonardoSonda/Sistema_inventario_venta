# Seguridad (v10)

## Lo que ya esta resuelto
| Riesgo en v9 | Solucion en v10 |
|---|---|
| Contrasenas por defecto `dueno123` / `empleado123` | Contrasenas aleatorias, cambio obligatorio al primer inicio. Las claves v9 conocidas se marcan para cambio |
| Sin limite de intentos de login | 5 fallos = bloqueo 15 min por usuario+IP; limite general por IP |
| Sesiones eternas y token en `localStorage` | Cookie `HttpOnly` + `SameSite=Strict`; expira a las 12 h o 4 h sin uso; token guardado solo como hash |
| Comparacion de hash no segura / texto plano | `scrypt` + comparacion de tiempo constante; sin texto plano. Hashes v9 se actualizan solos |
| XSS almacenado (nombres sin escapar) | Todo HTML dinamico pasa por `html```; ticket impreso con `textContent`; CSP sin scripts externos |
| CDN `lucide@latest` | Iconos locales; la pagina no carga nada de internet |
| CSRF | Encabezado propio obligatorio + verificacion de `Origin` |
| Devolver el mismo articulo varias veces | Se descuenta lo ya devuelto; el cajero necesita usuario y contrasena del dueno |
| Fechas falsas en modo energia / modo luz | Se rechazan o ajustan fechas futuras o de mas de 7 dias |
| Cajero veia costos y margenes | Se ocultan al rol `empleado` |
| Respaldos con hashes de contrasenas | Los respaldos solo guardan datos del negocio; restaurar exige contrasena y conserva usuarios y giro |
| Inyeccion de formulas en el CSV | Celdas que empiezan con `= + - @` se neutralizan |
| JSON hostil (`__proto__`, textos enormes) | Se sanea cada solicitud; cuerpo maximo 256 KB; topes numericos |
| Servidor abierto a toda la red | Por defecto solo `127.0.0.1` |
| `data/*.json` podia subirse a GitHub | `.gitignore` lo bloquea |

| Catalogo en linea / SSRF | Solo el servidor consulta; dominios fijos por HTTPS; las imagenes se aceptan solo de hosts permitidos, con tope de tamano |
| Fotos subidas | Validacion por contenido, sin SVG, 200 KB, almacenadas fuera de la carpeta publica |

| Autorizaciones del dueno adivinables | Limite de intentos para devoluciones, fiado sobre limite y salidas grandes de caja |
| Excel malicioso (archivo bomba, XML raro) | Lector propio con tope de entradas, de tamano descomprimido y de filas; solo lee texto, nunca ejecuta nada; 6 MB maximo |
| Importar encima de cambios de otra caja | Se valida contra la base actual al importar y se respalda antes |

## Pendiente / limites conocidos
- **HTTPS:** si el sistema sale a internet, ponlo detras de HTTPS (Caddy o Nginx) y activa `COOKIE_SECURE=1` y `TRUST_PROXY=1`.
- El limite de intentos vive en memoria: se reinicia si se reinicia el servidor.
- Las copias `data/backups/completo-*.db` incluyen usuarios y hashes de contrasenas (son la base completa): permisos 600, nunca subirlas a GitHub ni enviarlas. Los respaldos `.json` del negocio no los incluyen. Guarda copias de `data/backups/` fuera de la computadora.
- No hay doble factor ni recuperacion de contrasena por correo: el dueno restablece a sus empleados y tu al dueno.
- Falta una auditoria con herramientas automaticas (`npm audit`, ZAP) cuando haya internet.
