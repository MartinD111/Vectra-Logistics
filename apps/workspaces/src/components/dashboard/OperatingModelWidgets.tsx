'use client';

import { useQuery } from '@tanstack/react-query';
import { Cpu } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { projectsApi, type Project } from '@/lib/api/projects.api';

export function OperatingModelWidgets({ project }: { project: Project }) {
  const { user } = useAuth();
  const { data: runs, isLoading, error, refetch } = useQuery({
    queryKey: ['projects', user?.company_id, project.id, 'runs'],
    queryFn: () => projectsApi.listProgramRuns(project.id),
    enabled: !!user?.company_id && !!project.id,
    staleTime: 15_000,
    refetchInterval: 30_000,
  });

  const counts = [
    { label: 'Queued', count: runs?.filter((run) => run.status === 'pending').length },
    { label: 'Running', count: runs?.filter((run) => run.status === 'running').length },
    { label: 'Awaiting approval', count: runs?.filter((run) => run.status === 'awaiting_approval').length },
    { label: 'Failed', count: runs?.filter((run) => run.status === 'failed').length },
  ];

  return (
    <section className="saas-card rounded-xl border border-gray-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900" aria-label="Recent program runs">
      <h3 className="mb-4 flex items-center gap-2 font-semibold text-gray-900 dark:text-white">
        <Cpu className="h-5 w-5 text-indigo-500" /> Recent program runs
      </h3>
      {error ? (
        <div role="alert" className="text-sm text-red-600 dark:text-red-400">
          Could not load program runs.{' '}
          <button type="button" onClick={() => void refetch()} className="underline">Try again</button>
        </div>
      ) : isLoading ? (
        <p role="status" className="text-sm text-gray-500">Loading program runs…</p>
      ) : !runs?.length ? (
        <p className="text-sm text-gray-500">Run a program in this project to see its progress here.</p>
      ) : (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {counts.map(({ label, count }) => (
            <div key={label} className="rounded-lg bg-gray-50 p-3 dark:bg-slate-800">
              <div className="mb-1 text-xs text-gray-500 dark:text-gray-400">{label}</div>
              <div className="text-lg font-bold text-gray-900 dark:text-white">{count}</div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
