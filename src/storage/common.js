import fs from 'fs';
import path from 'path';

export class DataStoreError extends Error {
  constructor(message, code, cause = null) {
    super(message);
    this.name = 'DataStoreError';
    this.code = code;
    this.cause = cause;
  }
}

export const PRIVATE_FILE = 0o600;
export const PRIVATE_DIR = 0o700;

export const TABLES = ['users', 'sessions', 'categories', 'suppliers', 'products', 'inventory_movements', 'register_sessions', 'sales', 'sale_items', 'notifications', 'promotions', 'synced_operations', 'purchase_orders', 'purchase_order_items', 'purchase_receipts', 'purchase_receipt_items', 'stock_lots', 'lot_consumptions', 'physical_counts', 'physical_count_items', 'returns', 'return_items', 'activity_logs', 'customers', 'credit_movements', 'cash_movements', 'formulas', 'production_orders'];

export function writeJsonAtomic(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: PRIVATE_DIR });
  const payload = JSON.stringify(data, null, 2);
  JSON.parse(payload);
  const tmpFile = `${file}.${process.pid}.${Date.now()}.tmp`;
  try {
    fs.writeFileSync(tmpFile, payload, { mode: PRIVATE_FILE });
    JSON.parse(fs.readFileSync(tmpFile, 'utf8'));
    fs.renameSync(tmpFile, file);
  } catch (error) {
    try { if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile); } catch (_e) { /* sin accion */ }
    throw error;
  }
}

export const readJsonFile = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
