# Almacenamiento

## Motores
- **sqlite** (por defecto si Node >= 22.13): `data/tienda.db`, modo WAL, una tabla por entidad, cada fila guarda su documento JSON. Escrituras en transaccion y solo de lo que cambio.
- **json** (respaldo para Node viejo): `data/tienda.json` + `tienda.last-good.json`.
Se elige solo; `STORAGE=sqlite|json` lo fuerza.

## Migracion desde v9/v11
Poner `tienda.json` o `papeleria.json` en `data/` y arrancar. Se importa, se compara fila por fila y el JSON queda como `*.migrado-FECHA`.

## Respaldos
- `respaldo-*.json`: solo datos del negocio (sin usuarios). Se crean desde el Dashboard y cada dia solos.
- `completo-*.db`: copia consistente de toda la base (con usuarios). Cada dia, se conservan 7.

## Restaurar una copia completa
1. Detener el servidor.
2. Copiar `data/backups/completo-XXXX.db` sobre `data/tienda.db`.
3. Borrar `data/tienda.db-wal` y `data/tienda.db-shm` si existen.
4. Arrancar.

## Limites actuales
Una sola instancia del servidor por base de datos. Cada peticion lee toda la base (ver tabla en CAMBIOS.md); la Fase 3b lo cambia.

## Fotos
Viven en `data/images/` y no van en los respaldos JSON ni en `completo-*.db`. Copia esa carpeta junto con `data/backups/`.
