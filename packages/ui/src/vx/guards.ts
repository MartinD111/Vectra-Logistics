export const DENY_LIST = [
  'cancel',
  'save',
  'confirm',
  'ok',
  'yes',
  'no',
  'submit',
  'continue',
  'done',
  'close',
  'retry',
  'clear',
  'nothing here',
  'no data',
  'no results',
  'no items',
] as const;

/** Trim, strip trailing punctuation ([.!?…]) and lowercase so labels compare loosely. */
export function normalizeLabel(label: string): string {
  return label.trim().replace(/[.!?…]+$/u, '').trim().toLowerCase();
}

/**
 * Dev/test-time guard: throws when a label is empty, generic or equal to its sibling label.
 * Never throws in production so a copy mistake can not take a screen down.
 */
export function assertSpecificLabel(label: string, other?: string): void {
  if (typeof process !== 'undefined' && process.env.NODE_ENV === 'production') return;
  const normalized = normalizeLabel(label);
  const isGeneric = (DENY_LIST as readonly string[]).includes(normalized);
  const isDuplicate = other !== undefined && normalized === normalizeLabel(other);
  if (normalized === '' || isGeneric || isDuplicate) {
    throw new Error(`[vx] label "${label}" is empty, generic or duplicated`);
  }
}
