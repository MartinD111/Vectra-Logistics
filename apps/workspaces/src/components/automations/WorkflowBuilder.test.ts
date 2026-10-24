import { test } from 'node:test';
import assert from 'node:assert/strict';
import Module from 'node:module';
import type { Workflow } from '../../lib/api/workflows.api';

test('program action survives builder save/reopen and never falls back to notification for a dispatch trigger', () => {
  const loader = Module as unknown as { _load: (name: string, parent: unknown, main: boolean) => unknown };
  const original = loader._load;
  loader._load = (name, parent, main) => {
    if (name === '@/components/automations/NodeSidebar') return { __esModule: true, default: () => null };
    if (name === '@/lib/api/projects.api') return { projectsApi: {} };
    return original(name, parent, main);
  };
  try {
    const { nodesFromWorkflow, builderGraphFromState } = require('./WorkflowBuilder');
    const graph = { version: 1, nodes: [
      { id: 'manual', kind: 'trigger.manual', config: {} },
      { id: 'process', kind: 'action.program.run', config: { program_id: 'ec936152-7162-4f18-a539-18f322496c2d' } },
    ], edges: [{ from: 'manual', to: 'process' }] };
    const nodes = nodesFromWorkflow({ graph } as Workflow);
    assert.equal(nodes[1].kind, 'action.program.run');
    assert.deepEqual(builderGraphFromState(nodes), graph);
    assert.throws(() => builderGraphFromState([{ ...nodes[0], kind: 'trigger.dispatch' }, nodes[1]]), /ročni sprožilec/);
    assert.throws(() => builderGraphFromState([nodes[0], { ...nodes[1], config: {} }]), /Izberi mini program/);
  } finally { loader._load = original; }
});
