import { giroProfile, GRANEL_UNITS } from './giros.js';

const MAX_TEXT = 60;

export function cleanAttributes(profile, input, previous = {}) {
  const result = { ...(previous || {}) };
  const source = input && typeof input === 'object' ? input : {};
  for (const field of profile.fields) {
    if (!Object.prototype.hasOwnProperty.call(source, field.key)) continue;
    const value = String(source[field.key] ?? '').trim().slice(0, MAX_TEXT);
    if (field.type === 'select' && value && !field.options.includes(value)) throw new Error(`Valor no valido para ${field.label}`);
    result[field.key] = value;
  }
  return result;
}

export function cleanMaterials(data, list, selfId = null) {
  if (!Array.isArray(list)) return [];
  if (list.length > 8) throw new Error('Un servicio admite hasta 8 materiales');
  const seen = new Set();
  return list.map((row) => {
    const productId = Number(row?.product_id);
    const quantity = Number(row?.quantity);
    const material = data.products.find((p) => p.id === productId && p.active && p.tracks_inventory);
    if (!material || material.id === selfId) throw new Error('Material no valido para el servicio');
    if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 10000) throw new Error(`Cantidad de material invalida para ${material.name}`);
    if (seen.has(productId)) throw new Error(`${material.name} esta repetido en los materiales`);
    seen.add(productId);
    return { product_id: productId, quantity: Number(quantity.toFixed(3)) };
  });
}

export function buildExtras(data, body, itemType, previous = null) {
  const profile = giroProfile(data.settings.business_mode);
  const isService = itemType === 'servicio';
  const unit = String(body.unit_measure || previous?.unit_measure || '').toLowerCase();
  const brand = body.brand !== undefined ? String(body.brand || '').trim().slice(0, MAX_TEXT) : previous?.brand || '';
  const perishable = isService ? false
    : profile.features.expiry && body.perishable !== undefined ? body.perishable === true
      : previous?.perishable === true;
  const allowDecimal = isService ? false
    : body.allow_decimal !== undefined ? body.allow_decimal === true
      : previous?.allow_decimal ?? GRANEL_UNITS.includes(unit);
  const materials = isService && (profile.features.materials || previous?.materials?.length)
    ? (body.materials !== undefined ? cleanMaterials(data, body.materials, previous?.id ?? null) : previous?.materials || [])
    : [];
  const shelfLife = Number(body.shelf_life_days);
  const shelfLifeDays = isService || body.shelf_life_days === undefined ? previous?.shelf_life_days ?? null : (Number.isInteger(shelfLife) && shelfLife > 0 && shelfLife <= 3650 ? shelfLife : null);
  return {
    shelf_life_days: shelfLifeDays,
    brand,
    attributes: cleanAttributes(profile, body.attributes, previous?.attributes),
    perishable,
    allow_decimal: allowDecimal,
    materials
  };
}
