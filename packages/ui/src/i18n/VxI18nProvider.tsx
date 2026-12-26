'use client';

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  formatDate as formatDateBase,
  formatNumber as formatNumberBase,
  resolveLocale,
  translate,
  translatePlural,
  type PluralKey,
  type PlainKey,
  type TranslateVars,
  type VxLocale,
} from './translate';

export const VX_LOCALE_STORAGE_KEY = 'vectra:locale';
export const VX_LOCALE_CHANGE_EVENT = 'vectra:locale-change';

function readClientLocale(): VxLocale | null {
  if (typeof window === 'undefined') return null;
  try {
    const stored = window.localStorage?.getItem(VX_LOCALE_STORAGE_KEY);
    if (stored) return resolveLocale(stored);
  } catch {
    // Storage access can throw in restricted browser contexts; fall back to document attribute.
  }
  const attr = window.document?.documentElement?.getAttribute('data-vx-locale');
  return attr ? resolveLocale(attr) : null;
}

export interface VxI18n {
  locale: VxLocale;
  t(key: PlainKey, vars?: TranslateVars): string;
  tn(key: PluralKey, count: number, vars?: TranslateVars): string;
  formatNumber(value: number, options?: Intl.NumberFormatOptions): string;
  formatDate(value: Date | number, options?: Intl.DateTimeFormatOptions): string;
}

const bundles = new Map<VxLocale, VxI18n>();

/** One bundle per locale, shared across providers so t/tn identities stay stable. */
function bundleFor(locale: VxLocale): VxI18n {
  const cached = bundles.get(locale);
  if (cached) return cached;
  const bundle: VxI18n = {
    locale,
    t: (key, vars) => translate(key, vars, locale),
    tn: (key, count, vars) => translatePlural(key, count, vars, locale),
    formatNumber: (value, options) => formatNumberBase(value, locale, options),
    formatDate: (value, options) => formatDateBase(value, locale, options),
  };
  bundles.set(locale, bundle);
  return bundle;
}

// Default is the en bundle so useT() never throws without a provider.
const VxI18nContext = createContext<VxI18n>(bundleFor('en'));

export function VxI18nProvider({ locale, children }: { locale?: VxLocale; children: ReactNode }) {
  const propLocale = resolveLocale(locale);
  const [clientLocale, setClientLocale] = useState<VxLocale | null>(null);

  useEffect(() => {
    const sync = (event?: Event) => {
      if (event && 'detail' in event && typeof (event as CustomEvent<unknown>).detail === 'string') {
        setClientLocale(resolveLocale((event as CustomEvent<string>).detail));
        return;
      }
      setClientLocale(readClientLocale());
    };
    sync();
    window.addEventListener('storage', sync);
    window.addEventListener(VX_LOCALE_CHANGE_EVENT, sync);
    return () => {
      window.removeEventListener('storage', sync);
      window.removeEventListener(VX_LOCALE_CHANGE_EVENT, sync);
    };
  }, []);

  const resolved = clientLocale ?? propLocale;
  const value = useMemo(() => bundleFor(resolved), [resolved]);
  return <VxI18nContext.Provider value={value}>{children}</VxI18nContext.Provider>;
}

export function useT(): VxI18n {
  return useContext(VxI18nContext);
}
