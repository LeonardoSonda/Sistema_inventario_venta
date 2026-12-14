import { bindSessionEvents } from './session.js';
import { bindPosEvents } from './pos.js';
import { bindOfflineEvents } from './offline.js';
import { bindInventoryEvents } from './inventory.js';
import { bindPurchasesEvents } from './purchases.js';
import { bindOperationsEvents } from './operations.js';
import { bindDashboardEvents } from './dashboard.js';
import { bindCashEvents } from './cash.js';
import { bindAdminEvents } from './admin.js';
import { bindCatalogEvents } from './catalog.js';
import { bindCustomersEvents } from './customers.js';
import { bindCashflowEvents } from './cashflow.js';
import { bindImporterEvents } from './importer.js';
import { bindCreditEvents } from './pos.js';
import { bindOrdersEvents } from './orders.js';
import { bindProductionEvents } from './production.js';
import { state, toast } from './core.js';
import { showLogin, bootstrap } from './session.js';

function bindAll() {
  if (state.eventsBound) return;
  state.eventsBound = true;
  bindSessionEvents();
  bindPosEvents();
  bindOfflineEvents();
  bindInventoryEvents();
  bindPurchasesEvents();
  bindOperationsEvents();
  bindDashboardEvents();
  bindCashEvents();
  bindAdminEvents();
  bindCatalogEvents();
  bindCustomersEvents();
  bindCashflowEvents();
  bindImporterEvents();
  bindCreditEvents();
  bindOrdersEvents();
  bindProductionEvents();
}

bindAll();
bootstrap().catch((error) => {
  showLogin();
  if (error.code !== 'UNAUTHENTICATED') toast(error.message);
});
