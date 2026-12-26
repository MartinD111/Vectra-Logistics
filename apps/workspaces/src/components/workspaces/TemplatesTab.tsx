'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { buildWsHref, isValidSlug } from '@/lib/shell/wsPath';
import { ArrowRight, Blocks, Search } from 'lucide-react';
import { ComingSoonBadge } from '@/components/common/ComingSoonBadge';
import { BlockIcon } from '@/components/miniProgram/icon';
import { STARTERS } from '@/lib/miniProgram/templates';

export default function TemplatesTab() {
  const params = useParams<{ slug?: string | string[] }>();
  const rawSlug = Array.isArray(params?.slug) ? params.slug[0] : params?.slug;
  const programsHref = rawSlug && isValidSlug(rawSlug) ? buildWsHref(rawSlug, '/programs') : '/programs';
  const [search, setSearch] = useState('');
  const query = search.trim().toLowerCase();
  const templates = STARTERS.filter((starter) =>
    `${starter.name} ${starter.description}`.toLowerCase().includes(query),
  );
  const availableCount = STARTERS.filter((starter) => !starter.comingSoon).length;

  return (
    <div className="space-y-6 pb-10">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary-600 dark:text-primary-400">Mini Programs</p>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight text-gray-900 dark:text-white">Templates</h2>
          <p className="mt-1 max-w-2xl text-sm text-gray-500 dark:text-gray-400">Start from an editable program template. Nothing is created until you submit the program form.</p>
        </div>
        <Link href={programsHref} className="saas-button !w-auto inline-flex items-center justify-center gap-2 px-4">
          Manage Mini Programs <ArrowRight size={16} />
        </Link>
      </header>

      <section aria-label="Available templates" className="saas-card space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <label className="relative block w-full sm:max-w-md">
            <span className="sr-only">Search templates</span>
            <Search size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search templates…"
              className="saas-input !pl-10"
            />
          </label>
          <p className="text-sm text-gray-500 dark:text-gray-400" aria-live="polite">
            {availableCount} available starters
          </p>
        </div>

        {templates.length === 0 ? (
          <div className="rounded-xl border border-dashed border-gray-200 px-5 py-12 text-center dark:border-slate-700">
            <Search size={22} className="mx-auto text-gray-400" aria-hidden="true" />
            <p className="mt-3 text-sm font-semibold text-gray-900 dark:text-white">No templates match that search</p>
            <button type="button" onClick={() => setSearch('')} className="mt-2 text-sm font-semibold text-primary-600 hover:underline dark:text-primary-400">Clear search</button>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {templates.map((starter) => (
              <article key={starter.id} className="flex min-h-52 flex-col rounded-xl border border-gray-200 p-4 transition hover:border-primary-300 hover:shadow-sm dark:border-slate-700 dark:hover:border-primary-700">
                <div className="flex items-start justify-between gap-3">
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-white" style={{ backgroundColor: starter.accent }} aria-hidden="true">
                    <BlockIcon name={starter.icon} className="h-5 w-5" />
                  </span>
                  {starter.comingSoon && <ComingSoonBadge />}
                </div>
                <h3 className="mt-4 text-base font-semibold text-gray-900 dark:text-white">{starter.name}</h3>
                <p className="mt-1 flex-1 text-sm leading-5 text-gray-500 dark:text-gray-400">{starter.description}</p>
                {starter.comingSoon ? (
                  <button type="button" disabled className="mt-4 inline-flex w-fit cursor-not-allowed items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 text-sm font-semibold text-gray-400 dark:border-slate-700 dark:text-gray-500">
                    <Blocks size={15} /> Coming soon
                  </button>
                ) : (
                  <Link href={`${programsHref}?template=${encodeURIComponent(starter.id)}`} className="mt-4 inline-flex w-fit items-center gap-2 rounded-lg bg-primary-600 px-3 py-2 text-sm font-semibold text-white transition hover:bg-primary-500">
                    Use starter <ArrowRight size={15} />
                  </Link>
                )}
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
