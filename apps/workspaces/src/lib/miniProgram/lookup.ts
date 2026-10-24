import type { LookupBlock, Row } from './blocks';

export const LOOKUP_AI_CAPABILITIES = `Supported two-source key lookup. For key matching use a separate lookup BLOCK (never a transform step). Its dataSource and lookupSource must name two earlier dataset blocks; labeled file-input/paste-input blocks are independent inputs, not attachments. Configure leftKey/rightKey, normalization exact|trim|trim-upper, columns:[{from,into}], duplicates:error, unmatched:keep|error, statusColumn. It preserves left order and duplicates, copies only mapped right columns, never overwrites left columns, stops on duplicate nonblank reference keys and requires both inputs loaded. Status is matched|unmatched|empty-key; use a table to show nonmatches, and point tables/exports explicitly to the lookup or subsequent projection. Use columns blocks for known header aliases before matching. Lookup itself only matches rows. Use data-process for totals/LF/T1 and workbook for styled documents; repeated imported headers receive stable suffixes such as Damage (2).`;

const safeName = (value: unknown): value is string => typeof value === 'string' && !!value.trim() &&
  !['__proto__', 'prototype', 'constructor'].includes(value);
const reference = (value: unknown): boolean => !!value && typeof value === 'object' &&
  safeName((value as { blockId?: unknown }).blockId) &&
  Object.keys(value).every(key => key === 'blockId');

/** Also used at runtime for saved configurations that did not pass AI validation. */
export function validateLookup(block: Record<string, unknown>): string | null {
  if (!reference(block.dataSource) || !reference(block.lookupSource)) return 'Match data needs two explicit dataset sources (no ports).';
  if (!safeName(block.leftKey) || !safeName(block.rightKey) || !safeName(block.statusColumn)) return 'Match keys and status column must be nonempty, safe column names.';
  if (!['exact', 'trim', 'trim-upper'].includes(String(block.normalization)) ||
    block.duplicates !== 'error' || !['keep', 'error'].includes(String(block.unmatched))) return 'Invalid match normalization or duplicate/unmatched policy.';
  if (!Array.isArray(block.columns) || !block.columns.length || !block.columns.every(value =>
    value && typeof value === 'object' && safeName(value.from) && safeName(value.into) &&
    Object.keys(value).every(key => ['from', 'into'].includes(key)))) return 'Match data needs explicit from/into column mappings.';
  const targets = block.columns.map(value => value.into);
  if (new Set([...targets, block.statusColumn]).size !== targets.length + 1) return 'Match output columns must be unique, including the status column.';
  return null;
}

/** A bounded left lookup: one output per left row, never a many-to-many expansion. */
export function lookupRows(block: LookupBlock, left: Row[], right: Row[]): Row[] {
  const invalid = validateLookup(block as unknown as Record<string, unknown>);
  if (invalid) throw new Error(invalid);
  const leftColumns = new Set(left.flatMap(row => Object.keys(row)));
  const rightColumns = new Set(right.flatMap(row => Object.keys(row)));
  if (left.length && !leftColumns.has(block.leftKey)) throw new Error(`Left key column "${block.leftKey}" is missing.`);
  for (const column of [block.rightKey, ...block.columns.map(mapping => mapping.from)]) {
    if (right.length && !rightColumns.has(column)) throw new Error(`Reference column "${column}" is missing.`);
  }
  for (const column of [block.statusColumn, ...block.columns.map(mapping => mapping.into)]) {
    if (leftColumns.has(column)) throw new Error(`Match output "${column}" would overwrite a left column. Choose a new name.`);
  }
  const keyOf = (value: unknown): string => {
    if (value === null || value === undefined) return '';
    if (typeof value !== 'string' && (typeof value !== 'number' || !Number.isFinite(value))) {
      throw new Error('Match keys must be text or finite numbers.');
    }
    const text = String(value);
    if (!text.trim()) return '';
    return block.normalization === 'exact' ? text : block.normalization === 'trim' ? text.trim() : text.trim().toUpperCase();
  };
  const index = new Map<string, Row>();
  for (const [i, row] of right.entries()) {
    const key = keyOf(Object.hasOwn(row, block.rightKey) ? row[block.rightKey] : undefined);
    if (!key) continue; // Blank reference keys can never match blank source keys.
    if (index.has(key)) throw new Error(`Duplicate reference key at row ${i + 1}. Correct duplicates before matching.`);
    index.set(key, row);
  }
  return left.map((row, i) => {
    const key = keyOf(Object.hasOwn(row, block.leftKey) ? row[block.leftKey] : undefined);
    const match = key ? index.get(key) : undefined;
    if (!match && block.unmatched === 'error') throw new Error(`No reference match for left row ${i + 1}${key ? '' : ' (empty key)'}.`);
    return { ...row, ...Object.fromEntries(block.columns.map(mapping => [mapping.into,
      match && Object.hasOwn(match, mapping.from) ? match[mapping.from] ?? null : null,
    ])), [block.statusColumn]: match ? 'matched' : key ? 'unmatched' : 'empty-key' };
  });
}
