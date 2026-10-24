import test from 'node:test';
import assert from 'node:assert/strict';
import Module from 'node:module';
import React from 'react';
import { translate } from '../../../../../packages/ui/src/i18n/translate';
import { emptyMiniProgram } from '../../lib/miniProgram/blocks';

test('chat work area keeps the handoff prompt unsubmitted and forwards explicit resolution callbacks', () => {
  const loader = Module as unknown as { _load: (name: string, parent: unknown, main: boolean) => unknown };
  const originalLoad = loader._load;
  const onClose = () => undefined;
  const onIntentResolved = () => undefined;
  const onApply = () => null;
  const prompt = 'Create a shipment CSV checker';
  const panel = () => null;
  loader._load = (name, parent, main) => {
    if (name === '@vectra/ui') return { useT: () => ({ t: translate }) };
    if (name === './AiGeneratePanel') return { __esModule: true, default: panel };
    if (name === '@/lib/miniProgram/aiPatch') return require('../../lib/miniProgram/aiPatch');
    return originalLoad(name, parent, main);
  };
  try {
    const AiChatBuilder = require('./AiChatBuilder').default as (props: Record<string, unknown>) => React.ReactElement;
    const tree = AiChatBuilder({
      config: emptyMiniProgram('Untitled program'), revision: 0, selectedId: null,
      initialTask: 'create', initialPrompt: prompt, onClose, onIntentResolved, onApply,
    });
    const panelElement = tree.props.children as React.ReactElement;
    assert.equal(tree.props['aria-label'], 'Program AI chat');
    assert.equal(panelElement.type, panel);
    assert.equal(panelElement.props.initialPrompt, prompt);
    assert.equal(panelElement.props.initialTask, 'create');
    assert.equal(panelElement.props.onClose, onClose);
    assert.equal(panelElement.props.onIntentResolved, onIntentResolved);
    assert.equal(panelElement.props.onApply, onApply);
  } finally {
    loader._load = originalLoad;
  }
});
