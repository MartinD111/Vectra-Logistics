import assert from 'node:assert/strict';
import { test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { CmrOperatorSetupForm } from './CmrOperatorSetupForm';

test('operator setup inputs have visible associated labels and rendering does not add an operator', () => {
  let addCalls = 0;
  const markup = renderToStaticMarkup(
    React.createElement(CmrOperatorSetupForm, { onAdd: () => { addCalls += 1; } }),
  );

  assert.match(markup, /for="cmr-operator-name"[^>]*>Ime in priimek<\/label>/);
  assert.match(markup, /id="cmr-operator-name"/);
  assert.match(markup, /for="cmr-operator-initials"[^>]*>Inicialke<\/label>/);
  assert.match(markup, /id="cmr-operator-initials"/);
  assert.match(markup, /<button type="button"/);
  assert.equal(addCalls, 0);
});
