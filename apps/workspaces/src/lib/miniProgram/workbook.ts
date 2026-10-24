import type { DataSourceRef, Row } from './blocks';
import { safeColumn, validExpression, type Expression } from './dataOperations';

export interface WorkbookColumn { key: string; label: string; width?: number; numberFormat?: string; when?: Expression }
export interface WorkbookSheet {
  name: string; source: DataSourceRef; columns: WorkbookColumn[]; title?: string;
  theme?: 'blue' | 'cyan' | 'gray'; totals?: string[];
}
export function validWorkbookSheets(value: unknown): value is WorkbookSheet[] {
  if (!Array.isArray(value) || !value.length || value.length > 20) return false;
  const names = new Set<string>();
  return value.every(s => {
    if (!s || typeof s !== 'object' || typeof s.name !== 'string' || !s.name.trim() || s.name.length > 31 || /[\\/?*\[\]:]/.test(s.name) || names.has(s.name.toLowerCase())) return false;
    names.add(s.name.toLowerCase());
    if (!s.source || !safeColumn(s.source.blockId) || Object.keys(s.source).some(k => k !== 'blockId')) return false;
    if (!Array.isArray(s.columns) || !s.columns.length || s.columns.length > 100 || new Set(s.columns.map((c: WorkbookColumn) => c.key)).size !== s.columns.length) return false;
    if (!s.columns.every((c: WorkbookColumn) => c && safeColumn(c.key) && typeof c.label === 'string' && c.label.length <= 200 && (c.width === undefined || Number.isFinite(c.width) && c.width > 0 && c.width <= 100) && (c.numberFormat === undefined || typeof c.numberFormat === 'string' && c.numberFormat.length <= 64) && (c.when === undefined || validExpression(c.when)) && Object.keys(c).every(k => ['key', 'label', 'width', 'numberFormat', 'when'].includes(k)))) return false;
    return (s.title === undefined || typeof s.title === 'string' && s.title.length <= 1000) && (s.theme === undefined || ['blue', 'cyan', 'gray'].includes(s.theme)) &&
      (s.totals === undefined || Array.isArray(s.totals) && s.totals.every((k: unknown) => s.columns.some((c: WorkbookColumn) => c.key === k))) && Object.keys(s).every(k => ['name', 'source', 'columns', 'title', 'theme', 'totals'].includes(k));
  });
}
export function renderText(template: string, row: Row | undefined, vars: Row): string {
  return template.replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (_, key: string) => {
    const value = key.startsWith('vars.') ? vars[key.slice(5)] : key.startsWith('var.') ? vars[key.slice(4)] : row?.[key] ?? vars[key];
    return value == null ? '' : String(value);
  });
}
export function reportText(template: string, rowTemplate: string, separator: string, rows: Row[], vars: Row): string {
  // Substitute the rows token separately so row contents never become template instructions.
  const rendered = rows.map(row => renderText(rowTemplate, row, vars)).join(separator);
  return template.split('{{rows}}').map(part => renderText(part, rows[0], vars)).join(rendered);
}

/** Load workbook/ZIP libraries only when an Excel document is requested. */
export async function workbookBlob(sheets: WorkbookSheet[], outputs: Record<string, Row[]>, vars: Row): Promise<Blob> {
  return (await import('./workbookExport')).workbookBlob(sheets, outputs, vars);
}

export const REPORTS_CONTRACT = `workbook block {label,fileName,sheets:[{name,source:{blockId},title?,theme?:"blue"|"cyan"|"gray",columns:[{key,label,width?,numberFormat?,when?:expression}],totals?:[column keys]}] produces a styled XLSX with titles/merged title cells, headers/colors/borders, widths, numeric formats and optional final totals. Each sheet references an earlier dataset. Create several workbook blocks for separate downloads such as WAG, eTL, MRN, VIN, sequence and damage reports. Conditional columns use variable expressions (e.g. T1); filter/project separate source datasets when needed. text-report block {label,template,rowTemplate,separator,fileName,subject,dataSource?} previews/copies exact plain text and can download EML, never sends mail. {{rows}} expands rowTemplate for every row joined by separator. {{Column name}} uses exact column names including spaces; {{vars.prefix.metric}} uses published aggregate values; {{vars.key}} uses form variables. Create separate text-report blocks for separate emails. File names/titles/subjects allow variable placeholders.`;
