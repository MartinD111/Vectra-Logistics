import assert from 'node:assert/strict';
import { test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { buildEmptyRecordInput } from './emptyRecord';

type LoadParent = { filename?: string } | null;
type ModuleApi = {
  _load: (request: string, parent: LoadParent, isMain: boolean) => unknown;
};

const moduleApi = require('node:module') as ModuleApi;
const originalLoad = moduleApi._load;
const queryState: {
  collection: { data?: unknown; isLoading: boolean; isError: boolean; refetch: () => void };
  records: { data?: unknown; isLoading: boolean; isError: boolean; refetch: () => void };
  createCalls: number;
} = {
  collection: { isLoading: false, isError: false, refetch: () => undefined },
  records: { isLoading: false, isError: false, refetch: () => undefined },
  createCalls: 0,
};

moduleApi._load = function loadCollectionPageDependencies(request, parent, isMain) {
  const parentFilename = parent?.filename?.replace(/\\/g, '/') ?? '';
  if (!parentFilename.endsWith('/app/w/[slug]/collections/[collectionId]/page.tsx')) {
    return originalLoad.call(this, request, parent, isMain);
  }

  if (request === 'next/navigation') {
    return { useParams: () => ({ collectionId: 'collection-1' }), useRouter: () => ({ push: () => undefined }) };
  }
  if (request === '@/lib/records/emptyRecord') return { buildEmptyRecordInput };
  if (request === 'lucide-react') {
    return { LayoutList: () => null, Loader2: () => null, Plus: () => null, Table2: () => null };
  }
  if (request === '@/components/shared/Breadcrumbs') return { __esModule: true, default: () => null };
  if (request === '@/components/projectPage/collectionList/CollectionListView') {
    return {
      CollectionListView: ({ records }: { records: unknown[] }) =>
        React.createElement('div', null, `list records: ${records.length}`),
    };
  }
  if (request === '@/components/projectPage/collectionTable/CollectionTableView') {
    return { CollectionTableView: () => React.createElement('div', null, 'table records') };
  }
  if (request === '@/lib/hooks/useRecords') {
    return {
      useCollection: () => queryState.collection,
      useRecords: () => queryState.records,
      useCreateRecord: () => ({ isPending: false, isError: false, mutate: () => { queryState.createCalls += 1; } }),
      useUpdateAnyRecord: () => ({}),
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};

const { default: CollectionOverviewPage } = require('../../app/w/[slug]/collections/[collectionId]/page') as typeof import('../../app/w/[slug]/collections/[collectionId]/page');
moduleApi._load = originalLoad;

const collection = { id: 'collection-1', name: 'Customers', schema: [{ id: 'name', name: 'Name', type: 'text' }] };

test('first-record creation sends the API-valid empty page body', () => {
  assert.deepEqual(buildEmptyRecordInput(), {
    props: {},
    body: { version: 1, blocks: [] },
  });
});

test('collection overview renders an actionable empty state without creating data on open', () => {
  queryState.collection = { data: collection, isLoading: false, isError: false, refetch: () => undefined };
  queryState.records = { data: [], isLoading: false, isError: false, refetch: () => undefined };
  queryState.createCalls = 0;

  const markup = renderToStaticMarkup(React.createElement(CollectionOverviewPage));

  assert.match(markup, /Customers/);
  assert.match(markup, /No records yet/);
  assert.match(markup, /Add first record/);
  assert.equal(queryState.createCalls, 0);
});

test('collection overview displays existing records and their count', () => {
  queryState.collection = { data: collection, isLoading: false, isError: false, refetch: () => undefined };
  queryState.records = {
    data: [{ id: 'record-1', props: { name: 'Acme' } }],
    isLoading: false,
    isError: false,
    refetch: () => undefined,
  };

  const markup = renderToStaticMarkup(React.createElement(CollectionOverviewPage));

  assert.match(markup, /1 record/);
  assert.match(markup, /list records: 1/);
});
