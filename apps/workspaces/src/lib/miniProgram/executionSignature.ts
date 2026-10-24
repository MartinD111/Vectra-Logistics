import type { Block } from './blocks';

/** Display-only edits must not rerun the dataset pipeline. Order/IDs still matter. */
export function executionSignature(blocks: Block[]): string {
  return JSON.stringify(blocks.map((block) => {
    const base = { id: block.id, kind: block.kind, when: block.when, dataSource: 'dataSource' in block ? block.dataSource : undefined };
    switch (block.kind) {
      case 'columns': return { ...base, columns: block.columns };
      case 'transform': return { ...base, steps: block.steps };
      case 'lookup': { const { label: _label, ...execution } = block; return execution; }
      case 'data-process': return { ...base, operation: block.operation };
      case 'form': return { ...base, fields: block.fields, target: block.target };
      case 'code': return { ...base, code: block.code };
      case 'plugin': return { ...base, pluginId: block.pluginId, version: block.version, config: block.config };
      case 'telematics-source': return { ...base, vehicleFilter: block.vehicleFilter, limit: block.limit };
      default: return base;
    }
  }));
}
