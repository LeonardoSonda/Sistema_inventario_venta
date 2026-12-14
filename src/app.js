import express from 'express';
import fs from 'fs';
import path from 'path';
import { PUBLIC_DIR, BODY_LIMIT, TRUST_PROXY, API_RATE_PER_MINUTE, LOGIN_RATE_PER_MINUTE } from './config.js';
import { rateLimit } from './security.js';
import { DataStoreError } from './store.js';
import { securityHeaders, csrfGuard, sanitizeBody } from './middleware.js';
import registerAuth from './routes/auth.js';
import registerUsers from './routes/users.js';
import registerSystem from './routes/system.js';
import registerProducts from './routes/products.js';
import registerCash from './routes/cash.js';
import registerPromotions from './routes/promotions.js';
import registerSync from './routes/sync.js';
import registerPurchases from './routes/purchases.js';
import registerOperations from './routes/operations.js';
import registerLots from './routes/lots.js';
import registerAdmin from './routes/admin.js';
import registerCatalog from './routes/catalog.js';
import registerCustomers from './routes/customers.js';
import registerCashflow from './routes/cashflow.js';
import registerImporter from './routes/importer.js';
import registerProduction from './routes/production.js';
import registerOrders from './routes/orders.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  if (TRUST_PROXY) app.set('trust proxy', 1);

  app.use(securityHeaders);
  app.use('/api', rateLimit({ windowMs: 60 * 1000, max: API_RATE_PER_MINUTE }));
  app.use('/api/login', rateLimit({ windowMs: 60 * 1000, max: LOGIN_RATE_PER_MINUTE }));
  app.use(express.json({ limit: BODY_LIMIT }));
  app.use(sanitizeBody);
  app.use('/api', csrfGuard);

  registerAuth(app);
  registerUsers(app);
  registerSystem(app);
  registerProducts(app);
  registerCash(app);
  registerPromotions(app);
  registerSync(app);
  registerPurchases(app);
  registerOperations(app);
  registerLots(app);
  registerAdmin(app);
  registerCatalog(app);
  registerCustomers(app);
  registerCashflow(app);
  registerImporter(app);
  registerProduction(app);
  registerOrders(app);

  app.use('/api', (_req, res) => res.status(404).json({ error: 'Ruta no encontrada' }));

  app.use(express.static(PUBLIC_DIR, { dotfiles: 'ignore', index: 'index.html' }));
  app.get('*', (req, res) => {
    if (req.path.startsWith('/api') || path.extname(req.path)) return res.status(404).end();
    res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
  });

  app.use((error, req, res, _next) => {
    if (error?.type === 'entity.parse.failed') return res.status(400).json({ error: 'JSON mal formado', code: 'INVALID_JSON' });
    if (error?.type === 'entity.too.large') return res.status(413).json({ error: 'La solicitud es demasiado grande', code: 'TOO_LARGE' });
    if (error instanceof DataStoreError) return res.status(500).json({ error: 'Error interno del servidor', code: error.code });
    console.error('[SERVER_ERROR]', error);
    res.status(500).json({ error: 'Error interno del servidor', code: 'INTERNAL_SERVER_ERROR' });
  });

  return app;
}

export const hasPublicDir = () => fs.existsSync(PUBLIC_DIR);
