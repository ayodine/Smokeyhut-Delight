export const INVENTORY_UNITS = [
  'units',
  'kg',
  'g',
  'litres',
  'ml',
  'cl',
  'bowls',
  'bags',
  'packs',
  'pieces',
  'bottles',
  'rolls',
  'crates',
  'boxes',
];

export const PRODUCTION_CATEGORIES = [
  { id: 'all', label: 'All Categories' },
  { id: 'foods', label: 'Rice Dishes' },
  { id: 'guineafowl', label: 'Guinea Fowl' },
  { id: 'chicken', label: 'Chicken' },
  { id: 'drinks', label: 'Drinks' },
  { id: 'sides', label: 'Sides' },
];

const MASS_GRAMS = new Set(['g', 'gram', 'grams']);
const MASS_KG = new Set(['kg', 'kilogram', 'kilograms']);
const VOL_ML = new Set(['ml', 'milliliter', 'milliliters']);
const VOL_LITRE = new Set(['l', 'liter', 'liters', 'litre', 'litres']);
const VOL_CL = new Set(['cl']);
const DISCRETE_COUNT = new Set([
  'unit',
  'units',
  'pc',
  'pcs',
  'piece',
  'pieces',
  'bowl',
  'bowls',
  'bottle',
  'bottles',
]);

/**
 * Mirrors SQL `public.convert_inventory_unit(p_qty, p_from_unit, p_to_unit)`
 * for live recipe BOM cost/deduction previews before persistence.
 */
export function convertInventoryUnit(qty, fromUnit, toUnit) {
  const numericQty = Number(qty);
  if (!Number.isFinite(numericQty)) {
    throw new Error(`Invalid inventory quantity: "${qty}".`);
  }

  const from = String(fromUnit || '').trim().toLowerCase();
  const to = String(toUnit || '').trim().toLowerCase();

  if (from === to || !from || !to) {
    return numericQty;
  }

  if (MASS_GRAMS.has(from) && MASS_KG.has(to)) return numericQty / 1000;
  if (MASS_KG.has(from) && MASS_GRAMS.has(to)) return numericQty * 1000;

  if (VOL_ML.has(from) && VOL_LITRE.has(to)) return numericQty / 1000;
  if (VOL_LITRE.has(from) && VOL_ML.has(to)) return numericQty * 1000;
  if (VOL_CL.has(from) && VOL_LITRE.has(to)) return numericQty / 100;
  if (VOL_LITRE.has(from) && VOL_CL.has(to)) return numericQty * 100;
  if (VOL_CL.has(from) && VOL_ML.has(to)) return numericQty * 10;
  if (VOL_ML.has(from) && VOL_CL.has(to)) return numericQty / 10;

  if (DISCRETE_COUNT.has(from) && DISCRETE_COUNT.has(to)) {
    return numericQty;
  }

  throw new Error(`Incompatible inventory unit conversion from "${fromUnit}" to "${toUnit}".`);
}

export function canConvertInventoryUnit(fromUnit, toUnit) {
  try {
    convertInventoryUnit(1, fromUnit, toUnit);
    return true;
  } catch {
    return false;
  }
}

