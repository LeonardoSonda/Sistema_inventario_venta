import express from 'express';
import { MAX_IMAGE_BYTES } from '../config.js';
import { loadData, saveData } from '../store.js';
import { rateLimit } from '../security.js';
import { requireAuth, requirePermission } from '../middleware.js';
import { logActivity, productView } from '../domain.js';
import { searchCatalog, lookupBarcode, downloadImage, isAllowedImageUrl } from '../catalog.js';
import { sniffImage, saveImage, readImage, removeImage } from '../images.js';

const RAW_IMAGE = express.raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: '256kb' });

export default function register(app) {
  const external = rateLimit({ windowMs: 60 * 1000, max: 60 });
  const inventory = [requireAuth, requirePermission('inventory')];

  app.get('/api/catalog/search', external, ...inventory, async (req, res) => {
    const q = String(req.query.q || '').trim();
    if (q.length < 3 || q.length > 60) return res.status(400).json({ error: 'Escribe de 3 a 60 caracteres' });
    const { results, offline } = await searchCatalog(q, req.data.settings.business_mode);
    const withLocal = results.map((row) => {
      const local = req.data.products.find((p) => p.active && p.barcode && p.barcode === row.barcode);
      return { ...row, local_id: local?.id || null };
    });
    res.json({ results: withLocal, offline });
  });

  app.get('/api/catalog/barcode/:code', external, ...inventory, async (req, res) => {
    const code = String(req.params.code || '');
    if (!/^\d{6,14}$/.test(code)) return res.status(400).json({ error: 'Codigo de barras no valido' });
    const local = req.data.products.find((p) => p.barcode === code);
    if (local) return res.json({ local: productView(req.data, local), found: false, product: null, offline: false });
    res.json({ local: null, ...(await lookupBarcode(code, req.data.settings.business_mode)) });
  });

  app.get('/api/catalog/image', external, ...inventory, async (req, res) => {
    const url = String(req.query.url || '');
    if (!isAllowedImageUrl(url)) return res.status(400).json({ error: 'Imagen no permitida' });
    try {
      const buffer = await downloadImage(url);
      const mime = sniffImage(buffer);
      if (!mime) return res.status(415).json({ error: 'No es una imagen valida' });
      res.setHeader('Content-Type', mime);
      res.setHeader('Cache-Control', 'private, max-age=86400');
      res.end(buffer);
    } catch (_error) {
      res.status(502).json({ error: 'No se pudo obtener la imagen' });
    }
  });

  app.get('/api/products/:id/image', requireAuth, requirePermission('pos'), (req, res) => {
    const product = req.data.products.find((p) => p.id === Number(req.params.id));
    const buffer = product?.image ? readImage(product.id) : null;
    if (!buffer) return res.status(404).json({ error: 'Sin imagen' });
    res.setHeader('Content-Type', product.image.mime);
    res.setHeader('Cache-Control', 'private, max-age=86400');
    res.end(buffer);
  });

  app.post('/api/products/:id/image', requireAuth, requirePermission('inventory'), RAW_IMAGE, async (req, res) => {
    if (!req.data.products.some((p) => p.id === Number(req.params.id))) return res.status(404).json({ error: 'Producto no encontrado' });
    try {
      let buffer = Buffer.isBuffer(req.body) ? req.body : null;
      if (!buffer) {
        const url = String(req.body?.url || '');
        if (!isAllowedImageUrl(url)) return res.status(400).json({ error: 'Envia una imagen o una direccion del catalogo en linea' });
        buffer = await downloadImage(url);
      }
      if (buffer.length > MAX_IMAGE_BYTES) return res.status(413).json({ error: 'La imagen pesa mas de 200 KB' });
      // IMPORTANTE: tras esperar la red se vuelve a leer la base; guardar el objeto viejo pisaria cambios de otras cajas.
      const data = loadData();
      const product = data.products.find((p) => p.id === Number(req.params.id));
      if (!product) return res.status(404).json({ error: 'Producto no encontrado' });
      product.image = saveImage(product.id, buffer);
      product.updated_at = new Date().toISOString();
      product.updated_by = req.user.username;
      logActivity(data, req.user.username, 'imagen_producto', `Cambio la foto de ${product.name}`, { product_id: product.id });
      saveData(data);
      res.status(201).json({ image: product.image });
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  });

  app.delete('/api/products/:id/image', requireAuth, requirePermission('inventory'), (req, res) => {
    const product = req.data.products.find((p) => p.id === Number(req.params.id));
    if (!product) return res.status(404).json({ error: 'Producto no encontrado' });
    removeImage(product.id);
    delete product.image;
    saveData(req.data);
    res.status(204).end();
  });
}
