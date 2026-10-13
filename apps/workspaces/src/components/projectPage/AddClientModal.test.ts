import assert from 'node:assert/strict';
import { test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

type LoadParent = { filename?: string } | null;
type ModuleApi = {
  _load: (request: string, parent: LoadParent, isMain: boolean) => unknown;
};

const moduleApi = require('node:module') as ModuleApi;
const originalLoad = moduleApi._load;
let createCalls = 0;

moduleApi._load = function loadAddClientModalDependencies(request, parent, isMain) {
  const parentFilename = parent?.filename?.replace(/\\/g, '/') ?? '';
  if (!parentFilename.endsWith('/components/projectPage/AddClientModal.tsx')) {
    return originalLoad.call(this, request, parent, isMain);
  }

  if (request === 'lucide-react') return { X: () => null };
  if (request === '@/lib/hooks/useCrm') {
    return { useCreateClient: () => ({ isPending: false, mutate: () => { createCalls += 1; } }) };
  }
  return originalLoad.call(this, request, parent, isMain);
};

const { AddClientModal } = require('./AddClientModal') as typeof import('./AddClientModal');
moduleApi._load = originalLoad;

test('AddClientModal labels every field and names its dialog controls without creating a client', () => {
  createCalls = 0;
  const markup = renderToStaticMarkup(
    React.createElement(AddClientModal, { open: true, onClose: () => undefined }),
  );

  assert.match(markup, /role="dialog" aria-modal="true" aria-labelledby="add-client-dialog-title"/);
  assert.match(markup, /aria-label="Close add client dialog"/);
  assert.match(markup, /for="add-client-name"[^>]*>Client name<\/label>/);
  assert.match(markup, /for="add-client-country"[^>]*>Country<\/label>/);
  assert.match(markup, /for="add-client-vat-id"[^>]*>VAT ID<\/label>/);
  assert.match(markup, /for="add-client-credit-limit"[^>]*>Credit limit \(€\)<\/label>/);
  assert.match(markup, /for="add-client-default-rate"[^>]*>Default rate \(€\) · optional<\/label>/);
  assert.equal(createCalls, 0);
});
