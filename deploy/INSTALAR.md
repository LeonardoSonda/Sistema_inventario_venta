# Instalar en un servidor (DigitalOcean)

Servidor recomendado: Droplet basico de **2 GB / 1 vCPU (12 USD al mes)**, Ubuntu 24.04, con respaldos del proveedor activados (+20%). Necesitas un dominio apuntando al servidor (registro A).

## 1. Crear el servidor
En DigitalOcean: Create > Droplet > Ubuntu 24.04 > Basic > Regular 2 GB > autenticacion por **SSH key** (no por contrasena) > Enable backups.
Apunta tu dominio: registro A `tienda` -> IP del Droplet.

## 2. Preparar el sistema
```bash
ssh root@IP-DEL-SERVIDOR
apt update && apt upgrade -y
curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
apt install -y nodejs git ufw
node -v   # debe decir v22.13 o mayor (necesario para SQLite)

adduser --disabled-password --gecos "" tienda
ufw allow OpenSSH && ufw allow 80 && ufw allow 443 && ufw --force enable
```

## 3. Instalar Caddy (HTTPS automatico)
```bash
apt install -y debian-keyring debian-archive-keyring apt-transport-https curl
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | tee /etc/apt/sources.list.d/caddy-stable.list
apt update && apt install -y caddy
```

## 4. Subir la aplicacion
```bash
sudo -u tienda -H bash
cd ~ && git clone https://github.com/TU-USUARIO/TU-REPO.git app
cd app && npm install --omit=dev
cp deploy/.env.produccion .env     # ajusta GIRO si hace falta
exit
```

## 5. Arrancar como servicio
```bash
cp /home/tienda/app/deploy/tienda.service /etc/systemd/system/
systemctl daemon-reload && systemctl enable --now tienda
journalctl -u tienda -n 30     # AQUI salen las credenciales iniciales: copialas
```

## 6. Publicar con HTTPS
```bash
cp /home/tienda/app/deploy/Caddyfile /etc/caddy/Caddyfile
nano /etc/caddy/Caddyfile      # pon tu dominio real
systemctl reload caddy
```
Abre `https://tienda.tudominio.com`, entra como `admin`, cambia la contrasena y crea los usuarios del cliente.

## 7. Respaldos fuera del servidor
```bash
cp /home/tienda/app/deploy/respaldo.sh /home/tienda/
chmod +x /home/tienda/respaldo.sh
crontab -u tienda -e
# agrega:  15 3 * * *  /home/tienda/respaldo.sh
```
Ademas, **baja una copia a tu computadora cada semana**:
`scp tienda@IP:/home/tienda/respaldos/tienda-*.tar.gz .`

## 8. Actualizar a una version nueva
```bash
sudo -u tienda -H bash -c 'cd ~/app && git pull && npm install --omit=dev'
systemctl restart tienda
```

## Reglas de operacion
- Un servidor y una base de datos **por cliente**: no mezcles tiendas.
- `data/` nunca va a GitHub (ya esta en .gitignore).
- Antes de cada actualizacion grande, corre `/home/tienda/respaldo.sh`.
- Si algo falla: `journalctl -u tienda -n 50 --no-pager`.
