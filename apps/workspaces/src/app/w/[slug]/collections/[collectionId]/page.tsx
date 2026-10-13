'use client';

import { useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { LayoutList, Loader2, Plus, Table2 } from 'lucide-react';
import Breadcrumbs from '@/components/shared/Breadcrumbs';
import { CollectionListView } from '@/components/projectPage/collectionList/CollectionListView';
import { CollectionTableView } from '@/components/projectPage/collectionTable/CollectionTableView';
import { buildEmptyRecordInput } from '@/lib/records/emptyRecord';
import {
  useCollection,
  useCreateRecord,
  useRecords,
  useUpdateAnyRecord,
} from '@/lib/hooks/useRecords';

type CollectionViewMode = 'list' | 'table';

export default function CollectionOverviewPage() {
  const params = useParams<{ collectionId: string }>();
  const router = useRouter();
  const collectionId = params?.collectionId ?? '';
  const [viewMode, setViewMode] = useState<CollectionViewMode>('list');

  const collectionQuery = useCollection(collectionId);
  const recordsQuery = useRecords(collectionId);
  const createRecord = useCreateRecord(collectionId);
  const updateRecord = useUpdateAnyRecord(collectionId);

  const retry = () => {
    void collectionQuery.refetch();
    void recordsQuery.refetch();
  };

  if (collectionQuery.isLoading || recordsQuery.isLoading) {
    return (
      <div className="flex min-h-64 items-center justify-center gap-2 text-sm text-gray-500 dark:text-gray-400">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        Loading collection…
      </div>
    );
  }

  if (collectionQuery.isError || recordsQuery.isError || !collectionQuery.data || !recordsQuery.data) {
    return (
      <main className="mx-auto max-w-5xl px-4 py-16 sm:px-6">
        <div className="mx-auto max-w-md rounded-xl border border-gray-200 bg-white p-6 text-center shadow-sm dark:border-slate-700 dark:bg-slate-900">
          <h1 className="text-base font-semibold text-gray-900 dark:text-white">
            Couldn’t load this collection
          </h1>
          <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">
            Check your connection or access, then try again.
          </p>
          <button
            type="button"
            onClick={retry}
            className="mt-4 rounded-lg bg-primary-600 px-3.5 py-2 text-sm font-medium text-white transition hover:bg-primary-700"
          >
            Try again
          </button>
        </div>
      </main>
    );
  }

  const collection = collectionQuery.data;
  const records = recordsQuery.data;
  const titleProperty = collection.schema[0];

  const addRecord = () => {
    createRecord.mutate(
      buildEmptyRecordInput(),
      { onSuccess: (record) => router.push(`/collections/${collectionId}/records/${record.id}`) },
    );
  };

  return (
    <main className="min-h-[calc(100vh-64px)] bg-gray-50/60 px-4 py-6 dark:bg-dark-bg sm:px-6 lg:px-8">
      <div className="mx-auto max-w-6xl">
        <Breadcrumbs nodeType="data_collection" id={collectionId} />

        <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <h1 className="truncate text-2xl font-semibold tracking-tight text-gray-900 dark:text-white">
              {collection.name}
            </h1>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              {records.length} {records.length === 1 ? 'record' : 'records'}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-lg border border-gray-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-900" aria-label="Collection view">
              <button
                type="button"
                aria-label="List view"
                aria-pressed={viewMode === 'list'}
                onClick={() => setViewMode('list')}
                className={`rounded-md p-1.5 transition ${viewMode === 'list' ? 'bg-gray-100 text-gray-900 dark:bg-slate-700 dark:text-white' : 'text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white'}`}
              >
                <LayoutList className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Table view"
                aria-pressed={viewMode === 'table'}
                onClick={() => setViewMode('table')}
                className={`rounded-md p-1.5 transition ${viewMode === 'table' ? 'bg-gray-100 text-gray-900 dark:bg-slate-700 dark:text-white' : 'text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white'}`}
              >
                <Table2 className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <button
              type="button"
              onClick={addRecord}
              disabled={createRecord.isPending}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary-600 px-3 py-2 text-sm font-medium text-white transition hover:bg-primary-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {createRecord.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Plus className="h-4 w-4" aria-hidden="true" />
              )}
              New record
            </button>
          </div>
        </header>

        {createRecord.isError && (
          <p role="alert" className="mb-3 text-sm text-red-600 dark:text-red-400">
            Couldn’t create a record. Please try again.
          </p>
        )}

        {records.length === 0 ? (
          <section className="rounded-xl border border-dashed border-gray-300 bg-white px-6 py-14 text-center dark:border-slate-700 dark:bg-slate-900">
            <h2 className="text-sm font-semibold text-gray-900 dark:text-white">No records yet</h2>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              Add the first record to start organizing this collection.
            </p>
            <button
              type="button"
              onClick={addRecord}
              disabled={createRecord.isPending}
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-primary-600 px-3 py-2 text-sm font-medium text-white transition hover:bg-primary-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add first record
            </button>
          </section>
        ) : viewMode === 'table' ? (
          <div className="overflow-x-auto rounded-xl">
            <CollectionTableView collection={collection} records={records} updateRecord={updateRecord} />
          </div>
        ) : (
          <CollectionListView
            collection={collection}
            records={records}
            collectionId={collectionId}
            titlePropId={titleProperty?.id ?? ''}
            cardProperties={collection.schema.slice(1, 4)}
            updateRecord={updateRecord}
          />
        )}
      </div>
    </main>
  );
}
