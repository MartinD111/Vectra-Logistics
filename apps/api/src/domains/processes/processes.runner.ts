import { processRows } from '../../core/program-runtime/dataOperations';
import { lookupRows } from '../../core/program-runtime/lookup';
import { parseNumericValue } from '../../core/program-runtime/numbers';
import { proposalIssues, type ProcessProposal } from './processes.contract';
import type { Row } from '../../core/program-runtime/types';

export function executeProcess(proposal: ProcessProposal, inputs: Record<string, Row[]>,resolvedSources:ReadonlySet<string>=new Set(),resolvedTemplates:ReadonlySet<string>=new Set()): Record<string, Row[]> {
  const issues = proposalIssues(proposal,resolvedSources,resolvedTemplates);
  if (issues.length) throw new Error(issues.join(' '));
  const datasets: Record<string, Row[]> = Object.create(null) as Record<string, Row[]>;
  const vars: Row = {};
  const withinBudget = () => {
    for (const rows of Object.values(datasets)) {
      if (rows.some(row => Object.values(row).some(value => typeof value === 'number' && !Number.isFinite(value)))) {
        throw new Error('Izračun vsebuje neveljavno ali preveliko število.');
      }
    }
    if (JSON.stringify(datasets).length > 2_000_000) throw new Error('Rezultat je prevelik. Zmanjšajte vhod ali število korakov.');
  };
  const names = new Set(proposal.sources.map(source => source.id));
  if (Object.keys(inputs).some(id => !names.has(id))) throw new Error('Vhod vsebuje neznan vir.');
  for (const source of proposal.sources) {
    if (!Object.hasOwn(inputs, source.id)) throw new Error(`Manjka vhod: ${source.name}`);
    for (const [index, row] of inputs[source.id].entries()) {
      for (const field of source.fields) {
        if (!Object.hasOwn(row, field)) throw new Error(`${source.name}, vrstica ${index + 1}: manjka ${field}`);
      }
    }
    datasets[source.id] = inputs[source.id];
  }
  for (const step of proposal.steps) {
    const rows = datasets[step.source];
    try {
      datasets[step.id] = step.kind === 'process'
        ? processRows(step.operation, rows, vars, { maxCellChars: 4000, maxBytes: 1_000_000 })
        : lookupRows({ ...step, dataSource: { blockId: step.source }, lookupSource: { blockId: step.reference }, duplicates: 'error' }, rows, datasets[step.reference]);
    } catch (error) { throw new Error(`${step.label}: ${(error as Error).message}`); }
    if (datasets[step.id].length > 2000) throw new Error('Rezultat presega omejitev 2.000 vrstic.');
    withinBudget();
  }
  for (const view of proposal.views) {
    let sum = 0;
    const columns = [...view.columns, ...(view.valueColumn ? [view.valueColumn] : [])];
    for (const row of datasets[view.source]) {
      for (const column of columns) if (!Object.hasOwn(row, column)) throw new Error(`${view.name}: manjka stolpec ${column}`);
      if (view.kind === 'sum') {
        sum += parseNumericValue(row[view.valueColumn!]);
        if (!Number.isFinite(sum)) throw new Error(`${view.name}: vsota presega dovoljeno območje.`);
      }
    }
  }
  for (const output of proposal.outputs) {
    for (const row of datasets[output.source]) {
      for (const column of output.columns) {
        if (!Object.hasOwn(row, column.key) || row[column.key] === null || row[column.key] === undefined) {
          throw new Error(`${output.name}: manjka izvozna vrednost ${column.key}`);
        }
      }
    }
  }
  withinBudget();
  return datasets;
}
