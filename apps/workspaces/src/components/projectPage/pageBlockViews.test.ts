import test from 'node:test';
import assert from 'node:assert/strict';
import Module from 'node:module';

test('project embed scopes its player, snapshot history and links to the selected program and workspace', () => {
  const loader = Module as unknown as { _load: (name: string, parent: unknown, main: boolean) => unknown };
  const original = loader._load;
  const player = () => null;
  const link = () => null;
  const program = { id: 'mini-11', name: 'Manifest', config: { version: 2, blocks: [] } };
  loader._load = (name, parent, main) => {
    if (name === 'next/navigation') return { useParams: () => ({ slug: 'test-110a' }) };
    if (name === 'next/link') return { __esModule: true, default: link };
    if (name === '@/components/miniProgram/MiniProgramPlayer') return { __esModule: true, default: player };
    if (name === '@/lib/hooks/useProjects') return {
      useProgram: (id: string) => ({ data: id === program.id ? program : undefined }),
    };
    if (name === '@/lib/miniProgram/blocks') return require('../../lib/miniProgram/blocks');
    if (name === '@/lib/shell/wsPath') return require('../../lib/shell/wsPath');
    if (name.startsWith('@/lib/hooks/') || name === '@vectra/ui' || name === 'recharts') return {};
    return original(name, parent, main);
  };
  try {
    const { MiniProgramEmbedView } = require('./pageBlockViews');
    const view = MiniProgramEmbedView({ block: { programId: program.id } });
    const [header, child] = view.props.children;
    const open = header.props.children.find((item: { type: unknown }) => item.type === link);
    assert.equal(open.props.href, '/w/test-110a/programs/mini-11/run');
    assert.equal(child.type, player);
    assert.equal(child.props.editHref, '/w/test-110a/programs/mini-11');
    assert.equal(child.props.programId, program.id);
    assert.equal(child.props.config, program.config);
  } finally {
    delete require.cache[require.resolve('./pageBlockViews')];
    loader._load = original;
  }
});
