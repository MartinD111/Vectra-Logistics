import type { CopyBlock, Row } from './blocks';
import { rowsToTsv } from '../programBuilder/tsv';

/** Preview and clipboard must use exactly the same output, with no row limit. */
export function formatCopyOutput(data: Row[], block: Pick<CopyBlock, 'source' | 'rowSeparator'>): string {
  if (block.source === 'all') return rowsToTsv(data);
  const values = data.map(row => String(row[block.source] ?? ''));
  return (block.rowSeparator === undefined ? values : values.filter(value => value.trim() !== ''))
    .join(block.rowSeparator ?? '\n');
}
