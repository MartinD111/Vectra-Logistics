import * as xlsx from 'xlsx';
import JSZip from 'jszip';
import type { Row } from './blocks';
import { expression, numeric } from './dataOperations';
import { validWorkbookSheets, renderText, type WorkbookSheet } from './workbook';

/** Styled workbooks reuse SheetJS data/format serialization, with a small OOXML style layer. */
export async function workbookBlob(sheets: WorkbookSheet[], outputs: Record<string, Row[]>, vars: Row): Promise<Blob> {
  if (!validWorkbookSheets(sheets)) throw new Error('Invalid Excel document definition');
  const wb = xlsx.utils.book_new();
  const layouts: { header: number; title: boolean; theme: string }[] = [];
  for (const sheet of sheets) {
    if (!Object.hasOwn(outputs, sheet.source.blockId)) throw new Error('Excel source is not ready');
    const columns = sheet.columns.filter(c => c.when === undefined || !!expression(c.when, {}, vars));
    if (!columns.length) throw new Error('Excel document has no visible columns');
    const rows = outputs[sheet.source.blockId];
    const title = sheet.title ? renderText(sheet.title, undefined, vars) : '';
    const matrix: unknown[][] = [...(title ? [[title]] : []), columns.map(c => c.label), ...rows.map(row => columns.map(c => row[c.key] ?? null))];
    if (sheet.totals?.length) matrix.push(columns.map((c, i) => sheet.totals!.includes(c.key) ? rows.reduce((sum, row) => sum + numeric(row[c.key]), 0) : i === 0 ? 'Total' : null));
    const ws = xlsx.utils.aoa_to_sheet(matrix);
    ws['!cols'] = columns.map(c => ({ wch: c.width ?? 20 }));
    if (title && columns.length > 1) ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: columns.length - 1 } }];
    const header = title ? 1 : 0;
    ws['!autofilter'] = { ref: xlsx.utils.encode_range({ r: header, c: 0 }, { r: Math.max(header, header + rows.length), c: columns.length - 1 }) };
    for (let r = header + 1; r < matrix.length; r++) for (let c = 0; c < columns.length; c++) {
      const cell = ws[xlsx.utils.encode_cell({ r, c })];
      if (cell && columns[c].numberFormat) cell.z = columns[c].numberFormat;
    }
    xlsx.utils.book_append_sheet(wb, ws, sheet.name);
    layouts.push({ header: header + 1, title: !!title, theme: sheet.theme ?? 'blue' });
  }
  const zip = await JSZip.loadAsync(xlsx.write(wb, { bookType: 'xlsx', type: 'array' }));
  let styles = await zip.file('xl/styles.xml')!.async('string');
  const append = (tag: string, additions: string[]): number => {
    const pattern = new RegExp(`<${tag} count="(\\d+)">([\\s\\S]*?)<\\/${tag}>`);
    const match = styles.match(pattern);
    if (!match) throw new Error(`Unsupported Excel style table ${tag}`);
    const start = Number(match[1]);
    styles = styles.replace(pattern, `<${tag} count="${start + additions.length}">${match[2]}${additions.join('')}</${tag}>`);
    return start;
  };
  const font = append('fonts', ['<font><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/><b/></font>', '<font><sz val="14"/><color rgb="FF172554"/><name val="Calibri"/><b/></font>']);
  const fill = append('fills', ['1E3A8A', '0E7490', '374151'].map(color => `<fill><patternFill patternType="solid"><fgColor rgb="FF${color}"/><bgColor indexed="64"/></patternFill></fill>`));
  const border = append('borders', ['<border><left style="thin"><color rgb="FFE5E7EB"/></left><right style="thin"><color rgb="FFE5E7EB"/></right><top style="thin"><color rgb="FFE5E7EB"/></top><bottom style="thin"><color rgb="FFE5E7EB"/></bottom><diagonal/></border>']);
  const xfs = styles.match(/<cellXfs count="\d+">([\s\S]*?)<\/cellXfs>/)![1].match(/<xf\b[^>]*\/>|<xf\b[^>]*>[\s\S]*?<\/xf>/g)!;
  const variants: string[] = [], styleIds = new Map<string, number>();
  const styleFor = (base: number, role: string, theme: string) => {
    const key = `${base}:${role}:${theme}`;
    if (!styleIds.has(key)) {
      const id = xfs.length + variants.length;
      let xf = xfs[base] ?? xfs[0];
      xf = xf.replace(/\s(?:fontId|fillId|borderId|applyFont|applyFill|applyBorder)="[^"]*"/g, '');
      const color = theme === 'cyan' ? 1 : theme === 'gray' ? 2 : 0;
      variants.push(xf.replace('<xf ', `<xf fontId="${role === 'header' ? font : role === 'title' ? font + 1 : 0}" fillId="${role === 'header' ? fill + color : 0}" borderId="${border}" applyFont="1" applyFill="1" applyBorder="1" `));
      styleIds.set(key, id);
    }
    return styleIds.get(key)!;
  };
  for (const [i, layout] of layouts.entries()) {
    const path = `xl/worksheets/sheet${i + 1}.xml`;
    const xml = await zip.file(path)!.async('string');
    zip.file(path, xml.replace(/<c\b([^>]*)>/g, (whole, attrs: string) => {
      const r = Number(attrs.match(/\br="[A-Z]+(\d+)"/)?.[1]);
      const base = Number(attrs.match(/\bs="(\d+)"/)?.[1] ?? 0);
      const id = styleFor(base, r === layout.header ? 'header' : layout.title && r === 1 ? 'title' : 'body', layout.theme);
      return `<c${attrs.replace(/\s+s="\d+"/, '')} s="${id}">`;
    }));
  }
  append('cellXfs', variants);
  zip.file('xl/styles.xml', styles);
  return new Blob([await zip.generateAsync({ type: 'arraybuffer' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

