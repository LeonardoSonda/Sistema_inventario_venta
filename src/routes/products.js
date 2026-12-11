import { applyStockMovement, assertUniqueProduct, categoryName, cleanCode, createStockLot, logActivity, productView, productViewFor, validateProductNumbers } from '../domain.js';
import { permissionsByRole } from '../config.js';
import { buildExtras } from '../product-fields.js';
import { nextId, saveData } from '../store.js';
import { requireAuth, requirePermission, sendError } from '../middleware.js';
import { now } from '../security.js';

function cleanEquivalences(list) {
  if (!Array.isArray(list)) return [];
  return list.slice(0, 12)
    .map((row) => ({ unit: String(row?.unit || '').trim().slice(0, 20), factor: Number(row?.factor) }))
    .filter((row) => row.unit && Number.isFinite(row.factor) && row.factor > 0 && row.factor <= 100000);
}

const STOCK_TYPES = ['entrada', 'salida', 'merma', 'consumo', 'devolucion', 'ajuste_manual', 'compra'];

export default function register(app) {
  app.get('/api/products', requireAuth, (req, res) => {
    const data = req.data;
    const q = String(req.query.q || '').trim().toLowerCase();
    const products = data.products
      .filter((product) => product.active)
      .filter((product) => !q || [product.name, product.brand, product.internal_code, product.barcode, ...Object.values(product.attributes || {})].some((value) => String(value || '').toLowerCase().includes(q)))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((product) => productViewFor(req.user, permissionsByRole[req.user.role] || [], data, product));
    res.json(products);
  });

  app.get('/api/products/export', requireAuth, requirePermission('inventory'), (req, res) => {
    const data = req.data;
    const headers = ['codigo_interno', 'codigo_barras', 'nombre', 'tipo', 'categoria', 'costo', 'precio_venta', 'existencia', 'stock_minimo', 'stock_maximo', 'unidad', 'activo'];
    const escapeCsv = (value) => {
      let text = String(value ?? '');
      if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
      return `"${text.replace(/"/g, '""')}"`;
    };
    const rows = data.products
      .filter((product) => product.active)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((product) => [
        product.internal_code,
        product.barcode || '',
        product.name,
        product.item_type,
        categoryName(data, product.category_id) || '',
        product.purchase_price,
        product.sale_price,
        product.tracks_inventory ? product.stock_current : '',
        product.stock_min,
        product.stock_max,
        product.unit_measure,
        product.active ? 'si' : 'no'
      ].map(escapeCsv).join(','));
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="inventario.csv"');
    res.send([headers.join(','), ...rows].join('\n'));
  });

  app.get('/api/products/lookup/:code', requireAuth, (req, res) => {
    const data = req.data;
    const code = cleanCode(req.params.code);
    const product = data.products.find((p) => p.active && (cleanCode(p.barcode) === code || cleanCode(p.internal_code) === code));
    if (!product) return res.status(404).json({ error: 'Producto no encontrado' });
    res.json(productViewFor(req.user, permissionsByRole[req.user.role] || [], data, product));
  });

  app.post('/api/products', requireAuth, requirePermission('inventory'), (req, res) => {
    const data = req.data;
    try {
      if (!cleanCode(req.body.internal_code)) req.body.internal_code = cleanCode(req.body.barcode) || `P${String(data.counters.products).padStart(5, '0')}`;
      assertUniqueProduct(data, req.body);
      const timestamp = now();
      const itemType = req.body.item_type === 'servicio' ? 'servicio' : 'producto';
      validateProductNumbers(req.body, itemType);
      const tracksInventory = itemType === 'servicio' ? false : Boolean(req.body.tracks_inventory ?? true);
      const stockCurrent = itemType === 'servicio' ? 0 : Number(req.body.stock_current || 0);
      const extras = buildExtras(data, req.body, itemType);
      if (extras.perishable && stockCurrent > 0 && (!req.body.expires_at || Number.isNaN(Date.parse(req.body.expires_at)))) {
        throw new Error('El producto caduca: indica la fecha de caducidad de la existencia inicial');
      }
      const product = {
        id: nextId(data, 'products'),
        internal_code: cleanCode(req.body.internal_code),
        barcode: cleanCode(req.body.barcode),
        name: String(req.body.name || '').trim(),
        ...extras,
        description: String(req.body.description || '').trim(),
        item_type: itemType,
        business_mode: data.settings.business_mode,
        category_id: Number(req.body.category_id) || null,
        supplier_id: Number(req.body.supplier_id) || null,
        purchase_price: Number(req.body.purchase_price || 0),
        sale_price: Number(req.body.sale_price || 0),
        stock_current: stockCurrent,
        stock_min: itemType === 'servicio' ? 0 : Number(req.body.stock_min || 0),
        stock_max: itemType === 'servicio' ? 0 : Number(req.body.stock_max || 0),
        reorder_point: itemType === 'servicio' ? 0 : Number(req.body.reorder_point || 0),
        unit_measure: req.body.unit_measure || (itemType === 'servicio' ? 'servicio' : 'pieza'),
        tracks_inventory: tracksInventory,
        equivalences: cleanEquivalences(req.body.equivalences),
        active: true,
        created_at: timestamp,
        updated_at: timestamp,
        created_by: req.user.username,
        updated_by: req.user.username,
        notes: String(req.body.notes || '').trim()
      };
      data.products.push(product);
      if (tracksInventory) {
        data.inventory_movements.push({
          id: nextId(data, 'inventory_movements'),
          product_id: product.id,
          type: 'entrada',
          quantity: stockCurrent,
          previous_stock: 0,
          new_stock: stockCurrent,
          user: req.user.username,
          reason: 'Alta inicial',
          notes: 'Registro de producto',
          created_at: timestamp
        });
        if (stockCurrent > 0) {
          createStockLot(data, product, {
            quantity: stockCurrent,
            unit_cost: product.purchase_price,
            lot_number: `INI-${String(product.id).padStart(4, '0')}`,
            expires_at: req.body.expires_at || null,
            notes: 'Alta inicial'
          }, req.user.username, timestamp);
        }
      }
      saveData(data);
      res.status(201).json(productView(data, product));
    } catch (error) {
      sendError(res, error);
    }
  });

  app.patch('/api/products/:id', requireAuth, requirePermission('inventory'), (req, res) => {
    const data = req.data;
    const id = Number(req.params.id);
    const product = data.products.find((p) => p.id === id && p.active);
    if (!product) return res.status(404).json({ error: 'Producto no encontrado' });
    try {
      const before = { ...product };
      assertUniqueProduct(data, { ...product, ...req.body }, id);
      const itemType = req.body.item_type === 'servicio' ? 'servicio' : 'producto';
      validateProductNumbers(req.body, itemType);
      const extras = buildExtras(data, req.body, itemType, product);
      Object.assign(product, {
        ...extras,
        internal_code: cleanCode(req.body.internal_code),
        barcode: cleanCode(req.body.barcode),
        name: String(req.body.name || '').trim(),
        description: String(req.body.description || '').trim(),
        item_type: itemType,
        business_mode: product.business_mode || data.settings.business_mode,
        category_id: Number(req.body.category_id) || null,
        supplier_id: Number(req.body.supplier_id) || null,
        purchase_price: Number(req.body.purchase_price || 0),
        sale_price: Number(req.body.sale_price || 0),
        stock_min: itemType === 'servicio' ? 0 : Number(req.body.stock_min || 0),
        stock_max: itemType === 'servicio' ? 0 : Number(req.body.stock_max || 0),
        reorder_point: itemType === 'servicio' ? 0 : Number(req.body.reorder_point || 0),
        unit_measure: req.body.unit_measure || (itemType === 'servicio' ? 'servicio' : 'pieza'),
        tracks_inventory: itemType !== 'servicio' && Boolean(req.body.tracks_inventory),
        equivalences: cleanEquivalences(req.body.equivalences),
        updated_at: now(),
        updated_by: req.user.username,
        notes: String(req.body.notes || '').trim()
      });
      logActivity(data, req.user.username, 'producto_actualizado', `Actualizo ${product.name}`, {
        product_id: product.id,
        before: {
          name: before.name,
          purchase_price: before.purchase_price,
          sale_price: before.sale_price,
          stock_min: before.stock_min,
          stock_max: before.stock_max,
          reorder_point: before.reorder_point,
          equivalences: before.equivalences
        },
        after: {
          name: product.name,
          purchase_price: product.purchase_price,
          sale_price: product.sale_price,
          stock_min: product.stock_min,
          stock_max: product.stock_max,
          reorder_point: product.reorder_point,
          equivalences: product.equivalences
        }
      });
      saveData(data);
      res.json(productView(data, product));
    } catch (error) {
      sendError(res, error);
    }
  });

  app.post('/api/products/:id/duplicate', requireAuth, requirePermission('inventory'), (req, res) => {
    const data = req.data;
    const original = data.products.find((p) => p.id === Number(req.params.id) && p.active);
    if (!original) return res.status(404).json({ error: 'Producto no encontrado' });
    const timestamp = now();
    const copy = {
      ...original,
      id: nextId(data, 'products'),
      internal_code: `${original.internal_code}-COPIA-${Date.now().toString().slice(-4)}`,
      barcode: null,
      name: `${original.name} copia`,
      created_at: timestamp,
      updated_at: timestamp,
      created_by: req.user.username,
      updated_by: req.user.username
    };
    data.products.push(copy);
    saveData(data);
    res.status(201).json(productView(data, copy));
  });

  app.post('/api/products/:id/stock', requireAuth, requirePermission('inventory'), (req, res) => {
    const data = req.data;
    const id = Number(req.params.id);
    const product = data.products.find((p) => p.id === id && p.active);
    if (!product) return res.status(404).json({ error: 'Producto no encontrado' });
    if (!STOCK_TYPES.includes(String(req.body.type || ''))) return res.status(400).json({ error: 'Tipo de movimiento no valido' });
    try {
      const movement = applyStockMovement(data, product, req.body, req.user.username);
      logActivity(data, req.user.username, 'movimiento_inventario', `${movement.type} ${product.name} ${movement.quantity}`, {
        product_id: product.id,
        movement_id: movement.id,
        previous_stock: movement.previous_stock,
        new_stock: movement.new_stock,
        reason: movement.reason
      });
      saveData(data);
      res.json(productView(data, product));
    } catch (error) {
      sendError(res, error);
    }
  });

  app.delete('/api/products/:id', requireAuth, requirePermission('inventory'), (req, res) => {
    const data = req.data;
    const product = data.products.find((p) => p.id === Number(req.params.id));
    if (product) {
      product.active = false;
      product.updated_at = now();
      product.updated_by = req.user.username;
      data.inventory_movements.push({
        id: nextId(data, 'inventory_movements'),
        product_id: product.id,
        type: 'desactivacion',
        quantity: 0,
        previous_stock: product.stock_current,
        new_stock: product.stock_current,
        user: req.user.username,
        reason: 'Producto desactivado',
        notes: '',
        created_at: now()
      });
      saveData(data);
    }
    res.status(204).end();
  });

  app.get('/api/movements', requireAuth, requirePermission('inventory'), (req, res) => {
    const data = req.data;
    const productId = Number(req.query.product_id || 0);
    const rows = data.inventory_movements
      .filter((movement) => !productId || movement.product_id === productId)
      .slice()
      .sort((a, b) => b.id - a.id)
      .slice(0, 100)
      .map((movement) => {
        const product = data.products.find((p) => p.id === movement.product_id) || {};
        return { ...movement, product_name: product.name, internal_code: product.internal_code };
      });
    res.json(rows);
  });
}
