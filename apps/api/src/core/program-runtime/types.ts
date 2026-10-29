// Pure shared calculation contracts; browser paths re-export this implementation.
export type Row = Record<string, unknown>;
export interface DataSourceRef { blockId: string; port?: string }
export interface LookupBlock {
  dataSource: DataSourceRef;
  lookupSource: DataSourceRef;
  leftKey: string;
  rightKey: string;
  normalization: 'exact' | 'trim' | 'trim-upper';
  duplicates: 'error';
  unmatched: 'keep' | 'error';
  columns: { from: string; into: string }[];
  statusColumn: string;
}
