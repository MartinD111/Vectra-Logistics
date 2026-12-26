'use client';

import React from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, FolderKanban, LayoutDashboard, LucideIcon } from 'lucide-react';
import { buildWsHref, isValidSlug } from '@/lib/shell/wsPath';
import { ComingSoonBadge } from './ComingSoonBadge';

interface ComingSoonPlaceholderProps {
  title: string;
  description: string;
  icon: LucideIcon;
  targetMilestone?: string;
}

export function ComingSoonPlaceholder({
  title,
  description,
  icon: Icon,
  targetMilestone = 'Milestone v10.0',
}: ComingSoonPlaceholderProps) {
  const params = useParams<{ slug?: string | string[] }>();
  const rawSlug = Array.isArray(params?.slug) ? params.slug[0] : params?.slug;
  const slug = rawSlug && isValidSlug(rawSlug) ? rawSlug : null;
  const dashboardHref = slug ? buildWsHref(slug, '/dashboard') : '/dashboard';
  const projectsHref = slug ? buildWsHref(slug, '/projects') : '/projects';

  return (
    <div className="min-h-[calc(100vh-64px)] flex items-center justify-center p-6 bg-gray-50/50 dark:bg-dark-bg">
      <div className="max-w-md w-full text-center saas-card bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-2xl p-8 shadow-sm">
        <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-gray-100 dark:bg-slate-800 text-gray-500 dark:text-gray-400 mb-5 border border-gray-200/60 dark:border-slate-700/60 shadow-inner">
          <Icon className="w-8 h-8" />
        </div>

        <div className="flex items-center justify-center gap-2 mb-3">
          <h1 className="text-2xl font-bold tracking-tight text-gray-900 dark:text-white">
            {title}
          </h1>
          <ComingSoonBadge />
        </div>

        <p className="text-sm text-gray-600 dark:text-gray-400 mb-6 leading-relaxed">
          {description}
        </p>

        <div className="rounded-xl bg-gray-50 dark:bg-slate-800/60 border border-gray-200/80 dark:border-slate-700/80 p-3.5 mb-6 text-xs text-gray-500 dark:text-gray-400 text-left">
          <p className="font-semibold text-gray-700 dark:text-gray-300 mb-1">
            Roadmap Notice ({targetMilestone}):
          </p>
          <p>
            This module is part of the future logistics capabilities. No mock actions or partial workflows are active in this release to ensure data integrity and real metric tracking.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
          <Link
            href={dashboardHref}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-primary-600 hover:bg-primary-500 text-white text-sm font-semibold transition-colors shadow-sm shadow-primary-500/20"
          >
            <LayoutDashboard className="w-4 h-4" />
            Command Center
          </Link>
          <Link
            href={projectsHref}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-gray-50 dark:hover:bg-slate-700/80 text-gray-700 dark:text-gray-200 text-sm font-semibold transition-colors"
          >
            <FolderKanban className="w-4 h-4" />
            Browse Projects
          </Link>
        </div>
      </div>
    </div>
  );
}

export default ComingSoonPlaceholder;
