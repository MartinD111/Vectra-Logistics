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

moduleApi._load = function loadFleetLandingDependencies(request, parent, isMain) {
  const parentFilename = parent?.filename?.replace(/\\/g, '/') ?? '';
  if (parentFilename.endsWith('/app/w/[slug]/fleet/page.tsx') && request === '@/components/workspaces/FleetOverview') {
    return {
      __esModule: true,
      default: ({ slug }: { slug: string }) => React.createElement('main', { 'aria-label': 'Fleet overview' },
        React.createElement('h1', null, 'My Fleet'),
        React.createElement('p', null, 'Vehicles'),
        React.createElement('p', null, slug),
      ),
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};

const { default: FleetLandingPage } = require('../../app/w/[slug]/fleet/page') as typeof import('../../app/w/[slug]/fleet/page');
moduleApi._load = originalLoad;

test('fleet sidebar destination mounts the authoritative scoped fleet overview', async () => {
  const element = await FleetLandingPage({ params: Promise.resolve({ slug: 'acme' }) });
  const markup = renderToStaticMarkup(element);

  assert.match(markup, /<h1>My Fleet<\/h1>/);
  assert.match(markup, /Vehicles/);
  assert.match(markup, /acme/);
  assert.doesNotMatch(markup, /planned for a future fleet milestone/);
});
