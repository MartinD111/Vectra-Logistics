'use client';

import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Loader2, Calculator } from 'lucide-react';
import type { SpotQuoteBlock as SpotQuoteBlockType } from '@/lib/projectPage/blocks';
import { useQuoteCities, useSpotQuote } from '@/lib/hooks/useFleet';
import { useAuth } from '@/context/AuthContext';
import type { SpotQuote } from '@/lib/api/fleet.api';
import { buildSpotQuoteInput, initialSpotQuoteForm, SPOT_COST_FIELDS, type SpotQuoteForm } from './spotQuoteForm';

const EQUIPMENT = ['tautliner', 'mega', 'reefer', 'container'] as const;
const eur = (value: number) => value.toLocaleString(undefined, { style: 'currency', currency: 'EUR', minimumFractionDigits: 2 });
const sourceLabel = (source: string) => source === 'user' ? 'Your input' : 'Illustrative default';

export function SpotQuoteView({ block }: { block: SpotQuoteBlockType }) {
  const { data: cities, isError: citiesError } = useQuoteCities();
  const quote = useSpotQuote();
  const { user } = useAuth();
  const id = `spotquote-${block.id}-${useId()}`;
  const scope = `${user?.company_id ?? ''}:${user?.id ?? ''}:${block.id}:${block.defaultMarginPct ?? 12}`;
  const currentScope = useRef(scope);
  currentScope.current = scope;
  const request = useRef(0);
  const [form, setForm] = useState(() => initialSpotQuoteForm(block.defaultMarginPct));
  const [error, setError] = useState<string | null>(null);
  const [completed, setCompleted] = useState<{ scope: string; formKey: string; quote: SpotQuote } | null>(null);
  const formKey = JSON.stringify(form);
  const result = completed?.scope === scope && completed.formKey === formKey ? completed.quote : null;
  const { reset } = quote;

  useEffect(() => {
    request.current += 1;
    setForm(initialSpotQuoteForm(block.defaultMarginPct));
    setCompleted(null); setError(null); reset();
    return () => { request.current += 1; };
  }, [scope, block.defaultMarginPct, reset]);

  function change(key: keyof SpotQuoteForm, value: string) {
    request.current += 1;
    setCompleted(null); setError(null);
    setForm((previous) => ({ ...previous, [key]: value }));
  }

  function calculate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (quote.isPending || !user?.company_id) return;
    const parsed = buildSpotQuoteInput(form);
    if (parsed.input === undefined) { setError(parsed.error); return; }
    const requestId = ++request.current;
    setError(null); setCompleted(null);
    quote.mutate(parsed.input, {
      onSuccess: (data) => {
        if (requestId !== request.current || currentScope.current !== scope) return;
        if (!data.assumptions) { setError('Estimate details are unavailable. Refresh and try again.'); return; }
        setCompleted({ scope, formKey, quote: data });
      },
      onError: (cause) => {
        if (requestId === request.current && currentScope.current === scope) setError(cause instanceof Error ? cause.message : 'Could not calculate the estimate. Try again.');
      },
    });
  }

  const inputClass = 'saas-input !py-2 text-sm w-full min-w-0 focus-visible:ring-2 focus-visible:ring-primary-500';
  return (
    <section className="saas-card !p-4 min-w-0" aria-labelledby={`${id}-title`}>
      <h3 id={`${id}-title`} className="text-sm font-bold text-gray-900 dark:text-white mb-2 flex items-center gap-1.5">
        <Calculator className="w-4 h-4 text-gray-400" aria-hidden="true" /> {block.title || 'Spot cost estimate'}
      </h3>
      <p className="text-xs text-gray-500 mb-3">Calculate from costs. This is an estimate, not a market offer.</p>
      <datalist id={`${id}-cities`}>
        {(cities ?? []).map((city) => <option key={city.name} value={city.name}>{city.country}</option>)}
      </datalist>
      <form onSubmit={calculate} noValidate aria-busy={quote.isPending} aria-describedby={`${id}-help`}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {(['origin', 'destination'] as const).map((key) => (
            <div key={key} className="min-w-0">
              <label htmlFor={`${id}-${key}`} className="label-xs">{key === 'origin' ? 'Origin' : 'Destination'}</label>
              <input id={`${id}-${key}`} list={`${id}-cities`} value={form[key]} onChange={(event) => change(key, event.target.value)}
                className={inputClass} maxLength={80} autoComplete="off" required />
            </div>
          ))}
          <div className="min-w-0">
            <label htmlFor={`${id}-equipment`} className="label-xs">Equipment</label>
            <select id={`${id}-equipment`} value={form.equipment} onChange={(event) => change('equipment', event.target.value)} className={inputClass}>
              {EQUIPMENT.map((item) => <option key={item} value={item}>{item[0].toUpperCase() + item.slice(1)}</option>)}
            </select>
          </div>
          <div className="min-w-0">
            <label htmlFor={`${id}-margin_pct`} className="label-xs">Markup on cost (%)</label>
            <input id={`${id}-margin_pct`} inputMode="decimal" value={form.margin_pct} onChange={(event) => change('margin_pct', event.target.value)} className={inputClass} required />
          </div>
        </div>
        <details className="mt-3 rounded-lg border border-gray-200 dark:border-slate-700 p-3">
          <summary className="text-xs font-semibold cursor-pointer focus-visible:ring-2 focus-visible:ring-primary-500">Your cost assumptions (optional)</summary>
          <p id={`${id}-help`} className="mt-2 text-xs text-gray-500">Leave blank to use illustrative defaults. Reference prices are unverified; their date is unknown. Enter all costs on the same VAT basis.</p>
          <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-2">
            {SPOT_COST_FIELDS.map((field) => (
              <div key={field.key} className="min-w-0">
                <label htmlFor={`${id}-${field.key}`} className="label-xs">{field.label}</label>
                <input id={`${id}-${field.key}`} inputMode={field.integer ? 'numeric' : 'decimal'} value={form[field.key]}
                  onChange={(event) => change(field.key, event.target.value)} className={inputClass} placeholder="Use model default" />
              </div>
            ))}
          </div>
        </details>
        {citiesError && <p className="mt-2 text-xs text-gray-500">City suggestions are unavailable. You can retry with a supported city name.</p>}
        <button type="submit" disabled={quote.isPending || !user?.company_id}
          className="mt-3 w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-primary-600 text-white text-sm font-semibold hover:bg-primary-700 disabled:opacity-60 focus-visible:ring-2 focus-visible:ring-primary-500">
          {quote.isPending ? <Loader2 className="w-4 h-4 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Calculator className="w-4 h-4" aria-hidden="true" />}
          {quote.isPending ? 'Calculating…' : 'Calculate estimate'}
        </button>
      </form>
      {error && <p role="alert" className="mt-2 text-xs text-red-600 dark:text-red-400">{error}</p>}
      {result && (
        <div className="mt-3 space-y-3 text-xs" role="status" aria-live="polite">
          <p className="font-semibold text-gray-900 dark:text-white break-words">{result.origin} → {result.destination} · {result.equipment}</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div className="rounded-lg bg-gray-50 dark:bg-slate-800/60 p-3">
              <p className="label-xs">Break-even cost</p><p className="text-lg font-bold">{eur(result.break_even_eur)}</p>
              <p>{result.break_even_eur_per_km.toFixed(2)} €/km</p>
            </div>
            <div className="rounded-lg bg-primary-50 dark:bg-primary-900/20 p-3">
              <p className="label-xs">Cost-based selling price (+{result.margin_pct}%)</p><p className="text-lg font-bold">{eur(result.suggested_rate_eur)}</p>
              <p>Estimated profit {eur(result.profit_eur)} · margin on selling price {result.effective_margin_pct}%</p>
            </div>
          </div>
          <dl className="rounded-lg border border-gray-200 dark:border-slate-700 p-3 space-y-2">
            {[
              ['Fuel', result.breakdown.fuel_eur, `${result.breakdown.consumption_l_100km} L/100km × ${result.breakdown.fuel_price_eur_l} €/L`],
              ['Tolls', result.breakdown.tolls_eur, `${result.breakdown.toll_rate_eur_km} €/km`],
              ['Driver', result.breakdown.driver_eur, `${result.days} days × ${result.breakdown.driver_cost_eur_day} €/day`],
              ['Overhead', result.breakdown.overhead_eur, `${result.breakdown.overhead_eur_km} €/km`],
            ].map(([label, value, hint]) => (
              <div key={String(label)} className="flex flex-wrap justify-between gap-x-3 gap-y-1">
                <dt className="min-w-0">{label}<span className="block text-gray-500 break-words">{hint}</span></dt>
                <dd className="font-semibold">{eur(Number(value))}</dd>
              </div>
            ))}
          </dl>
          <div className="space-y-1 text-gray-500 break-words">
            <p>Distance: {result.distance_km} km · {result.assumptions.distance_source === 'user' ? 'Your input' : 'Estimated: great-circle × 1.27, not road routing'}</p>
            <p>Driver days: {result.days} · {result.assumptions.driver_days_source === 'user' ? 'Your input' : `Planning model: ${result.assumptions.average_speed_kmh} km/h, ${result.assumptions.planning_drive_hours_per_day} h/day`}</p>
            {SPOT_COST_FIELDS.filter((field) => field.key !== 'distance_km' && field.key !== 'driver_days').map((field) => (
              <p key={field.key}>{field.label}: {sourceLabel(result.assumptions.cost_sources[field.key as keyof typeof result.assumptions.cost_sources])}</p>
            ))}
            <p>Reference price date: unknown · Model {result.assumptions.model_version}</p>
            <p>Calculated: {new Date(result.assumptions.generated_at).toLocaleString()} (not a price update)</p>
            <p>{result.note}</p>
          </div>
        </div>
      )}
    </section>
  );
}
