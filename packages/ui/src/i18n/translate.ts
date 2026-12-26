import { en } from './en';
import { sl } from './sl';

export type VxLocale = 'en' | 'sl';

type EnDict = typeof en;
type PluralBase<K> = K extends `${infer B}_one` ? B : never;

export type PluralKey = PluralBase<keyof EnDict>;
export type PlainKey = Exclude<keyof EnDict, `${string}_one` | `${string}_other`>;
export type TranslationKey = PlainKey | PluralKey;
export type TranslateVars = Record<string, string | number>;

const dictionaries: Record<VxLocale, Record<string, string>> = { en, sl };

function isDev(): boolean {
  return typeof process !== 'undefined' && process.env.NODE_ENV !== 'production';
}

function lookup(rawKey: string, locale: VxLocale): string {
  const dict = dictionaries[locale] ?? dictionaries.en;
  return dict[rawKey] ?? dictionaries.en[rawKey] ?? rawKey;
}

function interpolate(template: string, key: string, vars?: TranslateVars): string {
  const reported = new Set<string>();
  return template.replace(/\{(\w+)\}/g, (literal: string, name: string) => {
    const value = vars ? vars[name] : undefined;
    if (value === undefined) {
      if (isDev() && !reported.has(name)) {
        reported.add(name);
        console.error('[i18n] missing var', key, name);
      }
      return literal;
    }
    return String(value);
  });
}

export function translate(key: PlainKey, vars?: TranslateVars, locale: VxLocale = 'en'): string {
  return interpolate(lookup(key, locale), key, vars);
}

export function translatePlural(
  key: PluralKey,
  count: number,
  vars?: TranslateVars,
  locale: VxLocale = 'en',
): string {
  const category = new Intl.PluralRules(locale).select(count);
  const rawKey = `${key}_${category === 'one' ? 'one' : 'other'}`;
  return interpolate(lookup(rawKey, locale), key, { count, ...vars });
}

/** Resolves supported locale tags ('sl', 'sl-SI', etc.) to a VxLocale, falling back to 'en'. */
export function resolveLocale(input: string | undefined): VxLocale {
  if (!input) return 'en';
  const normalized = input.trim().toLowerCase();
  if (normalized === 'sl' || normalized.startsWith('sl-') || normalized.startsWith('sl_')) {
    return 'sl';
  }
  return 'en';
}

export function formatNumber(value: number, locale: VxLocale, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(locale, options).format(value);
}

export function formatDate(value: Date | number, locale: VxLocale, options?: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(locale, options).format(value);
}

export function formatCurrency(value: number, currency: string, locale: VxLocale): string {
  return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(value);
}
