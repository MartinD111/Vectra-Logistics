import assert from 'node:assert/strict';
import { test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { CmrOperatorStatus } from './CmrOperatorStatus';

test('missing CMR operator is clearly named and offers setup without changing data during render', () => {
  let configureCalls = 0;
  const markup = renderToStaticMarkup(
    React.createElement(CmrOperatorStatus, {
      operatorName: null,
      isDark: false,
      onConfigure: () => { configureCalls += 1; },
    }),
  );

  assert.match(markup, /<button[^>]*aria-label="CMR operater ni izbran\. Odpri nastavitve operaterja\."/);
  assert.match(markup, /CMR operater ni izbran/);
  assert.match(markup, />Nastavi</);
  assert.equal(configureCalls, 0);
});

test('setup action delegates to Settings', () => {
  let activeTab = 'production';
  const button = CmrOperatorStatus({
    operatorName: null,
    isDark: false,
    onConfigure: () => { activeTab = 'settings'; },
  });
  const setupAction = (button.props as React.ButtonHTMLAttributes<HTMLButtonElement>).onClick;

  assert.ok(setupAction);
  setupAction({} as React.MouseEvent<HTMLButtonElement>);

  assert.equal(activeTab, 'settings');
});

test('configured CMR operator is identified separately from the signed-in account', () => {
  const markup = renderToStaticMarkup(
    React.createElement(CmrOperatorStatus, {
      operatorName: 'Martin',
      isDark: false,
      onConfigure: () => undefined,
    }),
  );

  assert.match(markup, /role="status" aria-label="CMR operater: Martin"/);
  assert.match(markup, /CMR operater: Martin/);
  assert.doesNotMatch(markup, /Ni uporabnika/);
});
