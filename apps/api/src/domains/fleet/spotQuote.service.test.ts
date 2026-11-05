import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AppError } from '../../core/errors/AppError';
import { spotQuoteService } from './spotQuote.service';

const route = { origin: 'Ljubljana', destination: 'Munich', equipment: 'tautliner' };
const explicit = { ...route, distance_km: 1000, driver_days: 2, margin_pct: 20, costs: {
  consumption_l_100km: 30, fuel_price_eur_l: 1.5, toll_rate_eur_km: 0.2,
  driver_cost_eur_day: 250, overhead_eur_km: 0.1,
} };

test('independent explicit cost example reconciles cost, markup and selling-price margin', () => {
  const quote = spotQuoteService.calculate(explicit);
  assert.deepEqual([quote.breakdown.fuel_eur, quote.breakdown.tolls_eur, quote.breakdown.driver_eur,
    quote.breakdown.overhead_eur], [450, 200, 500, 100]);
  assert.equal(quote.break_even_eur, 1250);
  assert.equal(quote.break_even_eur_per_km, 1.25);
  assert.equal(quote.suggested_rate_eur, 1500);
  assert.equal(quote.profit_eur, 250);
  assert.equal(quote.effective_margin_pct, 16.67);
  assert.equal(quote.assumptions.distance_source, 'user');
  assert.equal(quote.assumptions.driver_days_source, 'user');
  assert.deepEqual(Object.values(quote.assumptions.cost_sources), Array(5).fill('user'));
  assert.equal(quote.assumptions.reference_rates_verified_at, null);
  assert.ok(Number.isFinite(Date.parse(quote.assumptions.generated_at)));
});

test('legacy request defaults stay available and transparently identify unverified model inputs', () => {
  const quote = spotQuoteService.calculate({ origin: ' ljubljana ', destination: 'MUNICH' });
  assert.equal(quote.origin, 'Ljubljana');
  assert.equal(quote.destination, 'Munich');
  assert.equal(quote.equipment, 'tautliner');
  assert.equal(quote.margin_pct, 12);
  assert.equal(quote.assumptions.distance_source, 'model');
  assert.equal(quote.assumptions.driver_days_source, 'model');
  assert.deepEqual(Object.values(quote.assumptions.cost_sources), Array(5).fill('illustrative-default'));
  const b = quote.breakdown;
  assert.equal(b.fuel_eur, Math.round(quote.distance_km / 100 * b.consumption_l_100km * b.fuel_price_eur_l * 100) / 100);
  assert.match(quote.note, /not a market offer/);
});

test('fractional costs retain exact rates and rounded components sum to the visible total', () => {
  const quote = spotQuoteService.calculate({ ...explicit, distance_km: 123.45, costs: {
    ...explicit.costs, fuel_price_eur_l: 1.615, toll_rate_eur_km: 0.445,
  } });
  assert.equal(quote.breakdown.fuel_price_eur_l, 1.615);
  assert.equal(quote.breakdown.toll_rate_eur_km, 0.445);
  const b = quote.breakdown;
  assert.equal(quote.break_even_eur, Math.round((b.fuel_eur + b.tolls_eur + b.driver_eur + b.overhead_eur) * 100) / 100);
});

test('zero-priced costs and zero markup are explicit overrides, never replaced by defaults', () => {
  const quote = spotQuoteService.calculate({ ...explicit, margin_pct: 0, costs: {
    consumption_l_100km: 30, fuel_price_eur_l: 0, toll_rate_eur_km: 0,
    driver_cost_eur_day: 0, overhead_eur_km: 0,
  } });
  assert.equal(quote.break_even_eur, 0);
  assert.equal(quote.suggested_rate_eur, 0);
  assert.equal(quote.effective_margin_pct, 0);
  assert.equal(quote.assumptions.cost_sources.fuel_price_eur_l, 'user');
});

test('decimal half cents round up without binary floating-point loss', () => {
  const quote = spotQuoteService.calculate({ ...explicit, distance_km: 1, margin_pct: 0, costs: {
    consumption_l_100km: 100, fuel_price_eur_l: 1.005, toll_rate_eur_km: 0,
    driver_cost_eur_day: 0, overhead_eur_km: 0,
  } });
  assert.equal(quote.breakdown.fuel_eur, 1.01);
  assert.equal(quote.break_even_eur, 1.01);
  assert.equal(quote.suggested_rate_eur, 1.01);
});

test('planning days change at the configured budget boundary; user days remain explicit', () => {
  assert.equal(spotQuoteService.calculate({ ...route, distance_km: 612 }).days, 1);
  assert.equal(spotQuoteService.calculate({ ...route, distance_km: 613 }).days, 2);
  assert.equal(spotQuoteService.calculate({ ...route, distance_km: 613, driver_days: 3 }).days, 3);
});

for (const [name, patch] of Object.entries({
  whitespace: { origin: '   ' }, unknown: { origin: 'Atlantis' }, ambiguous: { origin: 'Ma' },
  same: { destination: 'Ljubljana' }, distance: { distance_km: 0 }, negative: { distance_km: -1 },
  infinity: { distance_km: Infinity }, nan: { margin_pct: NaN }, tooFar: { distance_km: 20001 },
  tooHighMarkup: { margin_pct: 51 }, negativeMarkup: { margin_pct: -1 },
  fractionalDays: { driver_days: 1.5 }, emptyDays: { driver_days: 0 }, tooManyDays: { driver_days: 91 },
  wrongType: { distance_km: '100' }, unknownField: { arbitrary: 1 },
  negativeCost: { costs: { toll_rate_eur_km: -1 } }, oversizedCost: { costs: { fuel_price_eur_l: 11 } },
  zeroConsumption: { costs: { consumption_l_100km: 0 } },
  wrongCost: { costs: { fuel_price_eur_l: '1.5' } }, extraCost: { costs: { fake: 1 } },
})) {
  test(`invalid ${name} input is rejected with 400`, () => {
    assert.throws(() => spotQuoteService.calculate({ ...route, ...patch }),
      (error: unknown) => error instanceof AppError && error.status === 400);
  });
}

test('unique city prefixes remain compatible and the city list is immutable between requests', () => {
  assert.equal(spotQuoteService.calculate({ ...route, origin: 'Ljublj' }).origin, 'Ljubljana');
  const cities = spotQuoteService.listCities(); cities[0].name = 'changed';
  assert.equal(spotQuoteService.listCities()[0].name, 'Ljubljana');
});
