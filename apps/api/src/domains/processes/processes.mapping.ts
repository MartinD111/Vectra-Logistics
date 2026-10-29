import { createHash } from 'crypto';
import { AppError } from '../../core/errors/AppError';
import { parseNumericValue } from '../../core/program-runtime/numbers';
import { RowsSchema, SourceMappingSchema, type SourceMapping } from './processes.contract';

export const MAX_EXTRACTED_BYTES = 2 * 1024 * 1024;
export function decodeSourceText(bytes: Buffer, encoding: SourceMapping['encoding']): string {
  if (!bytes.length || bytes.length > MAX_EXTRACTED_BYTES) throw new AppError(400, 'Besedilni vzorec je prazen ali presega 2 MiB.');
  // Archives/MSG/PDF are stored as originals, never expanded by this TXT parser.
  if (bytes.subarray(0,2).toString() === 'PK' || bytes.subarray(0,4).toString() === '%PDF' || bytes.subarray(0,4).equals(Buffer.from('d0cf11e0','hex'))) throw new AppError(400, 'Za binarno ali stisnjeno datoteko potrebujete ustrezen adapter.');
  if (bytes.subarray(0,2).equals(Buffer.from('fffe','hex')) || bytes.subarray(0,2).equals(Buffer.from('feff','hex')) || (encoding !== 'utf-8' && bytes.subarray(0,3).equals(Buffer.from('efbbbf','hex')))) throw new AppError(400, 'Oznaka kodiranja se ne ujema s potrjeno preslikavo.');
  let text: string;
  try { text = new TextDecoder(encoding,{fatal:true}).decode(bytes); }
  catch { throw new AppError(400, 'Datoteka ne uporablja potrjenega kodiranja.'); }
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffd]/u.test(text)) throw new AppError(400, 'Besedilo vsebuje nepodprte znake ali nejasno kodiranje.');
  return text;
}
function selectLiteral(value: string, prefix: string, suffix?: string): string {
  const start = value.indexOf(prefix);
  if (start < 0) return '';
  if (value.indexOf(prefix,start + prefix.length) >= 0) throw new AppError(400, 'Vzorec sporočila ni enoličen. Potrdite natančnejšo preslikavo.');
  const tail = value.slice(start + prefix.length);
  if (!suffix) return tail.split(/\r\n|\n|\r/,1)[0];
  const end = tail.indexOf(suffix);
  if (end < 0) throw new AppError(400, 'Oblika sporočila se je spremenila.');
  return tail.slice(0,end);
}
function scalar(value: string, field: SourceMapping['fields'][number]): string | number | null {
  const text = field.trim ? value.trim() : value;
  if (!text.trim()) {
    if (field.required) throw new AppError(400, `Manjka obvezno polje ${field.field}.`);
    return null;
  }
  if (text.length > 4000) throw new AppError(400, `Polje ${field.field} je preobsežno.`);
  if (field.conversion === 'text') return text;
  if (field.conversion === 'number') {
    try { return parseNumericValue(text); } catch { throw new AppError(400, `Polje ${field.field} ni veljavno število.`); }
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text) || !Number.isFinite(Date.parse(text)) || new Date(text).toISOString().slice(0,10) !== text) throw new AppError(400, `Polje ${field.field} potrebuje datum YYYY-MM-DD.`);
  return text;
}
export interface MappingMessage { identity: string; subject: string; body: string; receivedAt: string }
export function previewSourceMapping(definition: SourceMapping, bytes: Buffer, message: MappingMessage, assetId: string) {
  if (message.identity.length > 500 || message.subject.length > 2000 || message.body.length > 20000 || assetId.length > 80 || message.receivedAt.length > 50) throw new AppError(400, 'Metapodatki sporočila so preobsežni.');
  const parsed = SourceMappingSchema.safeParse(definition);
  if (!parsed.success) throw new AppError(400, 'Preslikava ni veljavna.');
  const mapping = parsed.data, text = decodeSourceText(bytes,mapping.encoding);
  const lines = text.split(/\r\n|\n|\r/);
  if (lines.at(-1) === '') lines.pop();
  const header = mapping.layout.kind === 'delimited' && mapping.layout.header;
  if (lines.length > 2000 + (header ? 1 : 0) || !lines.length) throw new AppError(400, 'Dovoljenih je največ 2000 podatkovnih vrstic.');
  if (header && mapping.layout.kind === 'delimited' && JSON.stringify(lines.shift()!.split(mapping.layout.delimiter)) !== JSON.stringify(mapping.layout.columns)) throw new AppError(400, 'Glava priponke se ne ujema s potrjeno preslikavo.');
  if (!lines.length) throw new AppError(400, 'Priponka ne vsebuje podatkovnih vrstic.');
  const provenance: { row: number; messageIdentity: string; receivedAt: string; assetId: string; contentHash: string }[] = [];
  const fieldSources = Object.fromEntries(mapping.fields.map(field => [field.field,field.source]));
  const hash = createHash('sha256').update(bytes).digest('hex');
  const rows = lines.map((line,index) => {
    if (!line.length || line.length > 20000) throw new AppError(400, 'Prazna ali preobsežna vrstica priponke.');
    let cells: Record<string,string>;
    if (mapping.layout.kind === 'delimited') {
      const values = line.split(mapping.layout.delimiter);
      if (values.length !== mapping.layout.columns.length) throw new AppError(400, `Spremenjena oblika priponke v vrstici ${index + 1 + (header ? 1 : 0)}.`);
      cells = Object.fromEntries(mapping.layout.columns.map((column,i) => [column,values[i]]));
    } else {
      if (line.length !== mapping.layout.rowLength) throw new AppError(400, 'Dolžina vrstice se ne ujema s potrjeno preslikavo.');
      cells = Object.fromEntries(mapping.layout.columns.map(column => [column.name,line.slice(column.start,column.start + column.length)]));
    }
    const row = Object.fromEntries(mapping.fields.map(field => {
      const value = field.source.kind === 'column' ? cells[field.source.column] : selectLiteral(field.source.kind === 'subject' ? message.subject : message.body,field.source.prefix,field.source.suffix);
      return [field.field,scalar(value,field)];
    }));
    if (mapping.identity.fields.some(field => row[field] === null)) throw new AppError(400, 'Manjka potrjeni identifikator zapisa.');
    provenance.push({row:index + 1 + (header ? 1 : 0),messageIdentity:message.identity,receivedAt:message.receivedAt,assetId,contentHash:hash});
    return row;
  });
  const validated = RowsSchema.safeParse(rows);
  if (!validated.success || JSON.stringify(rows).length > 800000) throw new AppError(400, 'Normalizirani podatki presegajo dovoljene meje.');
  const result = { rows:validated.data,provenance,fieldSources,contentHash:hash };
  if (JSON.stringify(result).length > 2_000_000) throw new AppError(400, 'Normalizirani podatki in sledljivost presegajo dovoljene meje.');
  return result;
}
