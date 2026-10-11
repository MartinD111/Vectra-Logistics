import assert from 'node:assert/strict';
import { test } from 'node:test';
import Module from 'node:module';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';

const resolver = Module as unknown as { _resolveFilename: (request: string, ...rest: unknown[]) => string };
const originalResolve = resolver._resolveFilename;
resolver._resolveFilename = (request, ...rest) =>
  originalResolve.call(resolver, request.startsWith('@/') ? path.resolve(__dirname, '../..', request.slice(2)) : request, ...rest);
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { NewProjectDialogView } = require('./NewProjectDialog') as typeof import('./NewProjectDialog');

const noop = () => undefined;
const base = {
  open: true,
  name: '',
  onNameChange: noop,
  onConfirm: noop,
  onDismiss: noop,
  loading: false,
  error: false,
  renderInline: true,
};

test('renders a titled dialog with labelled input and specific actions', () => {
  const html = renderToStaticMarkup(<NewProjectDialogView {...base} />);
  assert.match(html, /role="dialog"/);
  assert.match(html, /New project/);
  assert.match(html, /Project name/);
  assert.match(html, /Create project/);
  assert.match(html, /Discard draft/);
  assert.doesNotMatch(html, /role="alert"/);
});

test('shows an alert with the error copy', () => {
  const html = renderToStaticMarkup(<NewProjectDialogView {...base} error />);
  assert.match(html, /role="alert"[^>]*>[^<]*couldn/);
});

test('renders nothing when closed', () => {
  const html = renderToStaticMarkup(<NewProjectDialogView {...base} open={false} />);
  assert.doesNotMatch(html, /role="dialog"/);
});
