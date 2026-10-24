import { getDataSource, type Block, type DataSourceRef } from './blocks';
import { operationSources } from './dataOperations';

export function blockSources(block: Block): DataSourceRef[] {
  const primary = getDataSource(block);
  return [...(primary ? [primary] : []),
    ...(block.kind === 'lookup' ? [block.lookupSource] : []),
    ...(block.kind === 'data-process' ? operationSources(block.operation) : []),
    ...(block.kind === 'workbook' ? block.sheets.map(sheet => sheet.source) : []),
  ];
}
