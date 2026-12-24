'use client';

// Renders a project's pages as a Notion-style nested tree (top-level pages,
// each with their own sub-pages via parent_page_id). Reused by the project's
// Pages tab and can be dropped into a page detail view to show its children.

import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ChevronRight, Star, Trash2, Plus, Loader2 } from 'lucide-react';
import type { ProjectPage } from '@/lib/api/projects.api';

export function PageTree({
  pages, projectId, parentId = null, depth = 0, onDelete, onAddSubPage, addingUnder,
}: {
  pages: ProjectPage[];
  projectId: string;
  parentId?: string | null;
  depth?: number;
  onDelete: (pageId: string) => void;
  onAddSubPage: (parentId: string) => void;
  addingUnder?: string | null;
}) {
  const children = pages.filter((p) => (p.parent_page_id ?? null) === parentId);
  if (children.length === 0) return null;

  return (
    <div className={depth > 0 ? 'ml-5 border-l border-gray-100 dark:border-slate-800 pl-3 space-y-1 mt-1' : 'space-y-1'}>
      {children.map((p) => (
        <PageRow key={p.id} page={p} pages={pages} projectId={projectId} depth={depth}
          onDelete={onDelete} onAddSubPage={onAddSubPage} addingUnder={addingUnder} />
      ))}
    </div>
  );
}

function PageRow({
  page, pages, projectId, depth, onDelete, onAddSubPage, addingUnder,
}: {
  page: ProjectPage; pages: ProjectPage[]; projectId: string; depth: number;
  onDelete: (pageId: string) => void; onAddSubPage: (parentId: string) => void; addingUnder?: string | null;
}) {
  const hasChildren = pages.some((p) => p.parent_page_id === page.id);
  const [expanded, setExpanded] = useState(true);
  const { slug } = useParams<{ slug: string }>();

  return (
    <div>
      <div className="saas-card !py-1 !px-2 flex flex-wrap items-center justify-between gap-1 hover:border-primary-300 dark:hover:border-primary-700 transition-colors group">
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          {hasChildren ? (
            <button type="button" onClick={() => setExpanded((v) => !v)} aria-expanded={expanded}
              aria-label={`${expanded ? 'Collapse' : 'Expand'} ${page.title}`}
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-vx-md text-vx-ink-2 focus-visible:ring-2 focus-visible:ring-vx-accent">
              <ChevronRight className={`w-3.5 h-3.5 transition-transform ${expanded ? 'rotate-90' : ''}`} />
            </button>
          ) : (
            <span className="w-4 flex-shrink-0" />
          )}
          <Link href={`/w/${encodeURIComponent(slug)}/projects/${encodeURIComponent(projectId)}/pages/${encodeURIComponent(page.id)}`}
            className="min-w-0 min-h-[44px] flex items-center gap-2 flex-1 rounded-vx-md focus-visible:ring-2 focus-visible:ring-vx-accent">
            {page.is_default && <Star className="w-3.5 h-3.5 text-amber-400 flex-shrink-0" />}
            <span className="font-semibold text-gray-900 dark:text-white truncate text-sm">{page.title}</span>
          </Link>
        </div>
        <div className="flex items-center gap-1 flex-shrink-0">
          <button type="button" onClick={() => onAddSubPage(page.id)} disabled={!!addingUnder}
            title="Add sub-page" aria-label={`Add sub-page to ${page.title}`}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-vx-md text-vx-ink-2 hover:text-primary-600 focus-visible:ring-2 focus-visible:ring-vx-accent disabled:opacity-50">
            {addingUnder === page.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
          </button>
          <button type="button" onClick={() => onDelete(page.id)} title="Delete page" aria-label={`Delete ${page.title}`}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-vx-md text-vx-ink-2 hover:text-red-500 focus-visible:ring-2 focus-visible:ring-vx-accent">
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>
      {hasChildren && expanded && (
        <PageTree pages={pages} projectId={projectId} parentId={page.id} depth={depth + 1}
          onDelete={onDelete} onAddSubPage={onAddSubPage} addingUnder={addingUnder} />
      )}
    </div>
  );
}
