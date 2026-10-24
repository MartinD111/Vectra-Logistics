import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MiniProgramEmptyState } from './MiniProgramEmptyState';

test('empty mini-program state explains the next step and links directly to its builder', () => {
  const html = renderToStaticMarkup(
    React.createElement(MiniProgramEmptyState, { editHref: '/programs/program-123' }),
  );

  assert.match(html, /This program has no blocks yet/);
  assert.match(html, /Describe what you need to AI to create a program you can run/);
  assert.match(html, /href="\/programs\/program-123"[^>]*>[\s\S]*Edit program/);
});

test('embedded mini-program empty state uses compact spacing and keeps the builder action', () => {
  const html = renderToStaticMarkup(
    React.createElement(MiniProgramEmptyState, { editHref: '/programs/program-456', compact: true }),
  );

  assert.match(html, /px-4 py-8/);
  assert.match(html, /href="\/programs\/program-456"/);
});
