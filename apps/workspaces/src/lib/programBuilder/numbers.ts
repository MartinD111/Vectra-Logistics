/** Decimal comma is accepted; when both separators occur, the last is decimal. */
export function parseNumericValue(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value !== 'string') throw new Error('A numeric value is required. Check missing cells.');
  let text = value.trim().replace(/^(?:EUR|USD|GBP|[€$£])\s*/i, '')
    .replace(/\s*(?:EUR|USD|GBP|[€$£])$/i, '').trim();
  const accounting = /^\(.*\)$/.test(text);
  if (accounting) text = text.slice(1, -1);
  if (accounting && /^[+-]/.test(text)) throw new Error('Use parentheses or a minus sign, not both.');
  // Spaces and apostrophes are grouping separators, not arbitrary junk to strip.
  if (/[\s'’]/.test(text)) {
    if (!/^[+-]?\d{1,3}(?:[\s'’]\d{3})+(?:[.,]\d+)?$/.test(text)) {
      throw new Error('Invalid thousands grouping. Check the number format.');
    }
    text = text.replace(/[\s'’]/g, '');
  }
  if (!/^[+-]?\d+(?:[.,]\d+)*$/.test(text)) {
    throw new Error('Invalid numeric value. Use digits and a decimal comma or point.');
  }
  const comma = text.lastIndexOf(',');
  const dot = text.lastIndexOf('.');
  if (comma >= 0 && dot >= 0) {
    const decimal = comma > dot ? ',' : '.';
    const grouping = decimal === ',' ? '.' : ',';
    const parts = text.split(decimal);
    const escaped = grouping === '.' ? '\\.' : ',';
    if (parts.length !== 2 || !new RegExp(`^[+-]?\\d{1,3}(?:${escaped}\\d{3})+$`).test(parts[0]) || !/^\d+$/.test(parts[1])) {
      throw new Error('Invalid mixed number separators. Check the number format.');
    }
    text = `${parts[0].split(grouping).join('')}.${parts[1]}`;
  } else {
    const separator = comma >= 0 ? ',' : '.';
    const parts = text.split(separator);
    if (parts.length > 2) {
      if (!/^[+-]?\d{1,3}$/.test(parts[0]) || !parts.slice(1).every((part) => /^\d{3}$/.test(part))) {
        throw new Error('Invalid thousands grouping. Check the number format.');
      }
      text = parts.join('');
    } else {
      text = text.replace(',', '.');
    }
  }
  const number = Number(text) * (accounting ? -1 : 1);
  if (!Number.isFinite(number)) throw new Error('Numeric value is outside the supported range.');
  return number;
}
