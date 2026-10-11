import { nextTabIndex } from './roving';

/** Palette-style navigation: moves within the list and stops at both ends (never wraps). */
export function clampIndex(count: number, current: number, key: string): number | null {
  if (count <= 0) return null;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  if (key === 'ArrowDown') return Math.min(current + 1, count - 1);
  if (key === 'ArrowUp') return Math.max(current - 1, 0);
  return null;
}

/** First-letter type-ahead. Searches after `current`, wraps, and skips disabled indexes. */
export function typeaheadIndex(
  labels: readonly string[],
  current: number,
  char: string,
  disabled?: ReadonlySet<number>,
): number | null {
  if (char.length !== 1 || !/^[a-z0-9]$/i.test(char)) return null;
  const count = labels.length;
  const needle = char.toLowerCase();
  for (let step = 1; step <= count; step += 1) {
    const index = (current + step) % count;
    if (disabled?.has(index)) continue;
    if (labels[index].trim().toLowerCase().startsWith(needle)) return index;
  }
  return null;
}

/** Vertical roving that wraps like nextTabIndex but skips disabled entries. */
export function nextEnabledIndex(
  count: number,
  current: number,
  key: string,
  isDisabled: (index: number) => boolean,
): number | null {
  let candidate: number | null = nextTabIndex(count, current, key, 'vertical');
  if (candidate === null) return null;
  const isEdgeKey = key === 'Home' || key === 'End';
  for (let attempt = 0; attempt < count; attempt += 1) {
    if (!isDisabled(candidate)) return candidate;
    const stepKey = isEdgeKey ? (key === 'Home' ? 'ArrowDown' : 'ArrowUp') : key;
    const next: number | null = nextTabIndex(count, candidate, stepKey, 'vertical');
    if (next === null) return null;
    candidate = next;
  }
  return null;
}
