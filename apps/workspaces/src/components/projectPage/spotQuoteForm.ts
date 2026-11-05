import type { SpotQuoteCosts, SpotQuoteEquipment, SpotQuoteInput } from '../../lib/api/fleet.api';

type NumericKey = 'margin_pct' | 'distance_km' | 'driver_days' | keyof SpotQuoteCosts;
export type SpotQuoteForm = Record<NumericKey, string> & {
  origin: string; destination: string; equipment: SpotQuoteEquipment;
};

export const SPOT_COST_FIELDS: { key: NumericKey; label: string; min: number; max: number; integer?: boolean }[] = [
  { key: 'distance_km', label: 'Road distance (km)', min: Number.MIN_VALUE, max: 20000 },
  { key: 'driver_days', label: 'Paid driver days', min: 1, max: 90, integer: true },
  { key: 'consumption_l_100km', label: 'Consumption (L/100km)', min: Number.MIN_VALUE, max: 150 },
  { key: 'fuel_price_eur_l', label: 'Fuel (€/L)', min: 0, max: 10 },
  { key: 'toll_rate_eur_km', label: 'Tolls (€/km)', min: 0, max: 10 },
  { key: 'driver_cost_eur_day', label: 'Driver (€/day)', min: 0, max: 5000 },
  { key: 'overhead_eur_km', label: 'Overhead (€/km)', min: 0, max: 20 },
];

export function initialSpotQuoteForm(markup = 12): SpotQuoteForm {
  return { origin: 'Ljubljana', destination: 'Munich', equipment: 'tautliner', margin_pct: String(markup),
    distance_km: '', driver_days: '', consumption_l_100km: '', fuel_price_eur_l: '',
    toll_rate_eur_km: '', driver_cost_eur_day: '', overhead_eur_km: '' };
}

export function buildSpotQuoteInput(form: SpotQuoteForm): { input: SpotQuoteInput; error?: never } | { error: string; input?: never } {
  const origin = form.origin.trim(), destination = form.destination.trim();
  if (origin.length < 2 || origin.length > 80 || destination.length < 2 || destination.length > 80) {
    return { error: 'Enter an origin and destination from the supported city list.' };
  }
  const values: Partial<Record<NumericKey, number>> = {};
  for (const field of [{ key: 'margin_pct' as const, label: 'Markup on cost (%)', min: 0, max: 50 }, ...SPOT_COST_FIELDS]) {
    const raw = form[field.key].trim();
    if (!raw && field.key !== 'margin_pct') continue;
    const value = Number(raw.replace(',', '.'));
    if (!raw || !/^-?(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(raw) || !Number.isFinite(value)
      || value < field.min || value > field.max || ('integer' in field && field.integer && !Number.isInteger(value))) {
      return { error: `${field.label}: enter ${'integer' in field && field.integer ? 'a whole number' : 'a number'} ${field.min === Number.MIN_VALUE ? 'greater than 0' : `from ${field.min}`} up to ${field.max}.` };
    }
    values[field.key] = value;
  }
  if (!['tautliner', 'mega', 'reefer', 'container'].includes(form.equipment)) return { error: 'Select supported equipment.' };
  const { margin_pct, distance_km, driver_days, ...costs } = values;
  return { input: { origin, destination, equipment: form.equipment, margin_pct,
    ...(distance_km === undefined ? {} : { distance_km }),
    ...(driver_days === undefined ? {} : { driver_days }),
    ...(Object.keys(costs).length ? { costs } : {}),
  } };
}
