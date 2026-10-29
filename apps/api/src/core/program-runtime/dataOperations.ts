import type { DataSourceRef, Row } from './types';
import { parseNumericValue } from './numbers';

export type Scalar = string | number | boolean | null;
export type Expression = { value: Scalar } | { column: string } | { variable: string } | { index: true } |
  { op: 'eq' | 'ne' | 'gt' | 'gte' | 'lt' | 'lte' | 'contains' | 'and' | 'or' | 'not' | 'add' | 'subtract' | 'multiply' | 'divide' | 'if' | 'concat' | 'number' | 'trim' | 'upper' | 'lower'; args: Expression[] };
export interface Metric { op: 'count' | 'sum' | 'distinctCount' | 'min' | 'max'; into: string; column?: string; empty?: 'zero' | 'error' }
export type DataOperation =
  | { op: 'derive'; fields: { into: string; expr: Expression }[] }
  | { op: 'filter'; predicate: Expression }
  | { op: 'aggregate'; groupBy: string[]; metrics: Metric[]; publishAs?: string }
  | { op: 'sort'; columns: { column: string; direction: 'asc' | 'desc' }[] }
  | { op: 'sequence'; column: string; into: string; firstLabel: string; laterLabel: string }
  | { op: 'select'; choices: { when: Expression; source: DataSourceRef }[]; fallback: DataSourceRef };

const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
export const safeColumn = (v: unknown): v is string => typeof v === 'string' && v.length <= 128 && !!v.trim() && !['__proto__', 'constructor', 'prototype'].includes(v);
const keys = (v: Record<string, unknown>, allowed: string[]) => Object.keys(v).every(k => allowed.includes(k));
const ref = (v: unknown) => object(v) && keys(v, ['blockId']) && safeColumn(v.blockId);
const arity: Record<string, [number, number]> = {
  eq: [2, 2], ne: [2, 2], gt: [2, 2], gte: [2, 2], lt: [2, 2], lte: [2, 2], contains: [2, 2],
  and: [1, 20], or: [1, 20], not: [1, 1], add: [2, 2], subtract: [2, 2], multiply: [2, 2], divide: [2, 2],
  if: [3, 3], concat: [1, 20], number: [1, 1], trim: [1, 1], upper: [1, 1], lower: [1, 1],
};
export function validExpression(value: unknown, depth = 0, budget = { nodes: 0 }): value is Expression {
  if (!object(value) || depth > 12 || ++budget.nodes > 200) return false;
  if (keys(value, ['value']) && Object.hasOwn(value, 'value')) return value.value === null || ['string', 'boolean'].includes(typeof value.value) || (typeof value.value === 'number' && Number.isFinite(value.value));
  if (keys(value, ['column']) && safeColumn(value.column)) return true;
  if (keys(value, ['variable']) && safeColumn(value.variable)) return true;
  if (keys(value, ['index']) && value.index === true) return true;
  const range = typeof value.op === 'string' && Object.hasOwn(arity, value.op) ? arity[value.op] : null;
  return !!range && keys(value, ['op', 'args']) && Array.isArray(value.args) && value.args.length >= range[0] && value.args.length <= range[1] && value.args.every(arg => validExpression(arg, depth + 1, budget));
}
export const numeric = parseNumericValue;
export function expression(expr: Expression, row: Row = {}, vars: Row = {}, index = 0): unknown {
  if ('value' in expr) return expr.value;
  if ('column' in expr) return Object.hasOwn(row, expr.column) ? row[expr.column] : null;
  if ('variable' in expr) return Object.hasOwn(vars, expr.variable) ? vars[expr.variable] : null;
  if ('index' in expr) return index + 1;
  const get = (i: number) => expression(expr.args[i], row, vars, index);
  // Conditional branches are lazy: an inactive arithmetic branch cannot fail a run.
  if (expr.op === 'if') return get(0) ? get(1) : get(2);
  if (expr.op === 'and') return expr.args.every(a => !!expression(a, row, vars, index));
  if (expr.op === 'or') return expr.args.some(a => !!expression(a, row, vars, index));
  const a = get(0), b = expr.args.length > 1 ? get(1) : null;
  switch (expr.op) {
    case 'eq': return a === b;
    case 'ne': return a !== b;
    case 'gt': return numeric(a) > numeric(b);
    case 'gte': return numeric(a) >= numeric(b);
    case 'lt': return numeric(a) < numeric(b);
    case 'lte': return numeric(a) <= numeric(b);
    case 'contains': return String(a ?? '').includes(String(b ?? ''));
    case 'not': return !a;
    case 'add': return numeric(a) + numeric(b);
    case 'subtract': return numeric(a) - numeric(b);
    case 'multiply': return numeric(a) * numeric(b);
    case 'divide': if (numeric(b) === 0) throw new Error('Division by zero'); return numeric(a) / numeric(b);
    case 'number': return numeric(a);
    case 'trim': return String(a ?? '').trim();
    case 'upper': return String(a ?? '').toUpperCase();
    case 'lower': return String(a ?? '').toLowerCase();
    case 'concat': {
      const parts = expr.args.map(arg => String(expression(arg, row, vars, index) ?? ''));
      if (parts.reduce((size, part) => size + part.length, 0) > 64000) throw new Error('Calculated text exceeds 64,000 characters');
      return parts.join('');
    }
  }
}
export function validOperation(v: unknown): v is DataOperation {
  if (!object(v)) return false;
  switch (v.op) {
    case 'derive': return keys(v, ['op', 'fields']) && Array.isArray(v.fields) && v.fields.length > 0 && v.fields.length <= 100 && v.fields.every(f => object(f) && keys(f, ['into', 'expr']) && safeColumn(f.into) && validExpression(f.expr)) && new Set(v.fields.map(f => f.into)).size === v.fields.length;
    case 'filter': return keys(v, ['op', 'predicate']) && validExpression(v.predicate);
    case 'sort': return keys(v, ['op', 'columns']) && Array.isArray(v.columns) && v.columns.length > 0 && v.columns.length <= 20 && v.columns.every(c => object(c) && keys(c, ['column', 'direction']) && safeColumn(c.column) && ['asc', 'desc'].includes(String(c.direction)));
    case 'sequence': return keys(v, ['op', 'column', 'into', 'firstLabel', 'laterLabel']) && safeColumn(v.column) && safeColumn(v.into) && typeof v.firstLabel === 'string' && typeof v.laterLabel === 'string';
    case 'select': return keys(v, ['op', 'choices', 'fallback']) && ref(v.fallback) && Array.isArray(v.choices) && v.choices.length <= 10 && v.choices.every(c => object(c) && keys(c, ['when', 'source']) && validExpression(c.when) && ref(c.source));
    case 'aggregate': {
      if (!keys(v, ['op', 'groupBy', 'metrics', 'publishAs']) || !Array.isArray(v.groupBy) || !v.groupBy.every(safeColumn) || new Set(v.groupBy).size !== v.groupBy.length || (v.publishAs !== undefined && !safeColumn(v.publishAs))) return false;
      if (!Array.isArray(v.metrics) || !v.metrics.length || v.metrics.length > 50 || !v.metrics.every(m => object(m) && keys(m, ['op', 'into', 'column', 'empty']) && safeColumn(m.into) && ['count', 'sum', 'distinctCount', 'min', 'max'].includes(String(m.op)) && (m.op === 'count' || safeColumn(m.column)) && (m.empty === undefined || ['zero', 'error'].includes(String(m.empty))))) return false;
      const names = [...v.groupBy, ...v.metrics.map(m => m.into)];
      return new Set(names).size === names.length && (!v.publishAs || v.groupBy.length === 0);
    }
    default: return false;
  }
}
export function operationSources(operation: DataOperation): DataSourceRef[] {
  return operation.op === 'select' ? [...operation.choices.map(c => c.source), operation.fallback] : [];
}
export function processRows(operation: DataOperation, rows: Row[], vars: Row, limits?: { maxCellChars: number; maxBytes: number }): Row[] {
  let resultBytes = 0;
  const checked = (row: Row): Row => {
    if (limits) {
      if (Object.values(row).some(value => typeof value === 'string' && value.length > limits.maxCellChars)) throw new Error('Calculated cell exceeds the server limit');
      resultBytes += JSON.stringify(row).length;
      if (resultBytes > limits.maxBytes) throw new Error('Calculated dataset exceeds the server limit');
    }
    return row;
  };
  if (!validOperation(operation)) throw new Error('Invalid declarative data operation');
  if (operation.op === 'select') throw new Error('Select requires evaluated source datasets');
  if (operation.op === 'derive') return rows.map((row, index) => {
    const output = { ...row };
    for (const field of operation.fields) {
      try {
        const value = expression(field.expr, output, vars, index);
        if (typeof value === 'number' && !Number.isFinite(value)) throw new Error('Numeric overflow');
        output[field.into] = value;
      }
      catch (error) { throw new Error(`Row ${index + 1}, column "${field.into}": ${(error as Error).message}`); }
    }
    return checked(output);
  });
  if (operation.op === 'filter') return rows.filter((row, i) => !!expression(operation.predicate, row, vars, i));
  if (operation.op === 'sort') return rows.map((row, i) => ({ row, i })).sort((a, b) => {
    for (const col of operation.columns) {
      const x = a.row[col.column], y = b.row[col.column];
      const diff = typeof x === 'number' && typeof y === 'number' ? x - y : String(x ?? '').localeCompare(String(y ?? ''));
      if (diff) return col.direction === 'asc' ? diff : -diff;
    }
    return a.i - b.i;
  }).map(item => item.row);
  if (operation.op === 'sequence') {
    const first = rows[0]?.[operation.column];
    let leftFirst = false, later = false;
    return rows.map(row => {
      if (row[operation.column] !== first) leftFirst = true;
      if (leftFirst && row[operation.column] === first) later = true;
      return checked({ ...row, [operation.into]: later ? operation.laterLabel : operation.firstLabel });
    });
  }
  const groups = new Map<string, { group: Row; rows: Row[] }>();
  if (!operation.groupBy.length) groups.set('[]', { group: {}, rows: [] });
  for (const row of rows) {
    for (const key of operation.groupBy) if (!Object.hasOwn(row, key)) throw new Error(`Missing group column "${key}"`);
    const key = JSON.stringify(operation.groupBy.map(col => row[col] ?? null));
    if (!groups.has(key)) groups.set(key, { group: Object.fromEntries(operation.groupBy.map(col => [col, row[col]])), rows: [] });
    groups.get(key)!.rows.push(row);
  }
  const result = [...groups.values()].map(({ group, rows: members }) => {
    const output = { ...group };
    for (const metric of operation.metrics) {
      if (metric.op === 'count') { output[metric.into] = members.length; continue; }
      if (metric.op === 'distinctCount') { output[metric.into] = new Set(members.map(row => JSON.stringify(row[metric.column!] ?? null))).size; continue; }
      const values = members.map((row, i) => {
        const raw = row[metric.column!];
        try { return (raw === null || raw === undefined || raw === '') && metric.empty === 'zero' ? 0 : numeric(raw); }
        catch { throw new Error(`Invalid or missing number in "${metric.column}" at group row ${i + 1}.`); }
      });
      output[metric.into] = metric.op === 'sum' ? values.reduce((a, b) => a + b, 0) : values.length ? values.reduce((a, b) => metric.op === 'min' ? Math.min(a, b) : Math.max(a, b)) : null;
      if (typeof output[metric.into] === 'number' && !Number.isFinite(output[metric.into])) throw new Error('Aggregate numeric overflow');
    }
    return output;
  });
  if (operation.publishAs) for (const [key, value] of Object.entries(result[0])) vars[`${operation.publishAs}.${key}`] = value;
  return result;
}

export const DATA_OPERATIONS_CONTRACT = `data-process block: {label,dataSource:{blockId},operation}. Expressions are ONLY {value:string|number|boolean|null}, {column:string}, {variable:string}, {index:true} (1-based), or {op,args:[expressions]}. Ops: eq,ne,gt,gte,lt,lte,contains,and,or,not,add,subtract,multiply,divide,if,concat,number,trim,upper,lower. if has [condition,then,else], lazy. Form shape: {title,target:"vars",submitLabel,fields:[{key,label,type:"text"|"number"|"date"|"select"|"checkbox"|"textarea",defaultValue?:string|number|boolean,options?:string[],required?:boolean,placeholder?:string}]}. A boolean control has type:"checkbox", defaultValue:false, never type:"boolean". Expressions read it with {variable:"key"}. Data operation shapes: {op:"derive",fields:[{into,expr}]} (fields evaluated in order); {op:"filter",predicate:expression}; {op:"aggregate",groupBy:[column names],metrics:[{op:"count"|"sum"|"distinctCount"|"min"|"max",column?:string,into:string,empty?:"zero"|"error"}],publishAs?:string}; publishAs ONLY with groupBy:[] exposes variables prefix.metricName. {op:"sort",columns:[{column,direction:"asc"|"desc"}]}; {op:"sequence",column,into,firstLabel,laterLabel} switches label at first return to first row's group after another group; {op:"select",choices:[{when:expression,source:{blockId}}],fallback:{blockId}}. All references must be earlier datasets. Processing block when:expression skips inactive branches. Compute LF via nested if/contains expressions, not JS. Group/count/sum and conditional assignments ARE supported. Filter unmatched rows before aggregating missing numeric values. Numeric blanks fail unless empty:"zero" explicitly. No eval/code/formulas. Keep every requested report, never claim arbitrary unsupported code is available.`;
