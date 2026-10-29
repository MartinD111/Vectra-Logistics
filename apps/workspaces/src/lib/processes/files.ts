import type { ProcessAttachment, ProcessProposal } from '../api/processes.api';
import { parseFile } from '../programBuilder/parse';
export type Rows = Record<string, unknown>[];
export type TextEncoding = 'utf-8' | 'windows-1250';
const dangerous = new Set(['__proto__', 'prototype', 'constructor']);

export function validateRows(value: unknown): Rows {
  if (!Array.isArray(value) || value.length > 2000) throw new Error('Vhod mora vsebovati največ 2.000 vrstic.');
  for (const row of value) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) throw new Error('Vsaka vrstica mora imeti poimenovana polja.');
    const keys = Object.keys(row);
    if (keys.length > 80 || keys.some(key => !key.trim() || key.length > 80 || dangerous.has(key))) throw new Error('Neveljavna imena ali preveč stolpcev.');
    for (const cell of Object.values(row)) {
      if (cell !== null && !['string', 'number', 'boolean'].includes(typeof cell)) throw new Error('Vrednosti morajo biti besedilo, števila ali prazne celice.');
      if (typeof cell === 'number' && !Number.isFinite(cell)) throw new Error('Neveljavno število.');
      if (typeof cell === 'string' && cell.length > 4000) throw new Error('Celica presega 4.000 znakov.');
    }
  }
  return value as Rows;
}
export async function readDataset(file: File, sheetName?: string, encoding: TextEncoding = 'utf-8'): Promise<{ sheets: string[]; sheet: string; rows: Rows }> {
  if (file.size > 3 * 1024 * 1024) throw new Error('Datoteka presega 3 MB.');
  const extension = file.name.split('.').pop()?.toLowerCase();
  if (extension === 'json') {
    const text = new TextDecoder(encoding, { fatal: true }).decode(await file.arrayBuffer());
    return { sheets: [], sheet: '', rows: validateRows(JSON.parse(text)) };
  }
  if (!['xlsx', 'xls', 'csv', 'txt'].includes(extension ?? '')) throw new Error('Za zagon uporabite XLSX, CSV, TXT s tabelo ali JSON. MSG in dokumentne predloge še potrebujejo adapter.');
  let input = file;
  if (extension === 'csv' || extension === 'txt') {
    let text: string;
    try { text = new TextDecoder(encoding, { fatal: true }).decode(await file.arrayBuffer()); }
    catch { throw new Error('Kodiranje ni pravilno. Izberite UTF-8 ali Windows-1250.'); }
    // SheetJS handles quoted delimiters/newlines. TXT must be a headered table;
    // unknown fixed-width layouts require a reviewed parser adapter, never guessing.
    input = new File([text], 'table.csv', { type: 'text/csv' });
    const xlsx = await import('xlsx');
    const workbook = xlsx.read(text, { type: 'string', raw: true });
    const sheet = workbook.SheetNames[0];
    const matrix = xlsx.utils.sheet_to_json<unknown[]>(workbook.Sheets[sheet], { header: 1, blankrows: false });
    if (!matrix.length) return { sheets: [], sheet: '', rows: [] };
    const headers = matrix[0].map(value => String(value ?? '').trim());
    if (new Set(headers).size !== headers.length || headers.some(key => !key)) throw new Error('Tabela potrebuje enolične neprazne naslove stolpcev.');
    return { sheets: [], sheet: '', rows: validateRows(matrix.slice(1).map(row => Object.fromEntries(headers.map((key, i) => [key, row[i] ?? null])))) };
  }
  const workbook = await parseFile(input);
  const sheet = sheetName ?? workbook.sheets[0];
  if (!sheet || !workbook.sheets.includes(sheet)) throw new Error('Izberite veljaven list.');
  return { sheets: workbook.sheets, sheet, rows: validateRows(workbook.readSheet(sheet).rows) };
}
export async function readEvidence(file: File, encoding: TextEncoding = 'utf-8'): Promise<ProcessAttachment> {
  if (file.size > 3 * 1024 * 1024) throw new Error('Priponka presega 3 MB.');
  const extension = file.name.split('.').pop()?.toLowerCase();
  let text: string;
  if (['txt', 'csv', 'json'].includes(extension ?? '')) {
    try { text = new TextDecoder(encoding, { fatal: true }).decode(await file.arrayBuffer()); }
    catch { throw new Error('Preverite kodiranje besedilne priponke.'); }
  } else if (['xlsx', 'xls'].includes(extension ?? '')) {
    const workbook = await parseFile(file);
    text = JSON.stringify(workbook.sheets.map(name => ({ sheet: name, ...workbook.readSheet(name) })));
  } else throw new Error('Za opis procesa dodajte TXT, CSV, JSON ali Excel. Za MSG/PDF/DOCX podporo je potreben naslednji adapter.');
  if (!text.trim() || text.includes('\u0000')) throw new Error('Priponka je prazna ali vsebuje nepodprto binarno vsebino.');
  if (text.length > 20000) throw new Error('Priponka presega 20.000 znakov. Dodajte manjši reprezentativen vzorec.');
  return { name: file.name, text };
}
export function csvOutput(columns: { key: string; label: string }[], rows: Rows): string {
  const quote = (value: unknown) => {
    let text = String(value ?? '');
    if (typeof value === 'string' && /^\s*[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
  };
  return '\uFEFF' + [columns.map(column => quote(column.label)).join(';'), ...rows.map(row => columns.map(column => quote(row[column.key])).join(';'))].join('\r\n');
}
export async function downloadOutput(output: ProcessProposal['outputs'][number], rows: Rows) {
  let blob: Blob;
  if (output.format === 'csv') blob = new Blob([csvOutput(output.columns, rows)], { type: 'text/csv;charset=utf-8' });
  else {
    const xlsx = await import('xlsx');
    const workbook = xlsx.utils.book_new();
    const matrix = [output.columns.map(column => column.label), ...rows.map(row => output.columns.map(column => row[column.key] ?? ''))];
    const sheet = xlsx.utils.aoa_to_sheet(matrix);
    xlsx.utils.book_append_sheet(workbook, sheet, output.name.replace(/[\\/?*\[\]:]/g, '').slice(0,31) || 'Export');
    blob = new Blob([xlsx.write(workbook, { type: 'array', bookType: 'xlsx' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a'); link.href = url;
  link.download = `${output.name.replace(/[<>:"/\\|?*]/g, '_').slice(0,100)}.${output.format}`;
  link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
