import type { Row } from './types';

function escapeCell(value: unknown): string {
  const text = String(value ?? '');
  return /[\t\r\n"]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Align heterogeneous rows by keys; never rely on object insertion order. */
export function rowsToTsv(rows: Row[], limit?: number): string {
  if (!rows.length) return '';
  const columns = [...new Set(rows.flatMap((row) => Object.keys(row)))];
  const shown = limit === undefined ? rows : rows.slice(0, limit);
  return [columns.map(escapeCell).join('\t'), ...shown.map((row) =>
    columns.map((column) => escapeCell(row[column])).join('\t'))].join('\n');
}
