import test from 'node:test';
import assert from 'node:assert/strict';
import Module from 'node:module';
import type { PageBlock } from '../../lib/projectPage/blocks';

interface Element { type: unknown; props: Record<string, any> }
function elements(tree: unknown): Element[] {
  if (Array.isArray(tree)) return tree.flatMap(elements);
  if (!tree || typeof tree !== 'object' || !('props' in tree)) return [];
  const node = tree as Element;
  return [node, ...elements(node.props.children)];
}

test('mini program picker lists only runnable project programs and preserves the page block identity', () => {
  const loader = Module as unknown as { _load: (name: string, parent: unknown, main: boolean) => unknown };
  const original = loader._load;
  const programs = [
    { id: 'legacy', name: 'Pipeline', config: { version: 1 } },
    { id: 'mini', name: 'VIN', config: { version: 2, blocks: [] } },
  ];
  loader._load = (name, parent, main) => name === '@/lib/hooks/useProjects'
    ? { usePrograms: (projectId: string) => {
      assert.equal(projectId, 'project-7');
      return { data: programs };
    } } : original(name, parent, main);
  delete require.cache[require.resolve('./PageBlockSettings')];
  try {
    const { PageBlockSettings } = require('./PageBlockSettings');
    let updated: PageBlock | undefined;
    function render(kind: 'mini-program' | 'program-link') {
      const picker = PageBlockSettings({
        block: { id: 'widget', kind, span: 'full', programId: null },
        projectId: 'project-7', onChange: (block: PageBlock) => { updated = block; },
      });
      return elements(picker.type(picker.props));
    }
    const tree = render('mini-program');
    assert.deepEqual(tree.filter(node => node.type === 'option').map(node => node.props.value), ['', 'mini']);
    tree.find(node => node.type === 'select')!.props.onChange({ target: { value: 'mini' } });
    assert.deepEqual(updated, { id: 'widget', kind: 'mini-program', span: 'full', programId: 'mini' });
    assert.deepEqual(render('program-link').filter(node => node.type === 'option').map(node => node.props.value),
      ['', 'legacy', 'mini']);
  } finally {
    delete require.cache[require.resolve('./PageBlockSettings')];
    loader._load = original;
  }
});

test('inline settings expose named 44px inputs and preserve block identity on edits', () => {
  const loader = Module as unknown as { _load: (name: string, parent: unknown, main: boolean) => unknown };
  const original = loader._load;
  loader._load = (name, parent, main) => name === '@/lib/hooks/useProjects'
    ? { usePrograms: () => ({ data: [] }) } : original(name, parent, main);
  try {
    const { PageBlockSettings } = require('./PageBlockSettings');
    const fixtures: PageBlock[] = [
      { id: 'heading', kind: 'heading', span: 'half', text: 'Title', level: 1 },
      { id: 'list', kind: 'list', span: 'third', html: '<ul><li>Note</li></ul>', style: 'bulleted' },
      { id: 'people', kind: 'people', span: 'full', title: 'Team' },
      { id: 'chart', kind: 'chart', span: 'half', title: 'Activity', source: 'activity-by-day', chartType: 'bar' },
      { id: 'kanban', kind: 'kanban', span: 'full', title: 'Tasks', columns: [{ id: 'column', title: 'Open', cards: [] }] },
      { id: 'fleet', kind: 'fleet-telematics', span: 'full', maxVehicles: 3 },
      { id: 'quote', kind: 'spot-quote', span: 'full', defaultMarginPct: 10 },
      { id: 'chat', kind: 'omni-chat', span: 'full', translateTo: 'English' },
      { id: 'crm', kind: 'crm-clients', span: 'full', title: 'Clients' },
    ];
    for (const block of fixtures) {
      let changed: PageBlock | undefined;
      const tree = elements(PageBlockSettings({ block, onChange: (next: PageBlock) => { changed = next; } }));
      const inputs = tree.filter(node => node.type === 'input' || node.type === 'select');
      assert.ok(inputs.length, block.kind);
      for (const input of inputs) {
        assert.ok(input.props['aria-label'], `${block.kind} accessible name`);
        assert.match(input.props.className, /min-h-\[44px\]/);
      }
      inputs[0].props.onChange({ target: { value: block.kind === 'list' ? 'numbered' : 'Updated' } });
      assert.equal(changed?.id, block.id);
      assert.equal(changed?.span, block.span);
      assert.equal(changed?.kind, block.kind);
    }
  } finally { loader._load = original; }
});
