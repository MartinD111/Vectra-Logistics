'use client';

import Link from 'next/link';
import { Blocks, Pencil } from 'lucide-react';

interface MiniProgramEmptyStateProps {
  editHref: string;
  compact?: boolean;
}

export function MiniProgramEmptyState({ editHref, compact = false }: MiniProgramEmptyStateProps) {
  return (
    <div className={`saas-card flex flex-col items-center gap-3 text-center ${compact ? 'px-4 py-8' : 'py-16'}`}>
      <Blocks className="w-8 h-8 text-gray-300 dark:text-slate-600" aria-hidden="true" />
      <div>
        <p className="font-semibold text-gray-700 dark:text-gray-200">This program has no blocks yet</p>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
          Describe what you need to AI to create a program you can run.
        </p>
      </div>
      <Link
        href={editHref}
        className="inline-flex items-center gap-2 rounded-lg bg-primary-600 px-3 py-2 text-sm font-semibold text-white transition hover:bg-primary-500"
      >
        <Pencil className="h-4 w-4" aria-hidden="true" />
        Edit program
      </Link>
    </div>
  );
}
