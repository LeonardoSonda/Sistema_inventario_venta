#!/bin/bash
# Copia la base y las fotos a /home/tienda/respaldos y conserva 14 dias.
set -euo pipefail
DIR=/home/tienda/respaldos
APP=/home/tienda/app
STAMP=$(date +%F-%H%M)
mkdir -p "$DIR"
tar -czf "$DIR/tienda-$STAMP.tar.gz" -C "$APP" data
find "$DIR" -name 'tienda-*.tar.gz' -mtime +14 -delete
echo "Respaldo listo: $DIR/tienda-$STAMP.tar.gz"
