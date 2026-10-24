import type { Block, BlockKind } from './blocks';
import { validateLookup } from './lookup';
import { validExpression, validOperation } from './dataOperations';
import { validWorkbookSheets } from './workbook';

type RecordValue = Record<string, unknown>;
type Validator = (value: unknown) => boolean;
const object = (value: unknown): value is RecordValue => !!value && typeof value === 'object' && !Array.isArray(value);
const string: Validator = (value) => typeof value === 'string';
const boolean: Validator = (value) => typeof value === 'boolean';
const strings: Validator = (value) => Array.isArray(value) && value.every(string);
const oneOf = (...values: string[]): Validator => (value) => typeof value === 'string' && values.includes(value);
const positive: Validator = (value) => typeof value === 'number' && Number.isFinite(value) && value > 0;
const integer: Validator = (value) => positive(value) && Number.isInteger(value);

const stepRules: Record<string, Record<string, Validator>> = {
  trim: { column: string },
  case: { column: string, mode: oneOf('upper', 'lower', 'title') },
  replace: { column: string, find: string, replace: string },
  extract: { column: string, pattern: string, into: string },
  split: { column: string, delimiter: string, into: strings },
  concat: { columns: strings, separator: string, into: string },
  computed: { left: string, right: string, into: string, operator: oneOf('+', '-', '*', '/') },
  rename: { column: string, to: string },
  drop: { column: string },
  filter: { column: string, condition: oneOf('equals', 'not_equals', 'contains', 'not_empty', 'gt', 'lt', 'regex') },
  code: { code: string },
};

function validStep(value: unknown): boolean {
  if (!object(value) || typeof value.op !== 'string' || !Object.hasOwn(stepRules, value.op)) return false;
  if (!Object.entries(stepRules[value.op]).every(([key, validate]) => validate(value[key]))) return false;
  if (value.id !== undefined && !string(value.id)) return false;
  if (value.regex !== undefined && !boolean(value.regex)) return false;
  if (value.value !== undefined && !string(value.value)) return false;
  if (value.op === 'filter' && value.condition !== 'not_empty' && !string(value.value)) return false;
  return true;
}

const columns: Validator = (value) => Array.isArray(value) && value.every((column) =>
  object(column) && string(column.key) && string(column.label) && boolean(column.included) &&
  oneOf('text', 'number', 'date', 'email', 'empty')(column.type));
const fields: Validator = (value) => Array.isArray(value) && value.every((field) =>
  object(field) && string(field.key) && string(field.label) &&
  oneOf('text', 'number', 'date', 'select', 'checkbox', 'textarea')(field.type) &&
  (field.required === undefined || boolean(field.required)) &&
  (field.options === undefined || strings(field.options)) &&
  (field.defaultValue === undefined || ['string', 'boolean'].includes(typeof field.defaultValue) || typeof field.defaultValue === 'number' && Number.isFinite(field.defaultValue)) &&
  (field.placeholder === undefined || string(field.placeholder)));

// All recognized optional fields live here too, not just fields in factory defaults.
const rules: Partial<Record<BlockKind, Record<string, Validator>>> = {
  'file-input': { label: string, accept: (value) => Array.isArray(value) && value.every(oneOf('xlsx', 'csv', 'zip')), multiple: boolean, headerAutoDetect: boolean },
  'paste-input': { label: string, delimiter: oneOf('tab', 'comma', 'auto'), hasHeader: boolean, placeholder: string },
  'telematics-source': { label: string, dataMode: oneOf('fleet_vitals_live', 'fuel_and_idle_history', 'driver_safety_leaderboard', 'dtc_fault_log'), timeRange: oneOf('today', 'last_24h', 'last_7d', 'last_30d'), vehicleFilter: string, limit: integer },
  form: { title: string, fields, target: oneOf('vars', 'records'), submitLabel: string },
  dropdown: { label: string, varKey: string, items: string, placeholder: string },
  columns: { columns },
  transform: { steps: (value) => Array.isArray(value) && value.every(validStep) },
  'data-process': { label: string, operation: validOperation },
  page: { label: string },
  workbook: { label: string, fileName: string, sheets: validWorkbookSheets },
  'text-report': { label: string, template: string, rowTemplate: string, separator: string, fileName: string, subject: string },
  lookup: { label: string, lookupSource: (value) => object(value) && string(value.blockId) && Object.keys(value).every(key => key === 'blockId'), leftKey: string, rightKey: string, normalization: oneOf('exact', 'trim', 'trim-upper'), columns: (value) => Array.isArray(value) && value.length > 0 && value.every(mapping => object(mapping) && string(mapping.from) && string(mapping.into)), duplicates: oneOf('error'), unmatched: oneOf('keep', 'error'), statusColumn: string },
  code: { code: string },
  table: { columns: strings, emptyText: string, maxHeight: positive },
  export: { label: string, formats: (value) => Array.isArray(value) && value.length > 0 && value.every(oneOf('xlsx', 'csv', 'pdf')), fileName: string, saveToFolder: boolean },
  copy: { label: string, source: string, rowSeparator: string, showPreview: boolean },
  document: { label: string, template: string, mode: oneOf('per-row', 'once'), output: oneOf('eml', 'pdf', 'print'), fileName: string, eml: (value) => object(value) && ['to', 'cc', 'subject'].every((key) => value[key] === undefined || string(value[key])) },
  records: { title: string, fields: strings },
  text: { html: string },
  'tsv-output': { label: string, maxRows: integer },
};

export function generatedBlockFields(kind: BlockKind): string[] {
  return Object.keys(rules[kind] ?? {});
}

export function validateGeneratedBlock(block: RecordValue): string | null {
  const kind = block.kind as BlockKind;
  const validators = rules[kind];
  if (block.when !== undefined && !validExpression(block.when)) return 'Invalid block condition.';
  if (!validators) return 'Unsupported block kind.';
  for (const [key, validate] of Object.entries(validators)) {
    if (block[key] !== undefined && !validate(block[key])) {
      const hint = key === 'fields' && kind === 'records' ? ' Expected an array of column-name strings, not form field objects. Execution history is built into the player; do not generate a records block for history.'
        : key === 'fields' && kind === 'form' ? ' Fields need key/label strings and type text, number, date, select, checkbox or textarea. options must be string[]; required boolean; defaultValue string/number/boolean. Omit unused optional fields rather than returning null.'
        : key === 'columns' && kind === 'table' ? ' Expected string[] of exact source column names, or [] for all columns. Column objects belong to workbook or columns blocks, not table.' : '';
      return `Invalid "${key}" on "${kind}" block.${hint}`;
    }
  }
  if (block.dataSource !== undefined && (!object(block.dataSource) || !string(block.dataSource.blockId) ||
    (block.dataSource.port !== undefined && !string(block.dataSource.port)))) return 'Invalid data-source reference.';
  if (kind === 'lookup' && block.id !== undefined) return validateLookup(block);
  return null;
}

/** Assign step IDs only after validation; generated transform steps may omit them. */
export function normalizeGeneratedSteps(block: Block, makeId: () => string): void {
  if (block.kind === 'transform') block.steps = block.steps.map((step) => ({ ...step, id: makeId() }));
}
