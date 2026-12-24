'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowRight, Blocks, Loader2, Sparkles } from 'lucide-react';
import { useT, VxCard, VxEmptyState } from '@vectra/ui';
import { usePrograms, useUpdateProgram } from '@/lib/hooks/useProjects';
import { useFolderTree } from '@/lib/hooks/useFolders';
import { isMiniProgramConfig } from '@/lib/miniProgram/blocks';
import { ProgramLauncher } from './ProgramLauncher';
import { BlockIcon } from '@/components/miniProgram/icon';
import { FolderIcon } from '@/components/icons/IconPicker';
import type { FolderTree } from '@/lib/api/folders.api';
import type { Program } from '@/lib/api/projects.api';

type FlatFolder = { id: string; name: string; icon: string | null; depth: number };

function flattenFolders(tree: FolderTree[], depth = 0): FlatFolder[] {
  return tree.flatMap((folder) => [
    { id: folder.id, name: folder.name, icon: folder.icon, depth },
    ...flattenFolders(folder.children, depth + 1),
  ]);
}

function ProgramFolderMenu({ programId, currentFolderId, folders }: {
  programId: string;
  currentFolderId: string | null;
  folders: FlatFolder[];
}) {
  const { t } = useT();
  const update = useUpdateProgram(programId);
  return (
    <label className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-vx-label text-vx-ink-2">
      <span className="sr-only">{t('programs.launcher.folderLabel')}</span>
      <select
        aria-label={t('programs.launcher.folderLabel')}
        value={currentFolderId ?? ''}
        onChange={(event) => update.mutate({ folder_id: event.target.value || null })}
        onClick={(event) => event.stopPropagation()}
        className="min-h-11 min-w-0 flex-1 rounded-vx-md border border-vx-line bg-vx-surface px-3 text-vx-label text-vx-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vx-accent"
      >
        <option value="">{t('programs.launcher.unfiled')}</option>
        {folders.map((folder) => (
          <option key={folder.id} value={folder.id}>{'—'.repeat(folder.depth)} {folder.name}</option>
        ))}
      </select>
    </label>
  );
}

function ProgramCard({ program, workspaceSlug, folders }: {
  program: Program;
  workspaceSlug: string;
  folders: FlatFolder[];
}) {
  const { t } = useT();
  const meta = (program.config as { meta?: { icon?: string; subtitle?: string } }).meta ?? {};
  const editorHref = `/w/${encodeURIComponent(workspaceSlug)}/programs/${encodeURIComponent(program.id)}`;
  const runHref = `${editorHref}/run`;
  const currentFolder = folders.find((folder) => folder.id === program.folder_id);

  return (
    <VxCard padding="md" className="flex min-w-0 flex-col gap-4">
      <div className="flex min-w-0 items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-vx-md bg-vx-accent-soft text-vx-accent">
          <BlockIcon name={meta.icon} className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-vx-body font-semibold text-vx-ink">{program.name}</h2>
          {meta.subtitle && <p className="mt-1 truncate text-vx-label text-vx-ink-2">{meta.subtitle}</p>}
        </div>
      </div>
      <div className="mt-auto flex flex-wrap items-center gap-2">
        <Link href={runHref} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-vx-md bg-vx-accent px-4 text-vx-body font-semibold text-vx-accent-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vx-accent">
          {t('programs.launcher.openSavedVersion')} <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
        <Link href={editorHref} className="inline-flex min-h-11 items-center justify-center rounded-vx-md border border-vx-line-strong bg-vx-surface px-4 text-vx-body font-semibold text-vx-ink hover:bg-vx-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vx-accent">
          {t('programs.launcher.edit')}
        </Link>
      </div>
      {folders.length > 0 && (
        <div className="flex min-w-0 items-center gap-2 border-t border-vx-line pt-3">
          <FolderIcon name={currentFolder?.icon ?? null} className="h-4 w-4 shrink-0 text-vx-ink-3" />
          <ProgramFolderMenu programId={program.id} currentFolderId={program.folder_id} folders={folders} />
        </div>
      )}
    </VxCard>
  );
}

export default function ProgramsWorkspace() {
  const { t } = useT();
  const params = useParams<{ slug: string }>();
  const workspaceSlug = params?.slug ?? '';
  const { data: programs, isLoading, isError, refetch } = usePrograms();
  const { data: folderTree } = useFolderTree();
  const [folderFilter, setFolderFilter] = useState<string>('all');
  const flatFolders = useMemo(() => flattenFolders(folderTree ?? []), [folderTree]);
  const miniPrograms = (programs ?? [])
    .filter((program) => isMiniProgramConfig(program.config))
    .filter((program) => folderFilter === 'all' || (folderFilter === 'unfiled'
      ? !program.folder_id
      : program.folder_id === folderFilter));

  return (
    <main className="min-h-[calc(100vh-64px)] bg-vx-canvas px-4 py-8 text-vx-ink sm:px-6 lg:px-8">
      <div className="mx-auto max-w-6xl space-y-8">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl">
            <p className="mb-2 inline-flex items-center gap-2 text-vx-label font-semibold uppercase tracking-wide text-vx-accent">
              <Blocks className="h-4 w-4" aria-hidden="true" />{t('programs.launcher.eyebrow')}
            </p>
            <h1 className="text-vx-display font-semibold text-vx-ink">{t('programs.launcher.title')}</h1>
            <p className="mt-3 max-w-xl text-vx-body text-vx-ink-2">{t('programs.launcher.intro')}</p>
            <Link href={`/w/${encodeURIComponent(workspaceSlug)}/pipeline`} className="mt-3 inline-flex min-h-11 items-center gap-2 text-vx-label font-semibold text-vx-accent underline">
              <Sparkles className="h-4 w-4" aria-hidden="true" />Z AI sestavi avtomatiziran proces in poglede
            </Link>
          </div>
          <ProgramLauncher />
        </header>

        <section aria-labelledby="program-list-heading" className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 id="program-list-heading" className="text-vx-heading font-semibold text-vx-ink">{t('programs.launcher.yourPrograms')}</h2>
              <p className="mt-1 text-vx-label text-vx-ink-2">{t('programs.launcher.programsDescription')}</p>
            </div>
            {flatFolders.length > 0 && (
              <label className="flex min-h-11 items-center gap-2 text-vx-label text-vx-ink-2">
                <span>{t('programs.launcher.filterByFolder')}</span>
                <select value={folderFilter} onChange={(event) => setFolderFilter(event.target.value)}
                  className="min-h-11 max-w-64 rounded-vx-md border border-vx-line-strong bg-vx-surface px-3 text-vx-body text-vx-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vx-accent">
                  <option value="all">{t('programs.launcher.allFolders')}</option>
                  <option value="unfiled">{t('programs.launcher.unfiled')}</option>
                  {flatFolders.map((folder) => <option key={folder.id} value={folder.id}>{'—'.repeat(folder.depth)} {folder.name}</option>)}
                </select>
              </label>
            )}
          </div>
          {isError && <VxEmptyState variant="error" onRetry={() => void refetch()} />}
          {isLoading ? (
            <div role="status" className="flex min-h-40 items-center justify-center gap-3 text-vx-body text-vx-ink-2">
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />{t('programs.launcher.loadingPrograms')}
            </div>
          ) : miniPrograms.length === 0 ? (
            <VxEmptyState variant="empty" icon={<Blocks className="h-8 w-8 text-vx-ink-3" aria-hidden="true" />}
              title={folderFilter === 'all' ? t('programs.launcher.emptyTitle') : t('programs.launcher.filteredEmptyTitle')}
              body={folderFilter === 'all' ? t('programs.launcher.emptyBody') : t('programs.launcher.filteredEmptyBody')} />
          ) : (
            <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {miniPrograms.map((program) => <ProgramCard key={program.id} program={program} workspaceSlug={workspaceSlug} folders={flatFolders} />)}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
